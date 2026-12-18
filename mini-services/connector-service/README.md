# NEXORA connector service

Standalone Bun service that links WhatsApp and Telegram to NEXORA so chats,
voice notes and images flow into the capture pipeline with **zero manual data
entry**. It owns the live protocol sockets; NEXORA (Next.js on `:3000`) owns
the database. This service is stateless apart from WhatsApp session files on
disk and short-lived in-memory caches.

## How it works

```
WhatsApp phone <--> Baileys socket <----\
                                         +--> normalize --> POST to NEXORA:
Telegram  bot  <---- grammY long poll --/        text/caption -> /api/integrations/webhook (token, idempotent; carries
                                                                              senderRef = stable WA JID / TG user
                                                                              id so NEXORA reconciles the sender
                                                                              into People — D19)
                                                 voice note   -> /api/inbox/voice  (ASR pipeline)
                                                 image        -> /api/inbox/image  (vision pipeline)

NEXORA UI <--(Caddy :81/?XTransformPort=3031)--> socket.io (default /socket.io path)
                                                    rooms: qr | status | connected | error | source-message
```

The client connects with `io("/?XTransformPort=3031")` — default socket.io
path — so the gateway query param survives and the REST routes stay free.

- **Linking WhatsApp**: NEXORA asks this service to start a Baileys session
  (`POST /connect/whatsapp {connectionId}`). The service generates a QR (data
  URL, ~55 s window) or a phone-number pairing code
  (`POST /connect/whatsapp/pair {connectionId, phone}`). On `connection.open`
  it reports `CONNECTED` to NEXORA; on unexpected close it auto-reconnects
  with capped backoff unless the session was logged out or the user
  disconnected.
- **Linking Telegram**: NEXORA posts the BotFather token
  (`POST /connect/telegram {connectionId, token}`); the service validates with
  `getMe` and starts long polling. Any chat the bot sees is tracked for source
  discovery.
- **Watched sources**: NEXORA decides what gets bridged. The service pulls the
  enabled source list (`GET /api/connections/watched`, internal token) on
  connect, on change (`POST /internal/refresh-sources` nudge) and every 60 s.
  Modes: `ALL` (forward everything), `MENTIONS` (only messages mentioning us),
  `SUMMARY` (buffer in memory, forward a digest every 5 min or 20 messages —
  in-memory only, cleared on restart).
- **Source sync**: `POST /sources/sync/:connectionId` — WhatsApp: groups via
  `groupFetchAllParticipating()` plus DMs seen since connect; Telegram: chats
  the bot has seen. Results are pushed to NEXORA which upserts `WatchedSource`
  rows.

## HTTP API (internal token required on every route except /health)

| Method | Path | Purpose |
|---|---|---|
| GET | `/health` | liveness (no auth) |
| POST | `/connect/whatsapp` `{connectionId}` | start Baileys link flow |
| POST | `/connect/whatsapp/pair` `{connectionId, phone}` | request pairing code |
| POST | `/connect/telegram` `{connectionId, token}` | validate + start bot |
| GET | `/status/:connectionId` | status, QR, pairing code |
| POST | `/disconnect/:connectionId` | stop socket, keep session files |
| DELETE | `/session/:connectionId` | wipe session files (fresh QR needed) |
| POST | `/sources/sync/:connectionId` | discover sources, push to NEXORA |
| POST | `/internal/refresh-sources` `{connectionId}` | NEXORA nudges watched re-pull |

## Ports, env, auth

- Port **3031** (hard-coded; NEXORA stays on 3000; the Caddy gateway exposes
  both through `?XTransformPort=3031`).
- `.env`:
  - `NEXT_INTERNAL_SERVICE_TOKEN` — shared secret; every NEXORA call carries
    `x-internal-token` and every service-to-NEXORA call carries the same.
    Never logged, never echoed. Required in production (the service
    refuses to boot without it). In development, when it is unset, the service
    and the web app share a random per-install token in the git-ignored
    `.dev-internal-token` file at the repository root — whichever starts first
    creates it (D50). Running the two from different checkouts requires the
    env var on both.
  - `NEXORA_BASE_URL` — default `http://localhost:3000`.
  - `CONNECTOR_SESSIONS_DIR` — optional absolute folder for the WhatsApp session
    files (default: `sessions/` next to `index.ts`). Set it to a folder that
    survives a deploy; the files are login credentials for the linked phone,
    so keep the folder private and out of git.
  - `CONNECTOR_ALLOWED_ORIGINS` — comma-separated CORS allowlist for the
    browser socket.io connection (production: set it to the deployed origin;
    unset allows the configured default only).
- The service signs in to NEXORA via `POST /api/session` (passwordless
  two-partner deployment) to obtain the cookie required by the voice/image
  ingestion routes, using the owner identity returned by the watched endpoint.
  NEXORA sessions are revocable server-side (D20): if a cached cookie dies
  (revocation, restart, token cutover), voice/image forwarding re-signs-in
  once and retries — `originalRef` idempotency upstream makes the retry safe.

## Honest limitations

- **Baileys is the unofficial WhatsApp Web protocol — testing-grade.** It is
  not an official API; WhatsApp can break it or associate/link unusual activity
  with the account. For production, the official path is the **WhatsApp
  Business Cloud API** (Meta app credentials; NEXORA's generic webhook already
  accepts its payloads). Use this connector for private/internal testing.
- Only one WhatsApp session per connection row; session files live under
  `sessions/<connectionId>` on THIS machine only (they never leave it; NEXORA
  stores no media bytes).
- Telegram discovery is limited to chats the bot actually sees (Bot API has no
  "list chats" endpoint); groups must message the bot at least once before
  they can be watched.
- SUMMARY-mode digests buffer in memory only — a service restart drops the
  pending buffer (raw messages are never lost; they are simply not forwarded).
- Media download caps at ~20 MB; oversized media is skipped with a log line.
- Linking a WhatsApp account requires a real phone with WhatsApp (QR scan or
  pairing code on the device) — this cannot be exercised from the sandbox.

## Run

```bash
cd mini-services/connector-service
bun run dev          # bun --hot index.ts (port 3031)
```

Verify:

```bash
curl -s localhost:3031/health
curl -s -H "x-internal-token: $NEXT_INTERNAL_SERVICE_TOKEN" localhost:3031/status/<connectionId>
```
