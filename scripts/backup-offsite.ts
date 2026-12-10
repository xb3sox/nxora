/**
 * NEXORA — Off-site backup (D64, issue #28).
 *
 * Run: `bun run db:backup:offsite`
 *
 * 1. Runs the normal snapshot + restore drill (scripts/backup.ts). If that
 *    fails, nothing is uploaded.
 * 2. Uploads the new snapshot `.db` and its `.manifest.json` over HTTPS to an
 *    S3-compatible bucket (Cloudflare R2 / Backblaze B2 / AWS S3) with Bun's
 *    built-in S3 client, then checks each object exists with the same size.
 *
 * Config (env only): BACKUP_S3_ENDPOINT (https), BACKUP_S3_BUCKET,
 * BACKUP_S3_ACCESS_KEY_ID, BACKUP_S3_SECRET_ACCESS_KEY, optional
 * BACKUP_S3_REGION (default "auto"), BACKUP_S3_PREFIX. Secret values are never
 * printed. Config is validated BEFORE the snapshot is taken.
 *
 * Exit codes: 0 = snapshot verified AND uploaded AND remote sizes match, 1 = anything else.
 */
import { runBackup } from "./backup";
import { bunObjectStore } from "./lib/offsite-bun";
import { loadOffsiteConfig, redact, uploadSnapshot } from "./lib/offsite";

async function main(): Promise<number> {
  const cfg = loadOffsiteConfig(process.env);
  if (!cfg.ok) {
    console.error("[offsite] configuration error — nothing uploaded:");
    for (const e of cfg.errors) console.error(`[offsite]   - ${e}`);
    return 1;
  }
  const { config } = cfg;

  const backup = await runBackup();
  if (backup.code !== 0 || !backup.snapshot || !backup.manifest) {
    console.error("[offsite] local backup/drill did not pass — nothing uploaded.");
    return 1;
  }

  try {
    const report = await uploadSnapshot(bunObjectStore(config), config.prefix, backup.snapshot, backup.manifest);
    console.log(`[offsite] uploaded ${report.snapshotKey} (${report.snapshotBytes} bytes)`);
    console.log(`[offsite] uploaded ${report.manifestKey} (${report.manifestBytes} bytes)`);
    console.log(`[offsite] SUCCESS — bucket=${config.bucket} endpoint=${new URL(config.endpoint).host}; remote sizes match.`);
    return 0;
  } catch (err) {
    console.error("[offsite] ERROR:", redact(err instanceof Error ? err.message : String(err), config));
    return 1;
  }
}

process.exit(await main());
