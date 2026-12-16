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
- **Container deploy (D63)**: production on the owner's server runs from `Dockerfile` + `docker-compose.yml`, not from `bun run start` — see §6. The `docker-build` CI job builds the image and boots the compose stack on an empty volume.
- **DB location** (`src/lib/db.ts` fallback chain): `DATABASE_URL` env → `db/custom.db` at CWD → `.next/standalone/db/custom.db`. Here: `file:/home/z/my-project/db/custom.db`.
- **Prod secrets fail closed**: `NODE_ENV=production` without `NEXORA_SESSION_SECRET`, `NEXORA_ACCESS_CODE`, `NEXT_INTERNAL_SERVICE_TOKEN` → hard error (never run on defaults; SECURITY.md §1). The refusal is **lazy**, not a boot failure: `src/lib/session.ts` throws when the secret is first needed, so the server boots and serves pages and `/api/health`, but `POST /api/session` answers 500 and issues no session. The `production-build` CI job asserts this for each secret.
- The connector is an independent Bun project (`mini-services/connector-service`, port 3031) with its own package.json — start it with `bun run dev` in its directory.
- **Publishing on Z.ai for real use (D73)**: follow [ZAI-DEPLOY.md](ZAI-DEPLOY.md) — the packaged preview database must not be the production database. NOT VERIFIED on Z.ai.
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

## 6. Deploy to a VPS (Docker Compose) — D63

Production target: the owner's own Linux server. One `docker compose` stack: the app image (`Dockerfile`), Caddy in front for automatic HTTPS (`deploy/Caddyfile`), and one data volume. Files: `Dockerfile`, `.dockerignore`, `docker-compose.yml`, `deploy/docker-entrypoint.sh`, `deploy/Caddyfile`, `.env.production.example`.

**Evidence labels.** `VERIFIED-IN-CI` = asserted by the `docker-build` job in `.github/workflows/ci.yml` on every push/PR (same compose file, `NEXORA_DOMAIN=localhost`, throwaway `openssl rand` secrets, empty volume). That job was written without a Docker daemon available (the sandbox has the client only) and **had not yet run on a runner at the time of writing — the labels hold from its first green run**. `NOT VERIFIED` = written from the code and the tools' documentation, never executed. Nothing in this section has been run on a real server.

### 6.1 What is where

| Thing | Location | Set by |
|---|---|---|
| SQLite database | volume `nexora-data` → `/data/db/custom.db` | `DATABASE_URL` (image ENV; `src/lib/db.ts`) |
| Capture files (uploaded originals) | `/data/captures/` | `NEXORA_CAPTURE_DIR` (image ENV; `src/lib/capture-files.ts`) |
| Local backups | `/data/backups/` | `scripts/backup.ts` writes `backups/` under its working directory; the `backup` tool runs in `/data` |
| TLS certificates | volumes `caddy-data`, `caddy-config` | Caddy |
| Logs | `docker compose logs app` / `caddy` (json-file, 5 × 10 MB) | `docker-compose.yml` |
| Secrets | `.env` next to `docker-compose.yml` (git-ignored, `chmod 600`) | owner |

On the host the data volume is `/var/lib/docker/volumes/nexora_nexora-data/_data`. Nothing a partner writes is inside the image; removing and recreating the containers keeps the data (VERIFIED-IN-CI). `docker compose down -v` or `docker volume rm nexora_nexora-data` **deletes the database**.

Local backups sit on the same volume as the database — they protect against a bad change, not against losing the server (see §2).

### 6.2 First boot and the demo dataset — owner decision

**Owner decision (2026-12-09, D66): `principals`** — the production volume starts with the two partner accounts only, no demo data. The variable stays required (no default in compose).

`deploy/docker-entrypoint.sh` creates the database **once**, on an empty volume, by copying a template that was built into the image by `prisma/provision.ts`. The app never seeds at runtime in production (`src/lib/bootstrap.ts` is development-only). Which rows the template holds is `NEXORA_FIRST_BOOT_DATA` in `.env`, read at image build, with **no default**:

| Value | Empty volume starts with |
|---|---|
| `principals` | schema, the two partner accounts (required for sign-in; fixed ids in `prisma/seed.ts`), the Mission Control baseline. No companies, contacts, opportunities, deals, ledger or audit rows. VERIFIED-IN-CI (2 users, 0 opportunities / deals / ledger entries / contacts) |
| `demo` | the above plus the demo dataset of `prisma/seed.ts` (14 companies, 29 contacts, 12 opportunities, 2 deals, 10 ledger entries, audit rows) — what `bun run build` has always produced. Ledger and audit rows are append-only (R3): they cannot be removed through the product afterwards, only by starting from a new volume. NOT VERIFIED in the container (the `production-build` job covers the same provisioner outside Docker) |

The value only matters while the volume is empty. If a volume that was initialised before has lost its database file, the container **refuses to start** rather than create a new one (marker `/data/db/.nexora-initialized`); restore a backup (6.6).

### 6.3 Install and start

1. **Server prerequisites** — NOT VERIFIED. A Linux server with ports 80 and 443 open to the internet, a DNS A/AAAA record for the domain pointing at it, and roughly 4 GB of memory free for the image build (`next build`; not measured on a small server).
2. **Install Docker Engine with the compose plugin (Docker 25 or newer)** — NOT VERIFIED on the server (the CI runner image ships it):
   ```bash
   curl -fsSL https://get.docker.com | sudo sh
   sudo docker compose version
   ```
3. **Clone** — NOT VERIFIED:
   ```bash
   sudo mkdir -p /opt/nexora && sudo chown "$USER" /opt/nexora
   git clone https://github.com/xb3sox/nxora.git /opt/nexora && cd /opt/nexora
   ```
4. **Create `.env`** — the required-variable check is VERIFIED-IN-CI (the unchanged template is refused because its three secrets are empty); the values are the owner's:
   ```bash
   cp .env.production.example .env && chmod 600 .env
   openssl rand -hex 32   # run once per secret, paste into .env
   nano .env              # NEXORA_DOMAIN, NEXORA_FIRST_BOOT_DATA, and fill the three EMPTY secrets
   ```
   `NEXORA_SESSION_SECRET`, `NEXORA_ACCESS_CODE` and `NEXT_INTERNAL_SERVICE_TOKEN` are the three values production refuses to run without (§1). `NEXORA_DOMAIN` is the bare hostname; compose derives `NEXT_PUBLIC_SITE_URL` and `NEXORA_ALLOWED_ORIGINS` (`https://<domain>`) from it.
5. **Build and start** — VERIFIED-IN-CI:
   ```bash
   sudo docker compose --profile tools build
   sudo docker compose up -d
   sudo docker compose ps          # app: healthy, caddy: running
   sudo docker compose logs app    # "[entrypoint] empty volume: database created from the image template"
   ```
6. **Verify the three URLs** — VERIFIED-IN-CI against `https://localhost` with Caddy's internal certificate; a public Let's Encrypt certificate for a real domain is NOT VERIFIED:
   ```bash
   for p in / /app /api/health; do curl -fsS -o /dev/null -w "%{http_code} $p\n" "https://$NEXORA_DOMAIN$p"; done
   curl -fsS "https://$NEXORA_DOMAIN/api/health"   # {"status":"ok","db":{"connected":true,...}}
   ```
   Then sign in in a browser with the access code. Sign-in through the proxy, the `Secure` session cookie and the rejection of another origin (403) are VERIFIED-IN-CI.

### 6.4 Backups in the container

```bash
sudo docker compose run --rm backup     # snapshot + restore drill -> /data/backups (VERIFIED-IN-CI)
```
Daily schedule on the host — NOT VERIFIED: `0 3 * * * cd /opt/nexora && docker compose run --rm -T backup >> /var/log/nexora-backup.log 2>&1` in root's crontab.

### 6.5 Update and rollback

Update — the individual commands are VERIFIED-IN-CI (build, `backup`, `migrate` on an in-sync schema, `up`); an update across a real schema change is NOT VERIFIED:
```bash
cd /opt/nexora
git rev-parse HEAD                          # note it: the rollback target
sudo docker compose run --rm backup         # snapshot before anything changes
git pull --ff-only
sudo docker compose --profile tools build   # the running containers keep the old image until `up`
sudo docker compose run --rm migrate        # prisma db push; refuses changes that would lose data
sudo docker compose up -d
```
If `migrate` refuses, stop: a data-losing schema change needs an explicit owner decision (AGENTS.md §6), not a flag.

Rollback (code) — NOT VERIFIED:
```bash
git checkout <previous-commit>
sudo docker compose --profile tools build && sudo docker compose up -d
```
If the update changed the schema, also restore the pre-update snapshot (6.6): older code may not read a newer schema.

### 6.6 Restore a snapshot in the container — NOT VERIFIED

Same procedure as §3, with the container paths:
```bash
sudo docker compose stop app
sudo docker compose run --rm backup sh -c '
  cp /data/db/custom.db /data/db/custom.db.pre-restore 2>/dev/null
  cp /data/backups/nexora-<stamp>.db /data/db/custom.db &&
  rm -f /data/db/custom.db-journal /data/db/custom.db-wal /data/db/custom.db-shm'
sudo docker compose start app
curl -fsS "https://$NEXORA_DOMAIN/api/health"
```

### 6.7 Not in this stack

- **Connector service (WhatsApp / Telegram)** — left out. Its README calls the WhatsApp side testing-grade and names the WhatsApp Business Cloud API as the production path; the browser reaches it through the sandbox gateway's `?XTransformPort=3031` routing, which the production proxy does not provide; and linking needs a real phone, so none of it could be proven. The Channels view will show the connector as unreachable. Owner decision (2026-12-09, D66): the connector is NOT part of the v1 production deployment (testing-grade per its README); in production Channels shows it offline, and manual capture, paste, upload and the generic webhook remain.
- **Mission Control** inspects the repository (source files, git, docs) at runtime (`src/lib/mission-control.ts`); the image holds only the built server, so its probes have nothing to read. `NEXT_PUBLIC_MISSION_CONTROL=0` in `.env` removes it at build. Behaviour in the container is NOT VERIFIED.
- **AI features** use `z-ai-web-dev-sdk`, which reads its credentials from a `.z-ai-config` file in the working directory, the home directory or `/etc` (the file is git-ignored and never copied into the image). `docker-compose.yml` carries a commented-out read-only mount of `./.z-ai-config` to `/etc/.z-ai-config`; the file must be readable by uid 1000. NOT VERIFIED — without it, AI extraction and chat fail while the rest of the app works (expected from the code, not exercised).
- Off-site backups, uptime monitoring, log shipping.

### 6.8 Haraj listing collector (D67/D68/D69) — optional, off by default

Reads public `haraj.com.sa` tag pages and stores a pointer (link, title, price, city) for each ad that fits: a for-sale ad that fits an open BUYER opportunity (stored as SELLER), a wanted ad that fits an open SELLER opportunity (stored as BUYER), or a wanted ad and a for-sale ad of the same run that fit each other (both stored). The normal match recompute then raises the bell notice — only for pairs whose content fits (D68). The people behind these ads are strangers: nothing about them is stored, and the partner contacts each side through the "Open on Haraj" link. Rules and limits: ARCHITECTURE.md section 5a.

What the partner sees (D69): in an opportunity's Matches the Haraj ads come best first — within budget before over budget, same city first, bigger saving first, newest first — each with one line that says why ("SAR 12,500 under budget · same city"). When the want is linked to a contact, "Send to <name> on WhatsApp" opens WhatsApp with a ready message (ad title, price, city, Haraj link); the partner presses send — NEXORA sends nothing. It needs a phone on the contact (05xxxxxxxx, +966…, or any number with its country code); without one the button is "Copy message". Give the want a budget and a city (e.g. "Riyadh" or "الرياض") to get the full line. The Command Center brief lists up to three new Haraj matches of the last 24 hours. Spare-part and scrap ads ("قطع غيار", "تشليح") are no longer shown for a want that does not say so — to look for parts, write the term into the requirements.

Turn on — in `/opt/nexora/.env` (passed to the `collect-haraj` tool service only):
```bash
HARAJ_COLLECT_TAGS=حراج السيارات,حراج العقار      # Haraj tag names, comma-separated, max 10; empty = off
HARAJ_COLLECT_OWNER_EMAIL=partner@example.com     # the NEXORA user who owns what is stored
```
`HARAJ_COLLECT_DELAY_MS` (optional) raises the pause between requests; it is kept within 5000–600000 (5 s to 10 min) — a smaller value becomes 5000, a larger one 600000. A `Crawl-delay` in Haraj's robots.txt raises the pause the same way; if it asks for more than 10 minutes the run stops.

```bash
sudo docker compose run --rm collect-haraj bun /app/scripts/collect-haraj.ts --dry-run   # fetch + count, writes nothing
sudo docker compose run --rm collect-haraj                                                # one real run
```
Schedule on the host (root's crontab), every 30 minutes, the same way as the backup: `17,47 * * * * cd /opt/nexora && docker compose run --rm -T collect-haraj >> /var/log/nexora-collect-haraj.log 2>&1`. One run takes about 5 s per tag plus the image start (longer with a raised pause). Runs never overlap: a run takes a lock file next to the database (`/data/db/custom.db.collect-haraj.lock`) and a second run started meanwhile — a dry run too — logs "another run is in progress" and exits 0 without requesting anything. A lock left by a killed run is taken over after 30 minutes; to run sooner, check that no `collect-haraj` container is running and delete the file.

Turn off: empty `HARAJ_COLLECT_TAGS` (the script then exits before any request) or remove the crontab line. Already stored opportunities stay; archive or delete the ones no longer wanted. A deleted one is not collected again: its listing id stays in the audit row of its creation. (Records collected before this was added carry no listing id there, so one of those can come back once after a delete — archive it instead.)

Exit code 1 = configuration error, or the run stopped early (robots.txt unreadable or not a robots.txt, a `Crawl-delay` above 10 minutes, HTTP 403/429 or any 5xx, bot challenge, two failed requests in a row) — the log line says which. A stopped run is not retried; the next scheduled run starts fresh. If runs keep stopping, turn the collector off.

The log line of a run reports `parsed`, `wanted`, `forSale`, `fitting`, `created` and `createdBuyers`. Before the requests, the run logs how many open opportunities it fits ads against, and — when there are any — how many of them "cannot match any ad" because they hold no keywords. The run no longer exits early when there are no open opportunities to fit against, because two ads can fit each other.

Writing a want that finds ads: put the few words that must be in the ad's title into the opportunity's requirements ("تويوتا كامري", "BMW X5", "شقة ايجار") — every one of them must be there as a whole word, so a sentence finds nothing. Short words count. Ads on Haraj are mostly Arabic: write the want in Arabic, as sellers write it ("Camry" never finds "كامري", "هايلكس" never finds "هايلوكس"). The rule also reads the Arabic mirror columns (`requirementsAr`, `offerAr`) — either version matching whole is enough — but no API route or form writes them today, so only seeded or imported records carry one. Leave out the city and words like "مطلوب"; a budget of 0 is read as no budget. Ads marked sold (تم البيع, مباع, انباع) are skipped, and filler prices (under 10 SAR, 1111, 12345) are stored as no price.

Status: outside Docker, `bun run collect:haraj --dry-run` was run against one live tag page (2026-12-15, twice: 21 listings parsed each time; the second run, with D68, read 0 as wanted and 21 as for sale). The wanted reading and Haraj↔Haraj storage are verified on synthetic ads only. The review fixes of the same day (phone forms, pause clamp, robots.txt checks, `Crawl-delay`, body cap, 5xx stop, text prices, lock, audit listing id, budget rule) and the edge-case pass (whole words, short keywords, both language fields, sold ads, placeholder prices) are verified by unit tests only; no request was made to Haraj after them. D69 (rule fixes, order, reason line, WhatsApp / copy button, brief lines) is verified by unit tests, API E2E and a browser check on synthetic records only (EN/AR, light/dark, 1440 and 390 wide); WhatsApp itself was not opened and no real ad was involved. The compose service and the crontab line are NOT VERIFIED (no Docker daemon where this was written).
