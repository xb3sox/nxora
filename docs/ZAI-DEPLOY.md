# Publishing NEXORA on Z.ai for real use (D73)

**Who this is for:** the Z.ai full-stack agent working in the Z.ai workspace of this project (`/home/z/my-project`), finishing the setup so the two partners can use the published app with real data.

**Read first:** [AGENTS.md](../AGENTS.md). Its rules R1–R9 apply to you. This file tells you what to set up, in what order, how to check it, and when to stop and ask the owner.

**Status of this guide:** every command below was run and seen to work in another sandbox on 2026-12-16, on throwaway paths. Nothing here was run on Z.ai itself. What Z.ai's platform offers (settings for environment variables, storage that survives a publish, scheduled commands) is **UNKNOWN** to the authors — step 1 is you finding out.

---

## The one risk that matters

Z.ai's publish harness (`.zscripts/`, do not edit it) packages the **preview database** `db/custom.db` into the published app (`.zscripts/database-runtime-build.sh`), and the published app uses that packaged copy at `/app/db/custom.db` unless `DATABASE_URL` says otherwise (`.zscripts/start.sh`).

Left like that, two things go wrong:

1. The preview database holds a **demo dataset** (companies, contacts, deals, ledger entries). It would become the partners' production data, and ledger and audit rows can never be removed (R3).
2. **Every publish replaces the live database** with the preview one. Real contacts, deals and ledger history entered since the last publish are lost.

So real use needs the production database to live **outside the project and outside the published package**, in storage that survives a publish, and the published app must be pointed at it with `DATABASE_URL`. Everything else in this guide follows from that.

## Rules for this job

- **Never** put a secret in a file that git tracks, in a commit, in a log you print, or in a chat message. Secrets go only into the platform's environment-variable settings.
- **Never** point the published app at `db/custom.db` or anything under `/app` for real use.
- **Never** run `bun run db:seed`, `bun run db:seed:force` or `bun run db:push:force` against the production database. They wipe or can lose data.
- **Never** copy the preview database over the production database.
- Do not edit `.zscripts/`, permission code, the session model, ledger code or matching rules for this job. If something there looks wrong, report it; do not change it.
- Do not run `bun run build` by hand in the workspace (AGENTS.md section 7). The platform's publish runs the build.
- If a step fails, stop at that step. Report the exact command and its output. Do not work around it and do not go live.

---

## Step 1 — Find out what the platform offers, and tell the owner

Answer these four questions from the platform's own settings and documentation, not from guesses:

| # | Question | If the answer is no |
|---|---|---|
| A | Can the published app be given **environment variables** (secret ones) that survive a publish? | **Stop.** Real use is not possible here. Tell the owner. |
| B | Is there a **folder that survives a publish** and that the published app can read and write? Call it `DATA_DIR`. | **Stop.** Real use is not possible here. Tell the owner. |
| D | Does the platform's **build step** (publish) also receive `DATABASE_URL`? | Either answer is workable. If yes, the build runs `prisma/provision.ts` against the production path on every publish: harmless on a healthy database, but it means step 3 **must** be done before the first publish — otherwise the build creates the database there itself, **with the demo dataset**. Prefer giving `DATABASE_URL` to the running app only, if the platform lets you choose. |
| C | Can a **command run on a schedule** (cron or similar) with the same environment and `DATA_DIR`? | Continue. The app works; backups and the Haraj collector must then be run by hand. Tell the owner. |

How to test B honestly: write a small file into the candidate folder from the published app's environment, publish again, and check the file is still there with the same content. A folder that only looks permanent is not enough.

Write the four answers, and the path of `DATA_DIR`, in your report. If A or B is no, the owner's other option is their own server (docs/RUNBOOK.md section 6) — say so and stop.

## Step 2 — Set the environment variables

Set these in the platform's environment settings for the published app. Generate each secret separately.

```bash
openssl rand -hex 32
```

| Variable | Value | Notes |
|---|---|---|
| `NEXORA_SESSION_SECRET` | a fresh `openssl rand -hex 32` | Signs session cookies. Changing it signs everyone out. |
| `NEXT_INTERNAL_SERVICE_TOKEN` | another fresh `openssl rand -hex 32` | Must differ from the session secret. |
| `NEXORA_ACCESS_CODE` | **chosen by the owner** — ask them | The code both partners type to sign in. At least 12 characters. Do not invent it and do not show it back in chat. |
| `NEXORA_ALLOWED_ORIGINS` | the public address, e.g. `https://name.example` | Scheme and host only: no path, no trailing slash. Several addresses: comma-separated. A wrong value makes every save fail with 403. |
| `DATABASE_URL` | `file:<DATA_DIR>/nexora.db` | Absolute path. Must not be inside the project or under `/app`. |
| `NEXT_PUBLIC_MISSION_CONTROL` | `0` | Optional. Removes the internal engineering panel from the published app. Read at build time. |

Without the first three, the published app still starts and serves pages, but sign-in answers 500 (it fails closed on purpose). That symptom means a missing secret, not a broken build.

## Step 3 — Create the production database (once, before the first publish)

This command creates the schema, the two partner accounts and the Mission Control baseline — **no demo data**. It only runs when no file exists at the production path yet:

```bash
test ! -e "<DATA_DIR>/nexora.db" && DATABASE_URL="file:<DATA_DIR>/nexora.db" NEXORA_SEED_PRINCIPALS_ONLY=1 bun prisma/provision.ts
```

Expected last line: `[provision] done — 2 users seeded at file:<DATA_DIR>/nexora.db`. No output at all means the file already exists and nothing was run.

**This is a creation command, not a repair command. Never run `prisma/provision.ts` by hand against a database that is in use.** When it finds no users it rebuilds the database from nothing, and that rebuild deletes every business table, ledger and audit history included — the `NEXORA_SEED_PRINCIPALS_ONLY` setting only stops demo data being added afterwards; it does not protect existing data. Two guards exist (a database with users is left untouched; a non-empty file that cannot be read is refused), but do not rely on them: once the partners have started, this step is over for good. A damaged production database is restored from a backup (step 7), never re-provisioned.

Do not set `NODE_ENV=production` for this command.

## Step 4 — Preflight, then publish

Run the preflight with the same variables the published app has. It is read-only and never prints a secret.

```bash
bun scripts/prod-preflight.ts --first-boot
```

Every check line must say `PASS` and it must end with `All checks passed.` (exit code 0). It checks the variables of the shell it runs in: run it where the published app's own variables are set, not in a shell that only has the workspace `.env` (it prints a `NOTE` when a `.env` file is present). A pass does **not** prove the published app is using this database — step 5 does. `--first-boot` also requires the database to hold no business data yet; use it only before the partners start.

Then publish with the platform's own publish action.

## Step 5 — Check the published app

Replace the address with the real one.

```bash
bun scripts/prod-preflight.ts --url https://name.example
```

The extra line `live /api/health` must pass (HTTP 200, status ok, database connected). It only shows that the app is up with *a* database — it passes on the packaged demo database too. The checks below are the real proof; none of them may be skipped.

Then check by hand, in a browser, on the published address:

1. `/` shows the marketing page; `/app` shows the sign-in screen.
2. Sign in with the owner's access code. (The owner does this, or gives you the code in a way they choose — never paste it into chat or a file.)
3. The app is **empty**: no demo companies, contacts or deals. If demo data shows, `DATABASE_URL` is not reaching the published app — stop and fix that; do not let the partners start.
4. Create one test request ("New request"), reload the page, and see it still there.
5. **Publish once more** and check the test request is **still there**. This is the proof that a publish does not replace the database. If it is gone, stop: real use is not safe.
6. Delete the test request.

## Step 6 — After every later publish

A publish brings new code. The production database keeps its old shape until you update it.

```bash
cd <DATA_DIR> && DATABASE_URL="file:<DATA_DIR>/nexora.db" bun /home/z/my-project/scripts/backup.ts
```

```bash
cd /home/z/my-project && DATABASE_URL="file:<DATA_DIR>/nexora.db" bun run db:push
```

```bash
bun scripts/prod-preflight.ts --url https://name.example
```

Take the backup first. `db:push` refuses a change that would lose data; if it refuses, **stop and ask the owner** — never use `db:push:force` here.

## Step 7 — Backups

The backup is a consistent snapshot with a built-in restore check. It writes into a `backups` folder under the directory it is run from, so run it from `DATA_DIR` to keep snapshots out of the published package. It keeps the newest 14.

```bash
cd <DATA_DIR> && DATABASE_URL="file:<DATA_DIR>/nexora.db" bun /home/z/my-project/scripts/backup.ts
```

Expected: `restore drill: PASSED` and `SUCCESS — snapshot verified at …`.

If step 1 question C is yes, schedule it once a day. If not, tell the owner it must be run by hand, and how. A copy outside Z.ai (docs/RUNBOOK.md section 2) is the owner's decision.

## Step 8 — Haraj collector (optional, only when the owner says so)

Off unless `HARAJ_COLLECT_TAGS` is set. Details and limits: docs/RUNBOOK.md section 6.8. It needs outbound access to `haraj.com.sa`.

Set for the scheduled command **and** for the published app (the app reads the first one only to show On / Off in Settings):

- `HARAJ_COLLECT_TAGS` — Haraj tag names, comma-separated, at most 10. The owner chooses them.
- `HARAJ_COLLECT_OWNER_EMAIL` — the partner who owns what is stored. The owner chooses.

First a dry run, which writes nothing:

```bash
DATABASE_URL="file:<DATA_DIR>/nexora.db" bun run collect:haraj --dry-run
```

Then, if the owner agrees with what it reports, schedule the real run every 30 minutes:

```bash
DATABASE_URL="file:<DATA_DIR>/nexora.db" bun run collect:haraj
```

Do not raise its speed, do not add logins or proxies, and do not change what it stores (link, title, price, city only — D67). If it stops with 403, 429 or a challenge, leave it stopped and report it.

## Step 9 — AI features

AI features use `z-ai-web-dev-sdk`, which reads its credentials from a `.z-ai-config` file (working directory, home directory or `/etc`). Whether the published app on Z.ai has that file is **UNKNOWN**. Check by signing in and asking the assistant one question about a record. If it fails, the rest of the app still works; report it and do not put credentials in the repository.

## Step 10 — WhatsApp and Telegram (the connector service)

WhatsApp is linked for free through the built-in connector (`mini-services/connector-service`, details in its README): the partner scans a QR code with their phone, like WhatsApp Web. No Meta account or paid API is needed. It is the unofficial WhatsApp Web protocol: WhatsApp can break it or restrict a number that behaves unusually. Tell the owner this once.

The connector is a **second long-running process** next to the app. Whether the published app on Z.ai can run one is **UNKNOWN** — find out first:

| # | Question | If the answer is no |
|---|---|---|
| E | Can a second process (`bun index.ts` in `mini-services/connector-service`, port 3031) keep running beside the published app, with outbound access to WhatsApp and Telegram? | **Stop this step.** The rest of the app works; Channels shows the connector as offline. Tell the owner: the connector then needs their own server (docs/RUNBOOK.md section 6.7). |
| F | Does the browser reach port 3031 through the same address (the gateway's `/?XTransformPort=3031`)? | Linking cannot show its QR code live. Report it; do not open the port to the internet without the gateway. |

If E and F are yes, set for the connector process:

| Variable | Value |
|---|---|
| `NODE_ENV` | `production` |
| `NEXT_INTERNAL_SERVICE_TOKEN` | the **same** value as the app's (step 2) |
| `NEXORA_BASE_URL` | the app's address as the connector reaches it, e.g. `http://localhost:3000` |
| `CONNECTOR_ALLOWED_ORIGINS` | the public address, same value as `NEXORA_ALLOWED_ORIGINS` |
| `CONNECTOR_SESSIONS_DIR` | `<DATA_DIR>/connector-sessions` — so a publish does not force a new QR scan |

Start it and check:

```bash
cd mini-services/connector-service && bun install --frozen-lockfile && bun index.ts
```

```bash
curl -s localhost:3031/health
```

The owner chose to link a **spare number**, not their main one (2026-12-18), so a restriction by WhatsApp cannot touch the main number. Then the owner (not you) links that phone: Channels → WhatsApp → Connect → scan the QR code with the phone (WhatsApp → Linked devices). After it shows Connected, they choose which chats to watch; nothing is read until they do. Publish once more and confirm it is still Connected — that proves `CONNECTOR_SESSIONS_DIR` survives.

The session files in `CONNECTOR_SESSIONS_DIR` are login credentials for that phone: never copy them into the repository, a log or a chat. Do not include them in a backup that leaves the server unencrypted.

---

## Troubleshooting

| Symptom | Cause | Fix |
|---|---|---|
| Sign-in answers 500 | one of the three secrets is not reaching the published app | step 2; then publish again |
| Every save answers 403 | `NEXORA_ALLOWED_ORIGINS` does not exactly equal the address in the browser bar | fix the value: scheme and host only |
| Signed in, then signed out on the next click | likely the browser is not sending the session cookie back (not confirmed on Z.ai): the cookie needs `https`, and a browser that blocks third-party cookies drops it when the app is shown inside another site's frame | open the public `https` address directly, in its own tab |
| Demo data shows in the published app | the app is using the packaged database | `DATABASE_URL` is not set for the published app (step 2) |
| Data gone after a publish | the database is inside the package, or `DATA_DIR` does not survive a publish | step 1 question B; restore the newest backup (docs/RUNBOOK.md section 3) |
| An error about a missing column or table after a publish | the database has the old shape | step 6 |
| Channels says the connector is offline | the connector process is not running, or its `NEXT_INTERNAL_SERVICE_TOKEN` differs from the app's | step 10 |
| WhatsApp asks for a new QR scan after every publish | session files are inside the project folder | set `CONNECTOR_SESSIONS_DIR` (step 10) |
| Settings shows the Haraj collector as Off while it runs | `HARAJ_COLLECT_TAGS` is set for the schedule but not for the published app | set it for both |

## What to report to the owner when done

Keep it short and plain:

1. Answers to questions A, B, C and D, and the path of `DATA_DIR`.
2. The published address.
3. The output of both preflight runs (it contains no secrets).
4. The result of the "publish once more" test in step 5.
5. Whether a daily backup is scheduled, and where snapshots are kept.
6. Whether the Haraj collector is on, and whether AI features work.
7. Answers to questions E and F, and whether the connector is running (step 10).
8. Anything you could not do or could not verify, said plainly. Do not report a step as done unless you saw it work.
