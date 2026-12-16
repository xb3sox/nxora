/**
 * NEXORA — Haraj listing collector (D67, D68).
 *
 * Run: `bun run collect:haraj`            (stores the ads that fit: a for-sale ad an
 *                                          open BUYER opportunity, a wanted ad an open
 *                                          SELLER opportunity, or each other)
 *      `bun run collect:haraj --dry-run`  (fetches and prints counts, writes nothing)
 *
 * Off by default: without HARAJ_COLLECT_TAGS nothing is requested at all.
 *
 * Config (env only):
 *   HARAJ_COLLECT_TAGS         comma list of Haraj tags, one page each, max 10
 *   HARAJ_COLLECT_OWNER_EMAIL  email of the NEXORA user who owns what is stored
 *   HARAJ_COLLECT_DELAY_MS     optional pause between requests, kept within 5000–600000
 *
 * The rules (pointer-only storage, robots.txt, pacing, stop on 403/429/5xx) are in
 * src/lib/listings/ and unit-tested in tests/listings-*.test.ts.
 *
 * One run at a time: a lock file next to the database (src/lib/listings/lock.ts)
 * makes a second run — a dry run too — exit without requesting anything.
 *
 * Exit codes: 0 = finished (including "disabled", "nothing to do" and
 *                 "another run is in progress"),
 *             1 = configuration error or the run was stopped early.
 */
import { db } from "@/lib/db";
import { audit } from "@/lib/audit";
import { clampDelayMs, collectTagPages, readBodyCapped, type FetchedPage } from "@/lib/listings/collect";
import { COLLECTOR_USER_AGENT, isCollectableUrl, keepFitting, listingSide, parseTags, HARAJ_ROBOTS_URL, type Want } from "@/lib/listings/haraj";
import { unmatchable } from "@/lib/listings/fit";
import { acquireRunLock, runLockPath, type RunLock } from "@/lib/listings/lock";
import { LISTING_COLLECT_ACTION, openCounterparts, storeFittingListings } from "@/lib/listings/store";

const log = (message: string) => console.log(`[collect:haraj] ${message}`);

/** One plain GET: honest User-Agent, no cookies, no redirect following, body capped (MAX_BODY_BYTES). */
async function fetchText(url: string): Promise<FetchedPage> {
  if (url !== HARAJ_ROBOTS_URL && !isCollectableUrl(url)) throw new Error("refused: not robots.txt or a tag page");
  const res = await fetch(url, {
    headers: { "User-Agent": COLLECTOR_USER_AGENT, Accept: "text/html,text/plain" },
    redirect: "manual",
    signal: AbortSignal.timeout(20_000),
  });
  if (res.status !== 200) {
    await res.body?.cancel().catch(() => {});
    return { status: res.status, body: "" };
  }
  return { status: 200, body: await readBodyCapped(res) };
}

/** The lock of this run; released on every way out of the process. */
let lock: RunLock | null = null;
process.on("exit", () => lock?.release());
for (const signal of ["SIGINT", "SIGTERM"] as const) process.on(signal, () => process.exit(1));

async function main(): Promise<number> {
  const dryRun = process.argv.includes("--dry-run");
  const tags = parseTags(process.env.HARAJ_COLLECT_TAGS);
  if (tags.length === 0) {
    log("disabled: HARAJ_COLLECT_TAGS is not set — nothing requested.");
    return 0;
  }

  lock = acquireRunLock(runLockPath(process.env.DATABASE_URL, process.cwd()));
  if (!lock) {
    log("another run is in progress (lock file next to the database) — nothing requested.");
    return 0;
  }

  const email = process.env.HARAJ_COLLECT_OWNER_EMAIL?.trim().toLowerCase();
  const owner = email ? await db.user.findUnique({ where: { email }, select: { id: true } }) : null;
  if (!owner && !dryRun) {
    console.error("[collect:haraj] HARAJ_COLLECT_OWNER_EMAIL is missing or is not a NEXORA user — nothing requested.");
    return 1;
  }

  // Both sides (D68): open BUYER opportunities for for-sale ads, open SELLER
  // opportunities for wanted ads. With none, two ads of one run can still fit
  // each other, so the run goes ahead.
  let counterparts: Want[] | null = null;
  if (owner) {
    counterparts = await openCounterparts(owner.id);
    const buyers = counterparts.filter((c) => c.category === "BUYER").length;
    log(`${buyers} open BUYER and ${counterparts.length - buyers} open SELLER opportunity(ies) to fit ads against`);
    // A want with no keyword (empty, or particles only) can never fit an ad: say so rather than stay silent.
    const dead = counterparts.filter(unmatchable).length;
    if (dead > 0) log(`${dead} of them cannot match any ad: no keywords in requirements (BUYER) or offer (SELLER)`);
  }

  const collected = await collectTagPages(tags, {
    fetchText,
    // Clamped again here: a timer given more than 2^31 - 1 ms fires at once.
    sleep: (ms) => {
      lock?.touch();
      return new Promise((resolve) => setTimeout(resolve, clampDelayMs(ms)));
    },
    log,
    delayMs: clampDelayMs(process.env.HARAJ_COLLECT_DELAY_MS),
  });
  const wanted = collected.listings.filter((l) => listingSide(l) === "BUYER").length;
  const summary = {
    source: "haraj",
    tags: tags.length,
    pages: collected.pagesFetched,
    skipped: collected.tagsSkipped,
    parsed: collected.listings.length,
    wanted,
    forSale: collected.listings.length - wanted,
    stopped: collected.stopped,
  };

  if (dryRun) {
    // Without an owner only the ads that fit each other can be counted.
    const fitting = keepFitting(collected.listings, counterparts ?? []).length;
    log(`dry run, nothing written: ${JSON.stringify({ ...summary, fitting, fittedAgainstStored: counterparts !== null })}`);
    return collected.stopped ? 1 : 0;
  }

  lock.touch();
  const stored = await storeFittingListings(owner!.id, collected.listings, counterparts ?? []);
  await audit(owner!.id, LISTING_COLLECT_ACTION, "Opportunity", undefined, { ...summary, ...stored });
  log(`done: ${JSON.stringify({ ...summary, ...stored })}`);
  return collected.stopped ? 1 : 0;
}

main()
  .then((code) => process.exit(code))
  .catch((e) => {
    console.error("[collect:haraj] failed:", e instanceof Error ? e.message : e);
    process.exit(1);
  });
