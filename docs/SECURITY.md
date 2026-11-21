# NEXORA — Security

Security posture for a private two-partner deployment, proportionate to deployment size, aligned to OWASP practices. Controls reflect what is implemented in code; limitations are explicit and tracked in [ROADMAP.md](ROADMAP.md).

## 1. Authentication (implemented)

| Control | Implementation |
|---|---|
| Sign-in challenge | Shared **access code** (`NEXORA_ACCESS_CODE` env; dev default `nexora`, hinted in the gate UI only when no env code is configured), constant-time compare (`src/lib/session.ts`) |
| Session token | Cookie value `v2.<userId>.<jti>.<expiresAtMs>.<HMAC-SHA256(base64url)>` — signed, timing-safely verified, **backed by a server-side `SessionRecord`** (D20): verification requires the record to be live, so sign-out and "revoke other sessions" kill a token before its 30-day expiry. httpOnly; `SameSite=Lax` locally, `SameSite=None; Secure` + CHIPS `Partitioned` under HTTPS (cookie-blocked preview iframes). Sessions list + revoke: `GET/DELETE /api/sessions` (own sessions only) |
| Token transport fallback | The same signed token is returned by `POST /api/session` and accepted via the **`x-nexora-session` header** (embedded/cookie-blocked contexts) |
| Service authentication | Internal service token (`x-internal-token`, constant-time compare) lets the connector service sign in as the connection owner for ingestion routes |
| Socket-room tickets | **Connector socket.io joins are ticket-gated (register #8)**: `POST /api/connections/[id]/socket-ticket` (session + ownership checked) issues a ~2-min single-use HMAC ticket (`v1.<payload>.<sig>`, domain-separated key derived from the shared internal token). The connector verifies statelessly and pins the ticket to the requested room; no-ticket / expired / replayed / wrong-room / forged joins are rejected with an `unauthorized` event and never join the room. Rooms carry WhatsApp QR link credentials, so an unauthorized join = link-credential theft; verified E2E (7 rejection/acceptance cases). Clients fall back to session-authenticated polling |
| Rate limiting | **Persistent fixed-window counters** in SQLite (`RateLimitBucket`, D20 — survive restarts; fail-open on DB error, the limiter is a protection layer, not the auth boundary). Sign-in: 10 attempts / 5 min / IP → 429 (internal-token path exempt — high-entropy, constant-time). Authenticated API: 300 req / 60 s / user via `requireUser` (~10× polling headroom). Anonymous (roster, health): 120/min/IP. Webhook + connector service routes: 600/min/IP. 429s carry `Retry-After` |
| Roster privacy | Anonymous `GET /api/session` returns partners **without emails**; emails revealed only to an authenticated session |
| Production secret discipline | `NODE_ENV=production` without `NEXORA_SESSION_SECRET`, `NEXORA_ACCESS_CODE`, or `NEXT_INTERNAL_SERVICE_TOKEN` → hard error (app fails closed per-request with 500s; connector service refuses to boot at module load; never run on fallback/default credentials) |
| Server-side resolution | Every API route calls `requireUser()`; the UI alone never grants access. Sign-in audited (`session.signin`) |
| No password auth | Deliberate — trusted two-partner deployment (D12). Revisit before any wider rollout |

## 2. Authorization (implemented)

- **Visibility model**: PRIVATE = owner only; SHARED = both partners. `canSee()` enforced in **every** endpoint — list, detail, mutation, global search, matching (computes only from visible opportunities) and AI context.
- **Existence hiding**: invisible or nonexistent records → 404 (not 403).
- **Indirect-leak defenses**: contact detail filters relationship edges; relationship-path BFS traverses only edges whose BOTH endpoints are visible; introductions require both contacts visible + a real edge (422).
- **Least privilege**: owner-only edit/delete/share (contacts, companies, opportunities, deals); assignee-only task completion; evidence delete author-only; evidence PATCH subject-visibility checked (IDOR closed); match decisions require pair ownership.
- **Private notes masking** (`maskForViewer`) — defense in depth beyond row-level scoping.
- **Deal deletion guard**: 409 when the ledger holds history.

## 3. Input validation (implemented)

Hand-written typed guards in every route (`HttpError` → JSON via `handleError`); money parsing bounded (`Math.round(parseFloat(v)×100)`, rejects non-finite/negative); channel/enum/percent whitelists; webhook channel allowlist; upload caps (voice 20 MB, document 15 MB + 40k chars, image 10 MB + MIME allowlist). zod schemas are used in the AI triage layer (`src/lib/ai/triage.ts`); revisit if endpoints multiply.

## 4. Audit logging (implemented)

Append-only `AuditLog` for all consequential actions (signin/**signout/session-revoke**; contact/company/opportunity/task/deal CRUD; share/unshare; inbox capture/status/delete/extract; match decisions; ledger.append; agreement.set; evidence create/verify/delete; introductions; ai.query; connections link/disconnect; token provision/rotate). `audit()` never breaks the primary operation; **meta is redacted server-side** (private record names/titles never cross the API). Shared trail (last 50) visible to both partners.

## 5. Idempotency & financial integrity (implemented)

Inbox/webhook capture idempotent per `(ownerId, originalRef)` → `deduplicated: true` on replay; `LedgerEntry` append-only; EARNED requires an agreement (409); entitlements computed from ledger sums with integer math (`percentOf` floor).

## 6. AI controls (implemented)

Permission-aware context (only accessible records reach the provider); no-fabrication prompt discipline (facts vs assumptions; declare restricted access); no autonomous consequential actions; AI evidence always starts UNVERIFIED; queries audited; error turns excluded from model context.

## 7. Transport & headers

HTTPS terminates at the sandbox gateway (Caddy); the app serves plain HTTP locally. No HSTS/CSP configured in-app yet.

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
| CSRF | Same-origin guard on all state-changing routes (D39): `Sec-Fetch-Site: same-origin` attestation or Origin/Referer-vs-Host hostname match; `NEXORA_ALLOWED_ORIGINS` pin optional; non-browser callers pass by absence — token-based CSRF remains advisable before multi-org exposure |
| Duplicate webhook/retry double-entry | `originalRef` idempotency |
| Financial history tampering | Append-only ledger + 409 delete guard |
| Unauthorized financial action by AI | Advisory only; human approval required |
| Connector service abuse | Internal-token guarded service routes; 410 dead-runtime contract prevents zombie runtimes |
| Socket.io room eavesdrop (QR link-credential theft) | Closed (register #8): ticket-gated joins — session-authenticated issuance, HMAC-signed single-use tickets, room-pinned, replay-rejected |
| SSE stream eavesdrop / forgery | Closed (D34): stream auth = session cookie or a short-lived (5 min) HMAC stream ticket issued only behind `requireUser` (domain-separated key — a socket ticket cannot open a stream and vice versa); events carry resource names only, never user data, so a replayed ticket leaks change timing at worst |

## 10. Backup & recovery (implemented + scheduled)

`bun scripts/backup.ts` (`db:backup`): online SQLite `VACUUM INTO` snapshot (safe while live), `PRAGMA integrity_check` + live-vs-snapshot count comparison per run (drill must PASS or non-zero exit), JSON manifest, retention 14. Scheduled daily 03:00 Asia/Riyadh (platform job `nexora-daily-db-backup`). First executed run verified: integrity ok, counts matched, drill PASSED. Restore: stop server → swap `db/custom.db` from `backups/` → restart → `/api/health` must report `db.connected: true`. **Off-site storage not configured** (snapshots on the same host).

## 11. PDPL notes (Saudi Personal Data Protection Law)

- Access controls: record-level visibility + owner-only private notes; shared audit trail.
- Retention: no automated retention/deletion policy executed; product policy documented in Settings; financial records intentionally retained as immutable history.
- Deletion: contact deletion removes the contact + relationship edges; the audit log retains the deletion event (integrity requirement). PDPL-aligned deletion workflows for all personal data remain a roadmap item.
- Processing: AI extraction sends message content to the model provider backend; context assembly is permission-aware. Re-review before any multi-org rollout.

## 12. Known limitations (honest register)

1. **Rate limiting is per-deployment, not global** — fixed windows in SQLite are correct for the single-instance two-partner deployment; multi-instance hosting would need a shared store.
2. **No CSRF token** — same-origin guard (D39: Fetch Metadata + Origin/Referer-vs-Host) + SameSite mitigate; add token-based CSRF before multi-org exposure.
3. **No password authentication** — trusted two-partner deployment only.
4. SQLite file permissions rely on host filesystem; no encryption at rest.
5. No in-app HTTPS termination (gateway handles it).
6. No security monitoring/alerting; audit review is manual.
7. No dependency/vulnerability scanning pipeline.
8. The v1 → v2 session cutover (D20) invalidated all pre-existing tokens once — every client re-signed-in with the access code; dev `db:push`/DB resets likewise require a fresh sign-in.

Changes touching Sections 1, 2, 5 or 6 require human approval (AGENTS.md Section 6).
