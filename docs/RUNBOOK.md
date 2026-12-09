# NEXORA — Operational Runbook

Command-first operational notes for the two-partner deployment. Everything here was read from the code and (where marked VERIFIED) executed. The stop→swap→boot restore drill was **executed live on 2026-11-21** — see the note under §3.

## 1. Deploy path

| Phase | Command (package.json script) | What actually runs |
|---|---|---|
| Dev (this sandbox) | `bun run dev` | `prisma/provision.ts` (idempotent: healthy DB untouched, empty/missing → `db push` + seeds) → `scripts/dev-connector.ts` (keeps connector on :3031 alive) → `next dev -p 3000 \| tee dev.log` |
| Build | `bun run build` | `prisma generate` → provision → `next build` → copies `static/`, `public/`, `db/` into `.next/standalone/` |
| Prod boot | `bun run start` | `NODE_ENV=production bun .next/standalone/server.js \| tee server.log` |

- **Sandbox caveat**: `bun run build` must NOT run in this sandbox (AGENTS.md §7). The build→boot chain was proven by the D15 fresh-clone simulation (provision → build → standalone boot → 200s with real data).
- **CI proof (D62)**: the `production-build` job in `.github/workflows/ci.yml` runs `bun run build` on a GitHub runner on every push/PR, boots `bun .next/standalone/server.js` with `NODE_ENV=production`, `PORT`, `HOSTNAME=127.0.0.1` and throwaway random secrets, and requires 200 from `/`, `/app` and `/api/health`. Not yet run at the time of writing; production-URL checks and real secrets remain owner tasks (#27).
- **DB location** (`src/lib/db.ts` fallback chain): `DATABASE_URL` env → `db/custom.db` at CWD → `.next/standalone/db/custom.db`. Here: `file:/home/z/my-project/db/custom.db`.
- **Prod secrets fail closed**: `NODE_ENV=production` without `NEXORA_SESSION_SECRET`, `NEXORA_ACCESS_CODE`, `NEXT_INTERNAL_SERVICE_TOKEN` → hard error (never run on defaults; SECURITY.md §1). The refusal is **lazy**, not a boot failure: `src/lib/session.ts` throws when the secret is first needed, so the server boots and serves pages and `/api/health`, but `POST /api/session` answers 500 and issues no session. The `production-build` CI job asserts this for each secret.
- The connector is an independent Bun project (`mini-services/connector-service`, port 3031) with its own package.json — start it with `bun run dev` in its directory.
- `.zscripts/` holds the platform's own harness (`dev.sh`, `start.sh`, build scripts) — environment infrastructure, not project commands.

## 2. Backup — VERIFIED

- `bun run db:backup` → `scripts/backup.ts`: online `VACUUM INTO` snapshot (safe while the app writes), then a restore drill on the snapshot itself — `PRAGMA integrity_check` + per-table count comparison (users/opportunities/deals/ledger/contacts) — a JSON manifest, and retention (keeps newest **14**).
- Snapshots: `backups/nexora-<ISO-stamp>.db` + `.manifest.json` (git-ignored). Exit 0 only when the drill PASSED.
- Schedule: daily 03:00 Asia/Riyadh, platform job `nexora-daily-db-backup` (documented SECURITY.md §10; the scheduler lives outside the repo).
- **Executed 2026-11-21 (this runbook's verification)**: snapshot created in 23 ms, integrity ok, live=snapshot counts (2 users / 12 opportunities / 2 deals / 10 ledger entries / 29 contacts), drill PASSED, exit 0.
- **Off-site copy (D64, #28) — built, NOT yet run against a real bucket; restore drill from off-site NOT yet executed.** `bun run db:backup:offsite` runs the same snapshot + local drill, then uploads the newest `.db` and its `.manifest.json` over HTTPS to an S3-compatible bucket (Cloudflare R2 / Backblaze B2 / AWS S3) using Bun's built-in S3 client, and checks each object exists with the same size. Config is env only (put it in the VPS `.env`/systemd environment, never in git): `BACKUP_S3_ENDPOINT` (must be `https://`), `BACKUP_S3_BUCKET`, `BACKUP_S3_ACCESS_KEY_ID`, `BACKUP_S3_SECRET_ACCESS_KEY`, optional `BACKUP_S3_REGION` (default `auto`), optional `BACKUP_S3_PREFIX`. Missing/invalid config exits 1 before anything is snapshotted or uploaded.
  - Daily cron on the VPS, in the app directory with the env loaded (replace the placeholder path):
    ```
    0 0 * * * cd /srv/nexora && set -a && . ./.env && set +a && bun run db:backup:offsite >> logs/backup-offsite.log 2>&1
    ```
    (00:00 UTC = 03:00 Asia/Riyadh.) Use a bucket-scoped key that can write and list but not delete, and set a bucket lifecycle rule for off-site retention; the local retention (14) does not prune the bucket.
  - **Restore drill from off-site**: `bun run db:restore:drill` downloads the newest off-site snapshot to a temp dir, runs `PRAGMA integrity_check` and the manifest's per-table counts on it, prints `PASS`/`FAIL` (exit 0/1) and deletes the temp dir. It never touches the live database file. Run it once after the first real upload and record the result here.

## 2a. Uptime alert (D64, #29)

`.github/workflows/uptime.yml` probes production every 5 minutes (`schedule: */5 * * * *`, also `workflow_dispatch`). It does `curl -fsS`-style GET on `<PRODUCTION_URL>/api/health` (20 s timeout, 2 retries) and fails unless the response is HTTP 200 **and** the body has `"status":"ok"` (the documented healthy shape; a DB outage returns 503 `degraded`). A failed run makes GitHub email the owner (workflow-failure notification, on by default for the person who last touched the schedule/workflow; check Settings → Notifications → Actions).

- **Enable**: repo Settings → Secrets and variables → Actions → **Variables** tab → New repository variable `PRODUCTION_URL` = `https://your-domain.example` (https, no trailing path). While the variable is empty the job exits successfully with a notice, so it is harmless before deploy. It is a variable, not a secret; the job only reads it through `env:`.
- **Test the alert once**: temporarily set `PRODUCTION_URL` to a URL that fails (for example `https://your-domain.example/nonexistent-prefix` — the probe appends `/api/health`, which then 404s), run the workflow from the Actions tab (Run workflow), confirm the failure email arrives, then restore the real value. There is deliberately no URL-override input on the manual run.
- **Honest limits**: GitHub cron is best-effort and runs can be delayed by several minutes (or skipped) under load, so this is not a 5-minute SLA; scheduled workflows are automatically disabled after 60 days without repository activity (re-enable from the Actions tab); the probe runs from GitHub's network, so it does not see a problem that affects only certain regions. Not yet run against a real production URL.

## 3. Restore / incident

### Restore-to-live procedure — ALL STEPS VERIFIED (live drill executed 2026-11-21)

> **Drill record (2026-11-21):** fresh snapshot taken (20ms VACUUM INTO, integrity ok), server stopped, `db/custom.db` swapped with the snapshot (`-wal`/`-shm` absent), booted via `bun run dev`; `/api/health` returned `status:ok` in ~22s and restored counts matched the manifest exactly (users=2, opportunities=12, deals=3, ledger=18, contacts=29). Rollback copy kept as `db/custom.db.pre-drill`.

1. Pick a window; announce it. Writes after the snapshot timestamp are discarded by the swap.
2. Verify the target snapshot: open `backups/nexora-<stamp>.manifest.json` → require `"passed": true` and sane `liveCounts`. (Every backup already drill-PASSes at creation; this re-checks you picked a good one.)
3. Stop the app server (dev: kill the `next dev` process; prod: stop `bun .next/standalone/server.js`). The connector (:3031) can keep running.
4. Keep the incumbent copy, then swap (drop stale `-wal`/`-shm` sidecars if present):
   ```bash
   cd /home/z/my-project
   cp db/custom.db db/custom.db.pre-restore
   cp backups/nexora-<stamp>.db db/custom.db
   rm -f db/custom.db-wal db/custom.db-shm
   ```
5. Boot again (`bun run dev`, or `bun run start` in prod) and watch `tail -f dev.log` (or `server.log`) for `✓ Ready`.
6. Verify:
   ```bash
   curl -s http://localhost:3000/api/health   # expect {"status":"ok","db":{"connected":true,...}}
   ```
   then sign in and spot-check counts against the manifest (Inbox / People / Deals) and the Settings audit trail.
7. If verification fails: `mv db/custom.db.pre-restore db/custom.db` and reboot — you are back to the pre-restore state, and the snapshot is still intact in `backups/`.

### Incident-response checklist

1. **Symptom** — app down, errors, or wrong data.
2. **App log** — `tail -n 100 dev.log` (dev) / `server.log` (prod): status codes, stack traces.
3. **Error log** — Mission Control panel → Error log, or `GET /api/mission-control/errors` with a partner session (401 unauthenticated): ring buffer of the last 200 server/client errors with 24h counts.
4. **Health split** — `/api/health` 200 ok = app+DB up; 503 degraded = app up, DB down (check the `db/` path + file); connection refused = process down (restart).
5. **Connector** — `curl -s http://localhost:3031/health` (expect `{"ok":true,...}`); the Channels view shows the same status chips.
6. **Rollback options** — (a) code: `git revert <commit>` (dev server hot-reloads); (b) data: newest PASSing snapshot via the procedure above; (c) both, if a migration and its data landed together.
7. **After a data restore** — sessions live in the DB: a partner whose sign-in postdates the snapshot re-authenticates with the access code. Tell the other partner what happened (shared audit trail retains the restore-window gap).

## 4. Log rotation

Facts: `dev.log` is written via `tee` (dev script), `server.log` via `tee` (start script); the connector writes `mini-services/connector-service/connector.log`; `logrotate` is NOT installed in this sandbox. Measured here (2026-11-21): truncating a tee-held file frees the disk blocks (`du` 24M → 0) but `tee` keeps its write offset, so the logical size rebounds with a NUL-padded head until writes catch up — read with `tail`, not `head`, right after truncating.

- **Sandbox practice (no new daemons)**:
  ```bash
  du -sh dev.log server.log            # inspect real usage
  truncate -s 0 dev.log                # reclaim; NUL-prefix caveat above
  ```
- **Real-host option (proposed, not configured)** — `/etc/logrotate.d/nexora`:
  ```
  /home/z/my-project/dev.log /home/z/my-project/server.log {
    daily
    rotate 7
    maxsize 50M
    compress
    delaycompress
    missingok
    notifempty
    copytruncate
  }
  ```
  `copytruncate` is required because `tee` holds the file descriptor (a plain rotate would keep feeding the renamed file) and inherits the same NUL-prefix trade-off. Lossless rotation would come from switching the scripts from `| tee <file>` to `>> <file>` (O_APPEND) — a one-line `package.json` change deferred to the owner.

— End of runbook. Update this file when any command, path, or schedule above changes.

## 5. Preview stability watchdog — LIVE since D46

**Root cause it guards**: the Next.js 16 dev server grows monotonically in dev
mode (observed ~1GB in ~90min under normal use; OOM-killed at ~2GB RSS —
`dmesg "Out of memory: Killed process … next-server"`). When the OOM killer
won, the preview died until a human noticed.

**The fix** — `scripts/watchdog.ts` (bun, no deps):

| Mode | Command | What it does |
|---|---|---|
| one-shot act | `bun scripts/watchdog.ts` | one cycle: restart-if-down, RSS guard, connector guard |
| check | `bun scripts/watchdog.ts --check` | report only, no actions |
| daemon | `bun scripts/watchdog.ts --daemon` | one act cycle every 60s, forever (pidfile `logs/watchdog-daemon.pid`) |

Per cycle:
1. Port 3000 down → start dev server (heap-capped `NODE_OPTIONS=--max-old-space-size=1400`).
2. `next-server` RSS > **1536MB** (env `NEXORA_WATCHDOG_RSS_MB`) → **planned** graceful restart BEFORE the OOM killer (TERM→wait→KILL; verified live: 972MB→fresh healthy in 6.4s warm / ~22s cold).
3. `dev.log` > 25MB at restart → rotate (keeps `.1`/`.2`; append-mode fd stays clean).
4. Connector (3031) down → restart `bun --hot index.ts`.
5. Stale duplicate `bun --hot` connector procs (not holding 3031) → kill (one wasted 114MB for days before this).

Ops:
- Action log: `logs/watchdog.log` (hourly heartbeats + every action; self-trims at 2MB).
- Single-instance: one-shot lock `logs/watchdog.lock` (4-min freshness); daemon pidfile + `kill -0`+args re-check; daemon yields to a concurrent one-shot lock.
- Cron `nexora-watchdog-daemon-keeper` (every 8h — IM cron caps at 3 runs/day) only re-launches the daemon if it died. Daily 03:00 backup job unchanged.
- Manual planned restart: `NEXORA_WATCHDOG_RSS_MB=1 bun scripts/watchdog.ts`.
