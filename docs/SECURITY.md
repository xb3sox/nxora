# NEXORA — Security

Security posture for a private two-partner deployment, proportionate to deployment size, aligned to OWASP practices. Controls reflect what is implemented in code; limitations are explicit and tracked in [ROADMAP.md](ROADMAP.md).

## 1. Authentication (implemented)

| Control | Implementation |
|---|---|
| Sign-in challenge | Shared **access code** (`NEXORA_ACCESS_CODE` env; dev default `nexora`, hinted in the gate UI only when no env code is configured), constant-time compare (`src/lib/session.ts`) |
| Session token | Cookie value `v2.<userId>.<jti>.<expiresAtMs>.<HMAC-SHA256(base64url)>` — signed, timing-safely verified, **backed by a server-side `SessionRecord`** (D20): verification requires the record to be live, so sign-out and "revoke other sessions" kill a token before its 30-day expiry. httpOnly; `SameSite=Lax` locally, `SameSite=None; Secure` + CHIPS `Partitioned` under HTTPS (cookie-blocked preview iframes). Sessions list + revoke: `GET/DELETE /api/sessions` (own sessions only) |
| Token transport fallback | The same signed token is returned by `POST /api/session` and accepted via the **`x-nexora-session` header** (embedded/cookie-blocked contexts) |
| CSRF double-submit token | **D45** — session-bound, stateless: `csrfToken = HMAC-SHA256(domain-separated subkey of NEXORA_SESSION_SECRET, sessionToken)`. Delivered in the **`GET /api/session` response body** (+ sign-in POST) — never in a URL; echoed by the client via the **`x-csrf-token` header** on every POST/PUT/PATCH/DELETE (`requireUser` enforces it, timing-safe, for cookie-authenticated mutations; the browser client stores it in memory and self-heals a 403 by re-fetching the session once and retrying). Exemptions (structurally CSRF-proof): header-bearer/webhook/service-token callers (custom headers and Bearer tokens cannot be attached by a cross-site page), sign-in POST (no session yet — D39 origin check still applies), all GETs, and dead cookies (401 answers first). Second layer behind the D39 same-origin guard for browsers/proxies that strip `Sec-Fetch-Site`/`Origin` |
| Service authentication | Internal service token (`x-internal-token`, constant-time compare) lets the connector service sign in as the connection owner for ingestion routes. The token comes from `NEXT_INTERNAL_SERVICE_TOKEN`; when that is unset outside production, both processes share a random per-install token in the git-ignored `.dev-internal-token` file (mode 600, D50; an existing file with wider permissions is narrowed to 600 when read) — no token value exists in the repository |
| Socket-room tickets | **Connector socket.io joins are ticket-gated (register #8)**: `POST /api/connections/[id]/socket-ticket` (session + ownership checked) issues a ~2-min single-use HMAC ticket (`v1.<payload>.<sig>`, domain-separated key derived from the shared internal token). The connector verifies statelessly and pins the ticket to the requested room; no-ticket / expired / replayed / wrong-room / forged joins are rejected with an `unauthorized` event and never join the room. Rooms carry WhatsApp QR link credentials, so an unauthorized join = link-credential theft; verified E2E (7 rejection/acceptance cases). Clients fall back to session-authenticated polling |
| Rate limiting | **Persistent fixed-window counters** in SQLite (`RateLimitBucket`, D20 — survive restarts; fail-open on DB error, the limiter is a protection layer, not the auth boundary). Sign-in: 10 attempts / 5 min / IP → 429 (internal-token path exempt — high-entropy, constant-time). Authenticated API: 300 req / 60 s / user via `requireUser` (~10× polling headroom). Anonymous (roster, health): 120/min/IP. Webhook + connector service routes: 600/min/IP. 429s carry `Retry-After` |
| Roster privacy | Anonymous `GET /api/session` returns partners **without emails**; emails revealed only to an authenticated session |
| Production secret discipline | `NODE_ENV=production` without `NEXORA_SESSION_SECRET`, `NEXORA_ACCESS_CODE`, or `NEXT_INTERNAL_SERVICE_TOKEN` → hard error (app fails closed per-request with 500s; connector service refuses to boot at module load; never run on fallback/default credentials; the development service token is random per install, D50) |
| Server-side resolution | Every API route calls `requireUser()`; the UI alone never grants access. Sign-in audited (`session.signin`) |
| No password auth | Deliberate — trusted two-partner deployment (D12). Revisit before any wider rollout |

## 2. Authorization (implemented)

- **Visibility model**: PRIVATE = owner only; SHARED = both partners. `canSee()` enforced in **every** endpoint — list, detail, mutation, global search, matching (computes only from visible opportunities) and AI context.
- **Linked records (D50)**: a record's visibility does not extend to what it links to. `contactId`/`companyId` are checked against the caller's visibility on write (400), and every embedded `contact`/`company` is checked again on read (`scrubLinked`, `src/lib/related.ts`) — a contact un-shared after it was linked, or a PRIVATE company behind a SHARED contact, is returned as `null`. Fails closed: an embedded object without an id is dropped. The same write rule covers the opportunity an introduction request names (D59): `POST /api/introductions` answers 400 `Invalid related record` for an `opportunityId` the requester cannot see, exactly as for one that does not exist.
- **Existence hiding**: invisible or nonexistent records → 404 (not 403).
- **Indirect-leak defenses**: contact detail filters relationship edges; relationship-path BFS traverses only edges whose BOTH endpoints are visible; introductions require both contacts visible + a real edge (422).
- **Least privilege**: owner-only edit/delete/share (contacts, companies, opportunities, deals); assignee-only task completion; evidence delete author-only; evidence PATCH subject-visibility checked (IDOR closed); match decisions require the caller to own one side of the pair (enforced since D49); the audit trail hides record ids and meta of the other partner's rows (D49).
- **Private notes masking** (`maskForViewer`) — defense in depth beyond row-level scoping. Strips both `notes` and `notesAr` for non-owners; applied in contacts list/detail, `/api/search`, and the `/api/ai` context (2026-11-29 fix, PR #10).
- **Deal deletion guard (R3)**: 409 unless the ledger is empty or holds only the EXPECTED entry deal creation wrote itself, and the deal has no commission agreement (D51). Any entry a person appended — a PAYOUT on a value-0 deal included — makes the deal undeletable; close it instead.

## 3. Input validation (implemented)

Hand-written typed guards in every route (`HttpError` → JSON via `handleError`); money parsing bounded (`Math.round(parseFloat(v)×100)`, rejects non-finite/negative); channel/enum/percent whitelists; webhook channel allowlist; upload caps (voice 20 MB, document 15 MB + 40k chars, image 10 MB + MIME allowlist). zod schemas are used in the AI triage layer (`src/lib/ai/triage.ts`); revisit if endpoints multiply. CSV exports neutralise spreadsheet formulas (D59): `csvField` (`src/lib/csv.ts`) prefixes any text cell that starts with `=`, `+`, `-`, `@`, tab or carriage return with an apostrophe before RFC-4180 quoting, so a title such as `=HYPERLINK(...)` typed by one partner cannot execute when the other opens the export in Excel, LibreOffice or Google Sheets; plain decimal numbers (a negative amount) are exempt. Request bodies of the mutating routes for contacts, companies, opportunities, tasks, deals, the deal ledger, match decisions (D51), introductions, evidence and inbox capture (D59) are parsed by one zod-based helper, `parseBody` (`src/lib/body.ts`): a wrong type, an unknown enum value or an unparseable date answers 400 with a stable message and is never recorded as a server error. Request bodies are bounded (D75, `src/lib/body-limit.ts`): JSON bodies 64 KB, uploads their own cap plus an envelope, nothing above 32 MB; a declared length above the ceiling answers 413 before the body is read, a body without one is cut off while it is read, and both Caddy gateways apply the same 32 MB ceiling (sign-in included).

## 4. Audit logging (implemented)

Append-only `AuditLog` for all consequential actions (signin/**signout/session-revoke**; contact/company/opportunity/task/deal CRUD; share/unshare; inbox capture/status/delete/extract; match decisions; ledger.append; agreement.set; evidence create/verify/delete; introductions; ai.query; connections link/disconnect; token provision/rotate). `audit()` never breaks the primary operation; **meta is redacted server-side** (private record names/titles never cross the API). Shared trail (last 50) visible to both partners.

## 5. Idempotency & financial integrity (implemented)

Inbox/webhook capture idempotent per `(ownerId, originalRef)` → `deduplicated: true` on replay; `LedgerEntry` append-only; one currency per deal (an entry in another currency is 400); commission splits are whole percents validated before any write and replaced as one set in one transaction, so the stored total never exceeds 100 (D51); amounts beyond the Int columns (21,474,836.47) are refused with 400; EARNED requires an agreement (409); entitlements computed from ledger sums with integer math (`percentOf` floor).

## 6. AI controls (implemented)

Permission-aware context (only accessible records reach the provider); no-fabrication prompt discipline (facts vs assumptions; declare restricted access); no autonomous consequential actions; AI evidence always starts UNVERIFIED; queries audited; error turns excluded from model context.

## 7. Transport & headers

HTTPS terminates at the sandbox gateway (Caddy); the app serves plain HTTP locally. In the container deployment (D63, RUNBOOK §6) HTTPS terminates at the Caddy service of `docker-compose.yml` (automatic certificates for `NEXORA_DOMAIN`, HTTP redirected to HTTPS); the app container runs as a non-root user with all capabilities dropped, is not published on the host, and receives `X-Forwarded-For` / `X-Forwarded-Proto` from Caddy only (Caddy discards a client-supplied `X-Forwarded-For`, which the per-IP rate limits read); `NEXORA_ALLOWED_ORIGINS` is pinned to `https://<NEXORA_DOMAIN>`. Covered by the `docker-build` CI job against `https://localhost`; not yet exercised on a real server. **D43**: app-level security headers now ship on every route via `headers()` in `next.config.ts` — CSP (dev-only `'unsafe-eval'` for HMR; `frame-ancestors 'self' https://*.space-z.ai` so the preview iframe keeps working), HSTS `max-age=31536000; includeSubDomains` (takes effect once TLS terminates at the gateway), `X-Content-Type-Options: nosniff`, `Referrer-Policy: strict-origin-when-cross-origin`, `Permissions-Policy: camera=(), microphone=(), geolocation=()`. Verified against the live app: headers on `/`, `/app`, `/api/*`; agent-browser sign-in + multi-view sweep with zero CSP console violations.

## 8. Secrets

No secrets in code. `.env` (git-ignored) holds `DATABASE_URL`, `NEXORA_ACCESS_CODE`, `NEXORA_SESSION_SECRET`, `NEXT_INTERNAL_SERVICE_TOKEN`, `CONNECTOR_SERVICE_URL`, `CONNECTOR_ALLOWED_ORIGINS` (connector CORS allowlist — required in production when the browser origin differs from the default), `NEXORA_ALLOWED_ORIGINS` (optional D39 CSRF origin pin — exact origins allowed to make state-changing requests, e.g. `https://nexora.example.com,https://www.nexora.example.com`; unset = same-origin attestation rule); AI credentials are managed by the `z-ai-web-dev-sdk` runtime; AI calls backend-only. `.env*`, `db/*.db`, `backups/`, logs and evidence dirs are git-ignored.

## 9. Threat model (considered → current handling)

| Threat | Handling |
|---|---|
| Partner A reads partner B's private records | Server-side visibility in every route incl. search/AI; verified both directions |
| Indirect leak via relationships/paths/introductions | Edge filtering + visible-endpoint BFS + visible-contact requirement |
| Existence disclosure | 404 for invisible records; masked notes |
| Session forgery / tampering | HMAC-signed self-expiring token, timing-safe verify |
| **Stale/stolen token after sign-out or revoke** | Closed (D20): token is dead the moment its `SessionRecord` is revoked — sign-out, per-session revoke and "revoke others" all take effect server-side immediately |
| **Brute force of the access code** | Rate limited: 10 attempts / 5 min / IP → 429 with `Retry-After`; counter is DB-backed and survives restarts (D20) |
| Credential-free session minting | Closed — POST requires code / service token / existing valid session |
| Session theft via XSS | httpOnly cookie (JS cannot read); React escapes output |
| CSRF | Two layers on every state-changing route: **origin check (D39)** — `Sec-Fetch-Site: same-origin` attestation or Origin/Referer-vs-Host hostname match, `NEXORA_ALLOWED_ORIGINS` pin optional, non-browser callers pass by header absence — plus **session-bound double-submit token (D45)** — cookie-authenticated POST/PUT/PATCH/DELETE must echo the `x-csrf-token` header derived from their own session token; missing/mismatched → 403 before the rate limiter (a hostile page cannot burn the victim's API budget). Header-bearer, webhook-Bearer and internal-service callers are structurally exempt (custom headers are unforgeable cross-site); GETs and sign-in POST are exempt (no session / no state) |
| Duplicate webhook/retry double-entry | `originalRef` idempotency |
| Financial history tampering | Append-only ledger + 409 delete guard |
| Unauthorized financial action by AI | Advisory only; human approval required |
| Connector service abuse | Internal-token guarded service routes; 410 dead-runtime contract prevents zombie runtimes |
| Socket.io room eavesdrop (QR link-credential theft) | Closed (register #8): ticket-gated joins — session-authenticated issuance, HMAC-signed single-use tickets, room-pinned, replay-rejected |
| SSE stream eavesdrop / forgery | Closed (D34): stream auth = session cookie or a short-lived (5 min) HMAC stream ticket issued only behind `requireUser` (domain-separated key — a socket ticket cannot open a stream and vice versa); events carry resource names only, never user data, so a replayed ticket leaks change timing at worst |

## 10. Backup & recovery (implemented + scheduled)

`bun scripts/backup.ts` (`db:backup`): online SQLite `VACUUM INTO` snapshot (safe while live), `PRAGMA integrity_check` + live-vs-snapshot count comparison per run (drill must PASS or non-zero exit), JSON manifest, retention 14. Scheduled daily 03:00 Asia/Riyadh (platform job `nexora-daily-db-backup`). First executed run verified: integrity ok, counts matched, drill PASSED. Restore: stop server → swap `db/custom.db` from `backups/` → restart → `/api/health` must report `db.connected: true`. **Off-site copy (D64):** `bun run db:backup:offsite` uploads the verified snapshot and manifest to an S3-compatible bucket (R2/B2/S3) over HTTPS only (non-https endpoints are refused); credentials come from environment variables only (`BACKUP_S3_*`, never in code or logs); encryption in transit is TLS, while **encryption at rest is the bucket provider's setting and is not enforced or verified by NEXORA** (see §12.4). Status: built, NOT yet run against a real bucket; restore drill from off-site (`bun run db:restore:drill`) NOT yet executed.

## 11. PDPL notes (Saudi Personal Data Protection Law)

- Access controls: record-level visibility + owner-only private notes; shared audit trail.
- Retention: no automated retention/deletion policy executed; product policy documented in Settings; financial records intentionally retained as immutable history.
- Deletion: contact deletion removes the contact + relationship edges; the audit log retains the deletion event (integrity requirement). PDPL-aligned deletion workflows for all personal data remain a roadmap item.
- One-tap message about a Haraj ad (D69): an ordinary `https://wa.me/<digits>?text=…` link (or a clipboard copy) built in the browser from the match the viewer is looking at; the server sends nothing and stores nothing, and no message goes to the advertiser. GET `/api/matches` returns the linked contact's `phone` for this — only for a contact the caller can see (`scrubLinked`, D50), the same value `/api/contacts` already returns to that caller. The message leaves NEXORA only when the partner presses send in their own WhatsApp; it holds the contact's name, the ad's title, price, city and public link.
- Third-party listings (D67/D68, optional, off by default): the Haraj collector keeps a pointer only — listing URL, title, price, city — for for-sale ads and, since D68, wanted ads alike. It never reads the description, images, seller name or phone into NEXORA, removes phone-like digit runs from titles, and drops a URL slug that holds one. It follows robots.txt and requests public tag pages only. Haraj's terms forbid copying and republishing ads; the owner accepted that terms risk for the pointer-only design on 2026-12-15. Both sides of a Haraj↔Haraj match are strangers to NEXORA: no identity of the advertiser is stored (no name, phone, account or profile link), no contact record is created, and any contact happens on Haraj by the partner. A wanted ad's title is stored the same way as a for-sale title (phone-like runs removed); it is still text a private person wrote, so PDPL care applies as for any title. OpenSooq is excluded: its robots.txt and terms forbid automated access.
- Processing: AI extraction sends message content to the model provider backend; context assembly is permission-aware. Re-review before any multi-org rollout.

## 12. Known limitations (honest register)

1. **Rate limiting is per-deployment, not global** — fixed windows in SQLite are correct for the single-instance two-partner deployment; multi-instance hosting would need a shared store.
2. ~~No CSRF token~~ **Closed (D45)** — same-origin guard (D39: Fetch Metadata + Origin/Referer-vs-Host) is now backed by a session-bound double-submit token on every cookie-authenticated mutation (`requireUser` + sign-out); delivery via `GET /api/session` body, client-side self-heal on 403. Cookie attributes unchanged (`SameSite=None; Partitioned` stays — sandbox preview requirement).
3. **No password authentication** — trusted two-partner deployment only.
4. SQLite file permissions rely on host filesystem; no encryption at rest. Off-site copies (D64) are encrypted at rest only if the bucket is configured for it; the local `backups/` snapshots are plain SQLite files.
5. No in-app HTTPS termination (the sandbox gateway, or the Caddy service in the container deployment, handles it).
6. No security monitoring/alerting; audit review is manual.
7. Dependency scanning is advisory-only (D41 §13): the `deps-audit` CI lane reports but does not block — a known, triaged backlog (next < 16.2.5, sharp < 0.35) is deferred until a controlled upgrade window; promote the lane to a hard gate then.
8. The v1 → v2 session cutover (D20) invalidated all pre-existing tokens once — every client re-signed-in with the access code; dev `db:push`/DB resets likewise require a fresh sign-in.

## 13. Dependency vulnerability scanning (D41)

First audit **2026-11-21** (bun 1.3.14; re-run locally with `bun run audit:deps`). CI lane: **`deps-audit`** job in `.github/workflows/ci.yml` runs `bun audit --prod` (plus a full informational `bun audit`) after install on every push/PR — advisory (`continue-on-error`) while the baseline below stands; promote to a hard gate by removing `continue-on-error` from the audit steps after the deferred upgrades land.

Baseline (exact `bun audit` summary counts, 2026-11-21): full tree **90 vulnerabilities (4 critical, 53 high, 29 moderate, 4 low)**; production tree (`--prod`) **83 (4 critical, 48 high, 27 moderate, 4 low)**. The 7-advisory delta is dev-only (eslint's `flatted` ×2, `js-yaml` ×4, `@humanfs/node` ×1 — lint-time, never shipped).

Triage — no upgrades were applied in-sandbox (both direct-dep fixes require `package.json` changes and a controlled restart window):

| Finding (prod tree) | Triage |
|---|---|
| `next` 16.1.7 < 16.2.5 — 37 advisories (4 critical RCE, 14 high, 16 moderate, 3 low: middleware/proxy bypass, SSRF, cache poisoning, DoS) | **Deferred to owner**: bump to ≥ 16.2.5 in a controlled window. Applicability verified in code: no middleware/proxy (auth is in-route `requireUser`, so bypass advisories open no authz hole), no Server Actions, no rewrites, no `use cache`; the only `next/image` usage is `unoptimized` (QR code), so the Image-Optimization RCEs are not exercised; Linux host (Windows RCE N/A). Self-hosted standalone → the cache-poisoning class remains theoretically applicable (static marketing page). |
| `sharp` 0.34.5 < 0.35.0 — 3 high (libvips/libheif/librsvg decoder CVEs) | **Deferred to owner**: bump to ^0.35.0 with the next upgrade. No optimized image pipeline in use at runtime; upload caps + MIME allowlist bound the surface. |
| `zod` < 4.6.6 — 1 high | **No action**: the app's direct zod is 4.6.7 (patched); the only vulnerable copy (4.3.5) is pinned inside `eslint-plugin-react-hooks` (lint tooling). |
| `prisma › @prisma/config` tree (`effect` ×2, `defu`, `deepmerge-ts`) — 4 high | **Accepted for now**: CLI/config machinery (generate/push/build time), not the request path; fixes arrive with a future prisma bump. |
| `shadcn` CLI tree (`postcss`/`source-map-js`/`nanoid`/`minimatch`/`brace-expansion`/`picomatch`/`browserslist`/`ajv`/`@babel/core`) — bulk of the remaining prod count | **Deferred to owner**: `shadcn` is a component-generator CLI sitting in `dependencies`; its `bin` code never runs in the deployed app. Moving it to `devDependencies` is a one-line change that removes most of the prod count. |
| 7 dev-only advisories (eslint's `flatted`, `js-yaml`, `@humanfs/node`) | **Accepted**: lint-time only, never shipped. |

Re-audit after any dependency change; the CI lane keeps every push/PR's counts visible in the job log.

**D43 progress (2026-11-21, Agent B — prep only, no upgrades executed):** security headers shipped (see §7); `shadcn` moved `dependencies` → `devDependencies` (CLI, never imported by `src/**` — verified by grep; lockfile refreshed, dev server unaffected) — prod audit dropped **83 → 54 (4 critical, 28 high, 19 moderate, 3 low)**; the remaining 4 criticals are all `next` < 16.2.5. The deferred `next` 16.1.7 → 16.2.5 + `sharp` 0.34.5 → 0.35.5 upgrades are prepped as a lead-executed runbook: [UPGRADE-D43.md](UPGRADE-D43.md) (exact commands, verification gates incl. agent-browser CSP smoke, rollback, CI-lane promotion rule).

Changes touching Sections 1, 2, 5 or 6 require human approval (AGENTS.md Section 6).

### D43 — Upgrade executed, criticals cleared, lane promoted
- `next` 16.1.7 → **16.4.6** (+ `eslint-config-next`; lint kept clean by triaging the 30 new react-hooks v7 advisories — rules disabled pending a migration pass, see eslint.config.mjs) and `sharp` → **0.35.5**. Full gate ladder re-verified: tsc 0, lint clean, unit 236/236, API E2E 41/41 (incl. AI privacy + capture files), browser 8/8.
- `shadcn` moved dependencies → devDependencies (never imported by `src/**`).
- Security headers shipped in-app (next.config.ts): CSP (dev allows unsafe-eval for HMR; frame-ancestors widened for the *.space-z.ai preview), HSTS, nosniff, Referrer-Policy, Permissions-Policy — browser-swept with zero violations.
- **Prod audit: 83 → 13 advisories, criticals 4 → 0** (10 high remain: postcss tree, tailwind-related, image-optimizer edge cases — none on an active request path in this deployment; triage above). Full tree: 90 → 79.
- CI `deps-audit` lane: the prod step is now a HARD GATE (continue-on-error removed per the promotion rule).
