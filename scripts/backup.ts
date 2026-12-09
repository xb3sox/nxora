/**
 * NEXORA — Online backup with verified restore drill.
 *
 * Run: `bun scripts/backup.ts`  (also available as `bun run db:backup`)
 *
 * What it does (real, verifiable — no simulation):
 *  1. Takes a consistent online snapshot of the SQLite database using
 *     SQLite's `VACUUM INTO` — executed inside SQLite itself, safe to run
 *     while the app is live and writing.
 *  2. Restore drill: opens the snapshot as a fresh database, runs
 *     `PRAGMA integrity_check` and compares record counts of critical
 *     tables (users, opportunities, ledger entries) against the live DB.
 *  3. Writes a JSON manifest next to the snapshot with everything a
 *     reviewer needs (sizes, durations, integrity result, counts).
 *  4. Applies retention: keeps the newest KEEP_BACKUPS snapshots, deletes
 *     older ones together with their manifests.
 *
 * Exit codes: 0 = backup created AND restore drill passed, 1 = failure.
 */
import { PrismaClient } from "@prisma/client";
import { existsSync, mkdirSync, readdirSync, rmSync, statSync, writeFileSync } from "node:fs";
import path from "node:path";

const KEEP_BACKUPS = 14;
const BACKUP_DIR = path.join(process.cwd(), "backups");

function databaseFilePath(): string {
  const url = process.env.DATABASE_URL;
  if (!url) throw new Error("DATABASE_URL is not set — cannot locate the live database.");
  // Prisma SQLite URLs look like: file:./db/custom.db (relative to the prisma dir) or file:/abs/path
  let raw = url.replace(/^file:/, "");
  if (raw.startsWith("./")) raw = path.join(process.cwd(), "prisma", raw.slice(2));
  const abs = path.resolve(raw);
  if (!existsSync(abs)) throw new Error(`Database file not found at ${abs}`);
  return abs;
}

/** Minimal Prisma client bound to an explicit SQLite file. */
export function clientFor(file: string): PrismaClient {
  return new PrismaClient({
    datasources: { db: { url: `file:${file}` } },
    log: ["error"],
  });
}

export async function countAll(client: PrismaClient) {
  const [users, opportunities, deals, ledger, contacts] = await Promise.all([
    client.user.count(),
    client.opportunity.count(),
    client.deal.count(),
    client.ledgerEntry.count(),
    client.contact.count(),
  ]);
  return { users, opportunities, deals, ledgerEntries: ledger, contacts };
}

export interface BackupResult {
  code: number;
  /** Absolute path of the snapshot, set once it was created. */
  snapshot?: string;
  manifest?: string;
}

export async function runBackup(): Promise<BackupResult> {
  const result: BackupResult = { code: 1 };
  const startedAt = new Date();
  const live = databaseFilePath();
  mkdirSync(BACKUP_DIR, { recursive: true });

  const stamp = startedAt.toISOString().replace(/[:.]/g, "-").slice(0, 19);
  const target = path.join(BACKUP_DIR, `nexora-${stamp}.db`);
  result.snapshot = target;
  result.manifest = target.replace(/\.db$/, ".manifest.json");

  console.log(`[backup] source     : ${live}`);
  console.log(`[backup] snapshot   : ${target}`);

  const liveDb = clientFor(live);
  try {
    // 1) Consistent online snapshot — SQLite serializes writers during VACUUM INTO.
    const t0 = Date.now();
    await liveDb.$executeRawUnsafe(`VACUUM INTO '${target}'`);
    const vacuumMs = Date.now() - t0;
    const liveCounts = await countAll(liveDb);
    const liveSize = statSync(live).size;
    console.log(`[backup] VACUUM INTO completed in ${vacuumMs}ms`);

    // 2) Restore drill: integrity check + counts on the snapshot itself.
    const t1 = Date.now();
    const backupDb = clientFor(target);
    let integrity = "unknown";
    let backupCounts: Awaited<ReturnType<typeof countAll>>;
    try {
      const rows = await backupDb.$queryRawUnsafe<{ integrity_check: string }[]>(
        "PRAGMA integrity_check"
      );
      integrity = rows[0]?.integrity_check ?? "unknown";
      backupCounts = await countAll(backupDb);
    } finally {
      await backupDb.$disconnect();
    }
    const drillMs = Date.now() - t1;

    const countsMatch =
      backupCounts.users === liveCounts.users &&
      backupCounts.opportunities === liveCounts.opportunities &&
      backupCounts.ledgerEntries === liveCounts.ledgerEntries;

    const ok = integrity === "ok" && countsMatch;
    const manifest = {
      createdAt: startedAt.toISOString(),
      source: live,
      snapshot: target,
      snapshotBytes: statSync(target).size,
      liveBytes: liveSize,
      vacuumMs,
      restoreDrillMs: drillMs,
      integrityCheck: integrity,
      liveCounts,
      snapshotCounts: backupCounts,
      countsMatch,
      passed: ok,
    };
    writeFileSync(target.replace(/\.db$/, ".manifest.json"), JSON.stringify(manifest, null, 2));

    console.log(`[backup] integrity   : ${integrity}`);
    console.log(
      `[backup] counts      : live=${JSON.stringify(liveCounts)} snapshot=${JSON.stringify(backupCounts)}`
    );
    console.log(`[backup] restore drill: ${ok ? "PASSED" : "FAILED"} (${drillMs}ms)`);

    // 3) Retention — keep the newest KEEP_BACKUPS snapshots.
    const entries = readdirSync(BACKUP_DIR)
      .filter((f) => f.startsWith("nexora-") && f.endsWith(".db"))
      .sort()
      .reverse();
    for (const old of entries.slice(KEEP_BACKUPS)) {
      rmSync(path.join(BACKUP_DIR, old), { force: true });
      const manifestOld = path.join(BACKUP_DIR, old.replace(/\.db$/, ".manifest.json"));
      if (existsSync(manifestOld)) rmSync(manifestOld, { force: true });
      console.log(`[backup] retention   : removed ${old}`);
    }

    if (!ok) {
      console.error("[backup] FAILED — integrity or count mismatch; snapshot kept for inspection.");
      return result;
    }
    console.log(`[backup] SUCCESS — snapshot verified at ${target}`);
    result.code = 0;
    return result;
  } catch (err) {
    console.error("[backup] ERROR:", err instanceof Error ? err.message : err);
    return { code: 1 };
  } finally {
    await liveDb.$disconnect();
  }
}

if (import.meta.main) {
  process.exit((await runBackup()).code);
}
