# Task 2 — Agent B: sec-hardening (CSP/HSTS) + shadcn hygiene + upgrade prep (D43)

Owner: Agent B. Server: dev server stayed UP the whole run (lead owns restarts); the only
restart was the framework's own auto-restart on the `next.config.ts` change (expected).

## Shipped

### 1. Security headers — `next.config.ts` (headers() on `/:path*`)

- **CSP (final, verbatim — dev value; production drops `'unsafe-eval'` via NODE_ENV gate):**
  `default-src 'self'; script-src 'self' 'unsafe-inline' 'unsafe-eval'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; font-src 'self' data:; connect-src 'self' ws: wss:; frame-ancestors 'self' https://*.space-z.ai; base-uri 'self'; form-action 'self'; object-src 'none'`
- Plus `Strict-Transport-Security: max-age=31536000; includeSubDomains`, `X-Content-Type-Options: nosniff`, `Referrer-Policy: strict-origin-when-cross-origin`, `Permissions-Policy: camera=(), microphone=(), geolocation=()`.
- **Design notes**: `'unsafe-inline'` in script-src is required (Next bootstrap, lang-boot
  snippets, JSON-LD — nonce CSP would need middleware, deliberately absent in this repo);
  fonts are self-hosted (next/font/local → font-src 'self'); images all same-origin
  (QR = data: URL + unoptimized next/image; public/ assets); `ws: wss:` kept for the
  socket.io gateway upgrade path; `frame-ancestors` includes `https://*.space-z.ai`
  because the sandbox preview panel iframes the app cross-origin (strict 'self' would
  blank the preview — mirrors `allowedDevOrigins`); `object-src 'none'` added (no
  object/embed in app).
- **Curl proof (all headers present, one line per route):**
  - `/` → 200, CSP+HSTS+nosniff+Referrer-Policy+Permissions-Policy
  - `/app` → 200, all five headers
  - `/api/health` → 200, all five headers
  - `/api/session` → 200, all five headers
- **Browser verification (agent-browser, Chromium)**: marketing `/` (JSON-LD + inline CSS),
  sign-in gate, then signed in as Ibrahem + code `nexora`, swept Command Center, Inbox,
  Channels (connector service online, WhatsApp/Telegram cards render), Nexora AI, People —
  **ZERO CSP violations / zero page errors** in `agent-browser console` across the whole
  session; SSE stream verified connected (`POST /api/events/ticket` 200 → `GET /api/events`
  EventSource 200); HMR connected. Reload + re-navigation after receiving HSTS over plain
  HTTP worked — Chromium ignores STS on insecure transports (localhost included), so the
  "harmless locally" claim was verified empirically, not just assumed.
- **Dev-server self-restart**: YES — editing next.config.ts triggered the framework's own
  auto-restart (`✓ Starting... ✓ Ready in 704ms` in dev.log). Health polled to 200 before
  any browser checks; the concurrent live-AI agent's traffic (dev.log) shows continuous
  200s across the restart window.
- Deliberately NOT exercised live: WhatsApp connect (would provision a real Baileys
  runtime during the other agent's live AI tests). QR = data: URL (img-src data:) and
  socket = same-origin + ws: — both covered by the CSP; the 36/36 API E2E re-run in
  UPGRADE-D43.md is the belt-and-braces check for that path.

### 2. shadcn hygiene — `package.json`

- Moved `shadcn@^4.23.0` `dependencies` → `devDependencies` (the ONLY package.json edit).
- Verified zero imports of `shadcn` anywhere in `src/**` (rg: no matches) — it's a CLI.
- `bun install` → lockfile delta was exactly 2 lines (the section move; no version churn).
- Health after install: `{"status":"ok","db":{"connected":true}}` — server unaffected.
- **`bun audit --prod`: 83 → 54 (4 critical, 28 high, 19 moderate, 3 low)**; full audit
  unchanged at 90 (shadcn now counted as dev tooling, as designed). Remaining 4 criticals
  are all the `next` < 16.2.5 advisories → lead upgrade.

### 3. `docs/UPGRADE-D43.md` — lead-executed upgrade runbook

Command-first, 91 lines: pre-flight (commit + db:backup), next 16.1.7 → 16.2.5 with
`eslint-config-next@16.2.5` alignment + full gate ladder (tsc/lint/unit/restart/health/
E2E 36/browser 8/agent-browser 3-view CSP smoke/dev.log scan + sign-in rate-limit note),
"what to watch" pre-verified facts (no middleware, params-Promise everywhere, unoptimized
QR, SSE, Turbopack dev eval already CSP-allowed, Tailwind 4 independent, standalone
output), rollback (`bun add next@16.1.7`), sharp 0.34.5 → 0.35.5 (dormant — unoptimized
image path; native-binary load check), post-upgrade audit + SECURITY.md §13 update +
CI-lane promotion rule (remove `continue-on-error` iff prod criticals = 0).

### 4. `docs/SECURITY.md` refresh

- §7 "Transport & headers": updated the stale "No HSTS/CSP configured in-app yet" to
  describe the shipped headers (kept minimal + factual).
- §13: appended a dated D43 progress note (headers shipped, shadcn move, 83 → 54, runbook
  reference). History paragraphs untouched.

## Gates (all run on the final tree)

- `bunx tsc --noEmit` → 0 errors
- `bun run lint` → clean
- `bun run test` → 236/236 unit green
- (E2E/browser intentionally NOT run by me — other agent was live-testing; lead re-runs
  them per UPGRADE-D43.md.)

## Surprises / notes for the lead

- `agent-browser` + reload proved HSTS-on-localhost is a non-issue in Chromium — but keep
  an eye on any client that honors STS on plain HTTP (none known here).
- The CSP tasking's starting point said `frame-ancestors 'self'` — that would have
  blanked the Z.ai preview panel (app is iframed cross-origin from *.space-z.ai, per
  `allowedDevOrigins`). I widened to include the preview origins; flagged here in case
  you want a stricter posture once the product has a real domain.
- `fast Refresh rebuilding` console entries during my sweep were the concurrent agent's
  file edits — not CSP or app errors.
- bun.lock diff is exactly 2 lines (shadcn section move) — `git diff --stat` confirms
  next.config.ts (+72), package.json (2), bun.lock (2), plus the new docs.
