/**
 * NEXORA — Restore drill from the OFF-SITE copy (D64, issue #28).
 *
 * Run: `bun run db:restore:drill`
 *
 * Downloads the newest off-site snapshot + manifest into a fresh temp
 * directory, opens the downloaded file as its own database, runs
 * `PRAGMA integrity_check` and the same per-table counts as scripts/backup.ts,
 * and compares them with the manifest's `snapshotCounts`. The live database
 * file is never opened, copied over or modified. The temp dir is removed.
 *
 * Same env as `db:backup:offsite`. Exit codes: 0 = PASS, 1 = FAIL or error.
 */
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { clientFor, countAll } from "./backup";
import { bunObjectStore } from "./lib/offsite-bun";
import { compareCounts, loadOffsiteConfig, manifestKeyFor, pickNewestSnapshot, redact } from "./lib/offsite";

async function main(): Promise<number> {
  const cfg = loadOffsiteConfig(process.env);
  if (!cfg.ok) {
    console.error("[drill] configuration error:");
    for (const e of cfg.errors) console.error(`[drill]   - ${e}`);
    return 1;
  }
  const { config } = cfg;
  const tmp = mkdtempSync(path.join(tmpdir(), "nexora-drill-"));
  try {
    const store = bunObjectStore(config);
    const newest = pickNewestSnapshot(await store.list(config.prefix), config.prefix);
    if (!newest) {
      console.error(`[drill] FAIL — no nexora-*.db snapshot found under prefix "${config.prefix}".`);
      return 1;
    }
    const manifestKey = manifestKeyFor(newest);
    console.log(`[drill] newest off-site snapshot: ${newest}`);

    const manifest = JSON.parse(Buffer.from(await store.get(manifestKey)).toString("utf8")) as {
      snapshotCounts?: Record<string, number>;
      snapshotBytes?: number;
    };
    if (!manifest.snapshotCounts) throw new Error("manifest has no snapshotCounts");

    const bytes = await store.get(newest);
    if (manifest.snapshotBytes !== undefined && manifest.snapshotBytes !== bytes.length) {
      console.error(`[drill] FAIL — downloaded ${bytes.length} bytes, manifest says ${manifest.snapshotBytes}.`);
      return 1;
    }
    const file = path.join(tmp, "restored.db");
    writeFileSync(file, bytes);

    const db = clientFor(file);
    let integrity = "unknown";
    let counts: Record<string, number>;
    try {
      const rows = await db.$queryRawUnsafe<{ integrity_check: string }[]>("PRAGMA integrity_check");
      integrity = rows[0]?.integrity_check ?? "unknown";
      counts = await countAll(db);
    } finally {
      await db.$disconnect();
    }
    const diffs = compareCounts(manifest.snapshotCounts, counts);
    console.log(`[drill] integrity : ${integrity}`);
    console.log(`[drill] counts    : manifest=${JSON.stringify(manifest.snapshotCounts)} restored=${JSON.stringify(counts)}`);
    for (const d of diffs) console.error(`[drill] mismatch  : ${d}`);
    const pass = integrity === "ok" && diffs.length === 0;
    console.log(`[drill] ${pass ? "PASS" : "FAIL"} — restore drill from off-site copy`);
    return pass ? 0 : 1;
  } catch (err) {
    console.error("[drill] ERROR:", redact(err instanceof Error ? err.message : String(err), config));
    return 1;
  } finally {
    rmSync(tmp, { recursive: true, force: true });
  }
}

process.exit(await main());
