# NEXORA — API Reference

REST route handlers under `/api/*` (Next.js App Router). All routes require the signed session cookie `nexora_uid` (or `x-nexora-session` header) unless noted. Errors are JSON `{ "error": string }`: 400 validation (malformed JSON, wrong type, unknown enum value, missing required field, unknown related id — never recorded in the Mission Control error buffer; mutating routes for contacts, companies, opportunities, tasks, deals, matches, introductions, evidence and inbox capture validate through one shared parser, `src/lib/body.ts`, D51/D59), 401 unauthenticated, 403 forbidden, 404 not found (also used for invisible records — no existence disclosure), 409 conflict, 410 gone, 413 payload too large (D75: JSON bodies above 64 KB, uploads above their own cap, any request above 32 MB; the webhook body above 256 KB), 422 semantic violation, 429 rate limited (carries a `Retry-After` header, D20), 500 internal.

Conventions:

- **Auth**: `requireUser()` resolves the partner; every route enforces permissions server-side (`canSee`: PRIVATE = owner only, SHARED = both partners). Service routes use the internal token (`x-internal-token`); the webhook uses the per-partner `nxt_…` token. Sessions are **revocable** (D20): the token's `jti` maps to a server-side `SessionRecord`; a revoked/expired record → 401 even with a valid signature.
- **CSRF (D39 + D45)**: state-changing routes carry two layers — the same-origin guard (Fetch Metadata / Origin-vs-Host, `NEXORA_ALLOWED_ORIGINS` pin) and, for requests that authenticate via the **session cookie**, a session-bound double-submit token: mutating methods must echo the `x-csrf-token` header delivered by `GET /api/session` (missing/mismatched → 403 `"Invalid CSRF token"`, checked before the rate limiter). Header-bearer (`x-nexora-session`), webhook-Bearer and internal-token callers are structurally exempt; GETs and the sign-in POST are exempt.
- **Rate limits (D20)**: persistent fixed-window counters (SQLite, survive restarts). Sign-in 10/5 min/IP (internal-token path exempt); authenticated routes 300 req/60 s/user via `requireUser`; anonymous roster + health 120/min/IP; webhook + connector service routes 600/min/IP. Limiter fails open on DB error (protection layer, not the auth boundary).
- **Money**: request bodies take major-unit decimals; the API converts with `Math.round(v × 100)` and stores integer minor units (`*Cents`). Responses return `*Cents`.
- **Audit**: every mutating route writes an append-only `AuditLog` entry (meta redacted server-side).

## Session

| Method & Path | Auth | Behavior |
|---|---|---|
| GET `/api/session` | none | Users are serialized through an allowlist (`id, email, name, nameAr, title, titleAr, hue`) — no other column, including `webhookToken`, ever leaves this route (D48). Anonymous roster **without emails** + `accessCodeConfigured`; authenticated → full roster + `user` + **`csrfToken`** (D45 — the double-submit token to echo via `x-csrf-token` on cookie-authenticated mutations). Revoked sessions get the anonymous roster (D20 — resolution is revocation-aware). Triggers dev self-heal (`ensureSeeded`) |
| POST `/api/session` | access code \| internal token \| existing session | Body `{ userId, code }`. Rate limit 10 attempts / 5 min / IP → **429 + Retry-After** (internal-token sign-ins are exempt). Wrong code → 401; unknown user → 404. Sets httpOnly HMAC-signed cookie `v2.<id>.<jti>.<exp>.<sig>` **backed by a `SessionRecord`** and returns `{ user, token, csrfToken }` (token reusable via header). CSRF-exempt by design (no session yet — the D39 origin check still applies). Audits `session.signin` |
| DELETE `/api/session` | session | `{ ok: true }`; **revokes the session record** (D20 — the token is dead server-side immediately) + clears the cookie. Cookie-authenticated calls must carry `x-csrf-token` (D45; a dead/expired cookie skips the guard — sign-out stays a clean no-op). Audits `session.signout` |
| GET `/api/sessions` | session | Own active sessions (current flagged): `{ sessions: [{ id, ip, createdAt, lastSeenAt, expiresAt, current }] }` |
| DELETE `/api/sessions?id=<jti>` | session | Revoke one of my other sessions (current → 400, use sign-out). Audits `session.revoke` |
| DELETE `/api/sessions?others=true` | session | Revoke all my sessions except the current one → `{ revoked: n }`. Audits `session.revoke` |

## Health

| Method & Path | Auth | Behavior |
|---|---|---|
| GET `/api/health` | none (by design) | `{ status, db: { connected, latencyMs }, uptimeSeconds, version }`; **503** when the DB is unreachable |

## Events (refresh stream)

| Method & Path | Auth | Behavior |
|---|---|---|
| GET `/api/events` | session cookie \| `?ticket=` stream ticket | **SSE refresh stream** (D34): `hello` on connect (client catch-up refetch), `changed` `{resources:[...]}` when a mutation publishes a resource change, `: hb` heartbeat every 20s. Events carry resource names only — never user data. Abort-safe cleanup; `X-Accel-Buffering: no` for proxies |
| POST `/api/events/ticket` | session (cookie or `x-nexora-session`) | `{ ticket }` — short-lived (5 min) HMAC-signed stream ticket bound to the user (domain-separated key; EventSource cannot send headers, this is the cookie-blocked-context path). Rate-limit metered via `requireUser` |

## Contacts

| Method & Path | Behavior |
|---|---|
| GET `/api/contacts?q=&tag=` | owner's + SHARED, `notes` masked for non-owners; q matches name/title/email/phone/city/company `company` is `null` when the linked company is not visible to the caller, and `q` then does not match its name (D50). |
| POST `/api/contacts` | `{ name (required), title?, email?, phone?, city?, companyId?, tags?, notes?, language?, visibility? }` → 201; audits `contact.create` A `companyId` the caller cannot see (or that does not exist) → **400** `Invalid related record` (D50). |
| GET `/api/contacts/[id]` | `canSee` else 404; returns contact + relationship edges (hidden endpoints filtered) + linked visible opportunities `company` (on the contact and on each relationship endpoint) is `null` when not visible to the caller (D50). |
| PATCH `/api/contacts/[id]` | visible; **owner-only** (403); audits `contact.update` A new `companyId` the caller cannot see → **400**; re-sending the current value is always accepted (D50). |
| GET `/api/contacts?q=&tag=` | owner's + SHARED, `notes` masked for non-owners; q matches name/title/email/phone/city/company |
| POST `/api/contacts` | `{ name (required), title?, email?, phone?, city?, companyId?, tags? (string[]), notes?, language? (EN\|AR), visibility? (PRIVATE\|SHARED) }` → 201; anything else 400; audits `contact.create` |
| GET `/api/contacts/[id]` | `canSee` else 404; returns contact + relationship edges (hidden endpoints filtered) + linked visible opportunities |
| PATCH `/api/contacts/[id]` | visible; **owner-only** (403); same fields and validation as POST (an empty `name` is 400); audits `contact.update` |
| DELETE `/api/contacts/[id]` | owner-only; cascades relationship edges + introductions referencing the contact; audits `contact.delete` |
| GET `/api/contacts/dupes` | owner's own contacts only; deterministic pairs `{ pairs: [{ key, aId, bId, reasons[] }] }` (nameIdentical / nameSimilar / samePhone / sameEmail, + sameCompany); dismissed pairs never return. Surfaced as the People "Possible duplicates" card |
| POST `/api/contacts/dupes` | `{ aId, bId }` — dismiss a pair (both must be yours, else 404) |
| POST `/api/contacts/merge` | `{ primaryId, secondaryId }` — owner-only (403; 404 when either contact is not visible to the caller), transactional: linked records move to the primary, fields gap-filled, tags/aliases unioned, notes folded, secondary deleted |

## Companies

| Method & Path | Behavior |
|---|---|
| GET `/api/companies` | owner's + SHARED; embedded contacts filtered per `canSee` |
| POST `/api/companies` | `{ name (required), industry?, location?, website?, visibility? (default SHARED) }` → 201; invalid input 400; audits `company.create` |

## Opportunities

| Method & Path | Behavior |
|---|---|
| GET `/api/opportunities?q=&status=&category=` | owner's + SHARED, incl. contact/owner/collaborators The linked `contact` (and its `company`) is `null` when the caller cannot see it — re-checked on every read; `contactId` is unchanged (D50). |
| POST `/api/opportunities` | `{ title (required), category?, description?, requirements?, offer?, budget?, currency?, location?, timeline?, priority?, source?, contactId?, visibility? }`; status starts OPEN → 201; **recomputes matches**; audits `opportunity.create` A `contactId` the caller cannot see (or that does not exist) → **400** `Invalid related record` (D50). |
| GET `/api/opportunities/[id]` | `canSee` else 404; returns opportunity + evidence (subject OPPORTUNITY) + related tasks `contact` is `null` when the caller cannot see the linked contact (D50). |
| PATCH `/api/opportunities/[id]` | owner-only; any editable field incl. status (OPEN/MATCHED/NEGOTIATION/WON/LOST/ARCHIVED); **recomputes matches**; audits `opportunity.update` A new `contactId` the caller cannot see → **400**; re-sending the current value is always accepted (D50). |
| DELETE `/api/opportunities/[id]` | owner-only; cascades OPPORTUNITY evidence, clears task relations, reverts the counterpart MATCHED→OPEN when its only accepted match disappears, removes collaborators + Match rows; audits `opportunity.delete` |
| POST `/api/opportunities/[id]/share` | owner-only; `{ visibility: SHARED\|PRIVATE, role? }`; upserts/removes collaborator rows; audits `opportunity.share`/`unshare` |
| GET `/api/opportunities/export?q=&status=&category=&lang=` | the visible list as CSV (B2) — SAME scoping + filters as the list route (one shared helper, `src/lib/list-queries.ts`); `lang=ar` localizes headers, status/visibility labels and biText name picks; UTF-8 with BOM (Excel-safe Arabic), RFC-4180 escaping, text cells starting with `= + - @` (or tab / CR) prefixed with `'` so a spreadsheet never runs them as formulas (D59), `attachment; filename="nexora-opportunities-YYYY-MM-DD.csv"`; columns: title EN/AR, status, value + currency, contact, company, owner, created/updated (ISO), visibility, source Contact and company columns are blank when the linked record is not visible to the caller (D50). |
| GET `/api/opportunities?q=&status=&category=` | owner's + SHARED, incl. contact/owner/collaborators |
| POST `/api/opportunities` | `{ title (required), category?, description?, requirements?, offer?, budget?, currency?, location?, timeline?, priority?, source?, contactId?, visibility? }`; `category` BUYER\|SELLER\|INVESTOR\|PARTNERSHIP\|INTERMEDIARY\|OTHER, `priority` LOW\|MEDIUM\|HIGH\|URGENT, `currency` a 3-letter code, `budget` a number or numeric string in major units up to 21,474,836.47 (above → 400, D51); invalid input 400; status starts OPEN → 201; **recomputes matches** for both partners; audits `opportunity.create` |
| GET `/api/opportunities/[id]` | `canSee` else 404; returns opportunity + evidence (subject OPPORTUNITY) + related tasks |
| PATCH `/api/opportunities/[id]` | owner-only; any editable field incl. status (OPEN/MATCHED/NEGOTIATION/WON/LOST/ARCHIVED); same validation as POST — an unknown or null enum value, an empty title or an over-limit budget is 400 and nothing is stored; **recomputes matches** for both partners; audits `opportunity.update` |
| DELETE `/api/opportunities/[id]` | owner-only; cascades OPPORTUNITY evidence, clears task relations, reverts the counterpart MATCHED→OPEN when its only accepted match disappears, removes collaborators + Match rows; audits `opportunity.delete` |
| POST `/api/opportunities/[id]/share` | owner-only; `{ visibility: SHARED\|PRIVATE, role? }`; upserts/removes collaborator rows; **recomputes matches** for both partners; audits `opportunity.share`/`unshare` |
| GET `/api/opportunities/export?q=&status=&category=&lang=` | the visible list as CSV (B2) — SAME scoping + filters as the list route (one shared helper, `src/lib/list-queries.ts`); `lang=ar` localizes headers, status/visibility labels and biText name picks; UTF-8 with BOM (Excel-safe Arabic), RFC-4180 escaping, text cells starting with `= + - @` (or tab / CR) prefixed with `'` so a spreadsheet never runs them as formulas (D59), `attachment; filename="nexora-opportunities-YYYY-MM-DD.csv"`; columns: title EN/AR, status, value + currency, contact, company, owner, created/updated (ISO), visibility, source |

## Inbox (Capture)

| Method & Path | Behavior |
|---|---|
| GET `/api/inbox?status=&limit=&cursor=` | **owner-scoped only**; status NEW (covers NEW+PROCESSING) \| PROCESSED \| ARCHIVED \| ALL — a server-side query, so the page window always matches the filter. **Cursor pagination (D37)**: `limit` default 50 (clamp 10–100), `cursor` from the previous response; keyset on `receivedAt desc, id desc`. Response `{ items, pending, counts, nextCursor }` — `counts` (ALL/NEW/PROCESSED/ARCHIVED) is the WHOLE inbox via groupBy, exact regardless of the loaded window; `nextCursor: null` = end. A stale/forged cursor degrades to the first page, never a 500 `contact` is `null` when the linked contact is no longer visible to the caller (D50). |
| POST `/api/inbox` | `{ content (required), channel? (MANUAL\|WHATSAPP\|TELEGRAM\|VOICE\|EMAIL\|DOCUMENT; absent or null → MANUAL), senderName?, senderInfo?, senderRef? (stable WA JID / TG user id), subject?, originalRef?, contactId?, receivedAt? (ISO string or epoch ms) }`; validated (D59): non-text `content` → 400 `Content is required`, an unknown `channel` → 400 `Invalid channel` (no longer stored as MANUAL), an unparseable `receivedAt` → 400 `Invalid date`, any other wrong type → 400; **idempotent** per `(ownerId, originalRef)` → `deduplicated: true`; audits `inbox.capture`. WHATSAPP/TELEGRAM captures auto-reconcile the sender into People (D19: match by externalRef → phone → create PRIVATE when allowed) and link `contactId` A `contactId` the caller cannot see (or that does not exist) → **400** `Invalid related record` (D50). |
| PATCH `/api/inbox/[id]` | owner-only; `{ status }`; audits `inbox.status` |
| DELETE `/api/inbox/[id]` | owner-only; audits `inbox.delete` |
| GET `/api/inbox/[id]/file` | owner-only; downloads the stored original of a document or voice capture (D42). Missing, not-mine, no stored file or unreadable file → the same plain 404. Sent as an attachment with `X-Content-Type-Options: nosniff` and `Cache-Control: private, no-store`; not audited |
| POST `/api/inbox/[id]/extract` | owner-only; AI strict-JSON extraction → Evidence (AI_EXTRACTED, **UNVERIFIED**, confidence informational); item → PROCESSED (retry-safe). Response `{ evidence, parsed }`; audits `inbox.extract` |
| POST `/api/inbox/voice` | `{ audioBase64 (required, ≤ 20 MB → 413), senderName?, originalRef?, receivedAt? }` → ASR transcript becomes the preserved capture → auto-pipeline; idempotent Optional `contactId` must be visible to the caller, else 400 (D50). |
| POST `/api/inbox/document` | multipart `file` ≤ 15 MB; PDF (pdf-parse), DOCX (mammoth), txt/md/csv/json/rtf/log/vcf/yml/yaml/xml/html; 40k-char cap; scanned-image PDFs → 422; idempotent per `doc:<name>:<size>` Optional `contactId` form field must be visible to the caller, else 400 (D50). |
| POST `/api/inbox/image` | `{ imageBase64, mimeType?, caption?, senderName?, originalRef? }` ≤ 10 MB, MIME allowlist (jpeg/png/webp/gif); AI vision description becomes the content (original bytes never stored; honest placeholder on vision failure); idempotent Optional `contactId` must be visible to the caller, else 400 (D50). |
| POST `/api/inbox/[id]/opportunity` | owner-only (another partner's capture → 404); one-tap create from the capture's AI draft (#35, D53). Body `{ title?, category?, budget? (major units), currency?, contactId? (null = none), description?, requirements?, offer?, location?, timeline? }` — the partner's confirmed values win, the latest AI draft fills the rest (seed `budgetSar` and extractor `budget`+`currency` both read; contact defaults to the capture's linked contact when visible). Delegates to POST `/api/opportunities` (same validation, `budgetCents = Math.round(budget × 100)`, PRIVATE, audit + match recompute), `source` = channel key; capture → PROCESSED; audits `inbox.createOpportunity`. The extraction Evidence is untouched (stays AI_EXTRACTED + UNVERIFIED, R4). 201 `{ opportunity }`; 400 no title; 409 archived capture |
| POST `/api/inbox/process` | sweep: AI-process up to 10 NEW items sequentially (staggered — no provider burst); reports what was queued |

## Tasks

| Method & Path | Behavior |
|---|---|
| GET `/api/tasks?status=` | assignee-or-creator; OPEN \| DONE \| ALL |
| POST `/api/tasks` | `{ title (required), notes?, dueAt? (parseable date), priority? (LOW\|MEDIUM\|HIGH\|URGENT), assigneeId? (a partner), relatedType? (OPPORTUNITY\|CONTACT\|DEAL\|INBOX), relatedId? (visible to the caller, needs relatedType) }` → 201; anything else 400; audits `task.create` |
| PATCH `/api/tasks/[id]` | assignee-or-creator; **status change assignee-only**; `{ status? (OPEN\|DONE), title?, priority?, dueAt?, relatedType?, relatedId? }` validated as on POST (400); audits `task.update` |
| DELETE `/api/tasks/[id]` | creator or assignee; audits `task.delete` |

## Matches

| Method & Path | Behavior |
|---|---|
| GET `/api/matches` | computes pairwise over **visible OPEN** opportunities; 7 weighted criteria (category 25, budget 15, currency 10, location 15, timeline 10, both-active 15, req↔offer fit 10); threshold ≥ 40; non-complementary pairs capped below threshold; returns top 24 `{ matches: [{ a, b, score, reasons[], missing[], action }], engine: "deterministic-rules-v2" }`; upserts up to 40 SUGGESTED rows — ACCEPTED/DISMISSED never overwritten Each opportunity's `contact` is `null` when the caller cannot see it (D50). |
| POST `/api/matches` | both opportunities visible AND the caller owns one of them (else 404, D49); `{ opportunityAId, opportunityBId, status: ACCEPTED\|DISMISSED\|SUGGESTED }`; ACCEPTED promotes only OPEN opportunities to MATCHED; audits `match.accepted`/`match.dismissed` |
| GET `/api/matches` | **read-only (D51)** — computes pairwise in memory over the caller's **visible** opportunities and writes nothing; 7 weighted criteria (category 25, budget 15, currency 10, location 15, timeline 10, both-active 15, req↔offer fit 10); threshold ≥ 40; non-complementary pairs capped below threshold; **a pair is suggested only when the req↔offer criterion matched as well (D72, `src/lib/match-rule.ts`; same rule in the stored recompute)** — category + currency + status alone no longer make a suggestion; a pair with a Haraj-sourced side (its `source` is a Haraj listing pointer) also needs the content rule and, when both carry an amount, the budget rule (D68); returns top 24 `{ matches: [{ a, b, score, reasons[], missing[], action }], engine: "deterministic-rules-v2" }`. `?opportunityId=` returns that opportunity's ACCEPTED decisions plus its current suggestions `{ a, b, score, status, reasons[], missing[], haraj, outreach, outreachAt }` (dismissed pairs left out; empty list when the opportunity is not visible); `outreach` (SENT\|INTERESTED\|NOT_INTERESTED) and `outreachAt` come from the stored match and are `null` when nothing was recorded (D72). **`haraj` (D69)**, in both forms of the response: `null` for an ordinary pair; for a pair with a Haraj-sourced side the computed, never stored `{ priceCents, savingCents, currency, sameCity, adAt }` — `priceCents` the seller's price or `null`, `savingCents` = buyer's budget − price in minor units (negative = over budget; `null` when either is unknown or the currencies differ), `sameCity` true when both locations name one city of a fixed table of major Saudi cities, `adAt` the ad's creation time (ms). Rows with `haraj` are ordered best first among themselves (within budget → over budget → price without budget → no price; same city; bigger saving; newer ad) inside the positions they already held; other rows keep the score order. Each opportunity's linked `contact` is `{ id, name, nameAr, phone }` — `null` when the caller cannot see the contact (D50), so the phone is only ever that of a contact the caller can already read through `/api/contacts`. Stored SUGGESTED rows are refreshed only by opportunity POST / PATCH / share — per partner two reads and one write transaction whatever the pipeline size, every qualifying pair stored, ACCEPTED/DISMISSED never overwritten |
| POST `/api/matches` | both opportunities visible AND the caller owns one of them (else 404, D49); `{ opportunityAId, opportunityBId, status: ACCEPTED\|DISMISSED\|SUGGESTED }`; ACCEPTED promotes only OPEN opportunities to MATCHED (WON/LOST/NEGOTIATION/ARCHIVED untouched); leaving ACCEPTED returns a MATCHED side to OPEN when it has no other accepted match (D51); a first decision stores the pair's computed score and reasons; audits `match.accepted`/`match.dismissed` |
| PATCH `/api/matches` | **outreach status (D72)** — `{ opportunityAId, opportunityBId, outreach: SENT\|INTERESTED\|NOT_INTERESTED }`; same boundary as POST: both opportunities visible AND the caller owns one of them, else **404** `Match not found`; a DISMISSED pair → 404; a pair that has no stored row and is not a current suggestion → 404; any other `outreach` value or a missing id → 400; a current suggestion without a stored row is stored as SUGGESTED with its computed score and reasons; sets `outreach` and `outreachAt` (now) and leaves `status` alone → `{ match }`; audits `match.outreach` |
| GET `/api/matches/notifications` | read-only (D58) — the caller's new-match notices (one per pair, written by the opportunity POST / PATCH / share recompute as AuditLog `match.notify`), listed while the match is SUGGESTED, BOTH opportunities are still visible to the caller and the caller owns at least one of them (only an owner can decide a match, D49/D60; the seed writes none); `{ notifications: [{ id, a, b, score, reasons[], notifiedAt }] }`, `a`/`b` = `{ id, title, titleAr, mine }`, `reasons` = top two matched criterion keys by weight |
| GET `/api/listings/status` | read-only (D71) — the Haraj collector status behind the Settings card; any signed-in partner (401 without a session); `{ enabled, lastRunAt, lastRunCreated, lastStoppedAt }`: `enabled` = `HARAJ_COLLECT_TAGS` holds at least one usable tag (a boolean — the tag list and the owner email never leave the server), `lastRunAt` = time of the newest `listing.collect` AuditLog row (ISO, `null` when no run is recorded), `lastRunCreated` = that row's `created` count (`null` when absent), `lastStoppedAt` = time of the newest of the last 50 runs whose row carries a stop reason (`null` when none; the reason itself is not returned). Writes nothing |

Matches also recompute automatically on opportunity POST/PATCH (`src/lib/match-service.ts`).

## Deals

| Method & Path | Behavior |
|---|---|
| GET `/api/deals` | owner or participant; incl. participants, agreements, opportunity, ledger |
| POST `/api/deals` | `{ title (required), opportunityId?, counterparty?, value?, currency? }`; `value` is a number or numeric string in major units up to 21,474,836.47 (above → 400, D51); invalid input 400; caller = owner + LEAD (100%); appends EXPECTED (note `Deal created`) when value > 0; audits `deal.create` |
| GET `/api/deals/[id]` | owner/participant else 404; returns deal + `commission` (earnedPool/collected/adjustments/outstanding/perUser entitlements via `percentOf`, settled) — integer math from ledger sums |
| PATCH `/api/deals/[id]` | **owner-only**; `{ title?, counterparty?, status? (ACTIVE\|WON\|SETTLED\|LOST) }` — an unknown status or empty title is 400; never mutates ledger; audits `deal.update` |
| DELETE `/api/deals/[id]` | owner-only; **409** unless the ledger is empty or holds only the EXPECTED entry deal creation wrote itself, **and** the deal has no commission agreement (R3, D51); audits `deal.delete` |
| POST `/api/deals/[id]/ledger` | owner or participant; `{ type: EXPECTED\|EARNED\|PAYMENT\|PAYOUT\|ADJUSTMENT\|NOTE, amount?, currency?, note? }` — **append-only**; `amount` up to 21,474,836.47 in either direction (above → 400); `currency`, when sent, must equal the deal's (400); EARNED requires an existing agreement (409); PAYMENT total may not exceed the EARNED total, nor may the PAYOUT total (409, D70); entries for one deal are written one at a time (D70); PAYOUT records money disbursed to partners (distinct from PAYMENT collection); audits `ledger.append` |
| PUT `/api/deals/[id]/ledger` | **owner-only**; `{ splits: [{ userId, percent, basis? }] }` — the submitted list **is** the agreement: `percent` a whole number 0–100, total ≤ 100, each `userId` an existing partner named once, `basis` collected\|earned; anything else is 400 and nothing changes. Validated first, then the deal's whole agreement set is replaced, new split partners become participants and an AGREEMENT row is appended in one transaction (D51); audits `agreement.set` |
| GET `/api/deals/export?lang=` | the visible deals as CSV (B2) — SAME owner-or-participant scoping as the list route (shared helper); `lang=ar` localizes headers, status labels and biText name picks; UTF-8 with BOM, RFC-4180, formula cells neutralised with a leading `'` (D59; plain negative numbers are left as numbers), `attachment; filename="nexora-deals-YYYY-MM-DD.csv"`; columns: title EN/AR, status, value + currency, counterparty, owner, collected/earned (ledger sums), created/closed (ISO) |

## Evidence

| Method & Path | Behavior |
|---|---|
| GET `/api/evidence?subjectType=&subjectId=` | rows filtered by the visibility of their subject (PRIVATE subjects never discoverable by the other partner); up to 200 |
| POST `/api/evidence` | author must see the subject (else 404, also for a `subjectId` that is not a string); `{ content, subjectType: CONTACT\|COMPANY\|OPPORTUNITY\|DEAL\|INBOX, subjectId, kind?, sourceRef? }` → origin USER_PROVIDED, UNVERIFIED; non-text `content`/`kind`/`sourceRef` or an unknown `subjectType` → 400 (D59); audits `evidence.create` |
| PATCH `/api/evidence/[id]` | subject-visibility checked (IDOR closed); `{ status: UNVERIFIED\|VERIFIED\|DISPUTED\|OUTDATED }` records reviewer + verifiedAt; a body that is not an object or an unknown status → 400 (D59); audits `evidence.verify` |
| DELETE `/api/evidence/[id]` | **author-only** (403); audits `evidence.delete` |

## Introductions

| Method & Path | Behavior |
|---|---|
| GET `/api/introductions` | requester-scoped; rows whose target or connecting contact is no longer visible to the requester are hidden, and a contact's `company` is `null` when not visible (D50) |
| POST `/api/introductions` | both contacts visible + real relationship edge required (422); `{ targetContactId, viaContactId, opportunityId?, message? }` → REQUESTED; ids must be strings and `message` text (else 400); an `opportunityId` the caller cannot see (or that does not exist, or is not a string) → **400** `Invalid related record`, the same answer for all three (D59); audits `introduction.request` |
| PATCH `/api/introductions` | requester-only (404 otherwise); `{ id, status: REQUESTED\|MADE\|ACCEPTED\|DECLINED }` (a non-string `id` or unknown status → 400) — changes the status only, the linked opportunity cannot be re-pointed; audits `introduction.update` |

## Relationship Paths

| Method & Path | Behavior |
|---|---|
| GET `/api/relationships/paths?targetContactId=` | BFS depth ≤ 2 over edges whose BOTH endpoints are visible; `{ paths: [{ via, via2?, hops, strength, note? }] }` sorted hops→strength, max 10; `company` on `via`/`via2` is `null` when not visible to the caller (D50) |

## Search

| Method & Path | Behavior |
|---|---|
| GET `/api/search?q=` | permission-aware per entity: contacts/opportunities (`canSee`), companies, deals (owner/participant), tasks (assignee/creator), inbox (owner); grouped results `{ contacts[≤8], companies[≤5], opportunities[≤8], deals[≤5], tasks[≤5], inbox[≤5] }`. A contact's `company` is `null` when not visible, and a company name only matches contacts when the caller can see that company (D50) |

## Dashboard

| Method & Path | Behavior |
|---|---|
| GET `/api/dashboard` | personalized: `{ brief (≤3 rule-based items, D54, viewer-visible only: { kind: 'match', id, otherId, title, titleAr, otherTitle, otherTitleAr, score, matched, total } \| { kind: 'deal', id, title, titleAr, lastActivityAt } \| { kind: 'task', id, title, titleAr, dueAt }), counts: { openOpportunities, pendingFollowUps, newInbox, activeDeals, suggestedMatches }, priorityOpportunities (top 8), tasks: { overdue, dueSoon, upcoming (deduplicated) }, recentCaptures (latest 5, any status), activeDeals, commissionSummary (currency-grouped), suggestedMatches (top 10 among SUGGESTED pairs whose both opportunities the viewer can see AND of which the viewer owns at least one — the pairs they can decide on, D60; `counts.suggestedMatches` and the brief use the same list) }` |
| GET `/api/dashboard` | personalized: `{ brief (D54/D69: at most one `match`, three `haraj`, one `deal`, one `task` item — a `haraj` item is `{ kind, id (the record to open), otherId (the ad side), title (the ad), otherTitle, fit }` with `fit` the same object as `haraj` on GET `/api/matches`, for SUGGESTED matches with a Haraj side stored in the last 24 h that the caller can see and owns a side of), counts: { openOpportunities, pendingFollowUps, newInbox, activeDeals, suggestedMatches }, priorityOpportunities (top 8), tasks: { overdue, dueSoon, upcoming (deduplicated) }, recentCaptures (latest 5, any status), activeDeals, commissionSummary (currency-grouped), suggestedMatches (take 10 — what Command Center renders) }` Linked `contact` on opportunities, captures and suggested matches is `null` when not visible to the caller (D50). |

## Audit

| Method & Path | Behavior |
|---|---|
| GET `/api/audit?limit=&cursor=` | shared trail, newest first; meta redacted; rows by the other partner carry `entityId: null` and empty `meta` (D49). **Cursor pagination (D37)**: `limit` default 50 (clamp 10–100) + `cursor` from the previous response — before, the endpoint hard-capped at 50 and older history was unreachable; now the whole trail is walkable. Response `{ entries, nextCursor, total }`; a forged cursor degrades to page 1 |

## Nexora AI

| Method & Path | Behavior |
|---|---|
| POST `/api/ai` | context built **only from accessible records**; `{ message, history?, stream? }` (server keeps last 6 turns). `stream: true` → `text/plain` token deltas (client renders incrementally); else `{ answer }`. Prompt enforces: provided data only, facts vs assumptions, declare restricted access, no autonomous approvals, answer in the user's language. Audits `ai.query` A contact's company name enters the context only when the caller can see the company (D50). |

## Connections (Channels)

| Method & Path | Auth | Behavior |
|---|---|---|
| GET `/api/connections` | session | owner's connections + sources, `serviceOnline` (honest liveness), `stats: { connections, watchedSources, ingested24h, pipeline: { pending, working } }` |
| POST `/api/connections` | session | `{ provider: WHATSAPP \| TELEGRAM_BOT, token? }` → LINKING + asks the connector service to start (QR / bot validation); an unknown `provider`, or a Telegram `token` that is missing or not text, → 400 before any row is created |
| PATCH `/api/connections/[id]` | session (owner) | `{ phone }` → WhatsApp pairing-code flow |
| DELETE `/api/connections/[id]?wipe=true` | session (owner) | disconnect; `wipe=true` also deletes on-disk WhatsApp session files |
| GET `/api/connections/[id]/check` | session (owner) | the "Check connection" action: one live call to the connector service; returns `{ runtimePresent, status, provider, phone, accountName, lastError, watchedSources, lastEventAt }`. Reconciles like the list poll: a CONNECTED row whose runtime is gone flips to ERROR with the relink marker; otherwise a differing service status is mirrored into the row |
| GET `/api/connections/[id]/qr` | session (owner) | live link state (QR data URL, expiry, pairing code); mirrors service status into the row |
| POST `/api/connections/[id]/socket-ticket` | session (owner) | issues a short-lived (~2 min), single-use HMAC **socket-room ticket** (register #8): the client presents it with its socket.io `subscribe` message; the connector verifies statelessly (shared internal token, domain-separated key) and rejects no-ticket / expired / replayed / wrong-room / forged joins with an `unauthorized` event. Falls back to the authenticated `/qr` polling path |
| GET `/api/connections/[id]/sources?sync=1` | session (owner) | watched chats/groups; `sync=1` re-discovers from the service first. **Without `sync=1` (D19)**: when the owner's `autoSyncSources` pref is on and the stored list is stale (never synced or > 10 min), a background re-discovery is triggered fire-and-forget and the response carries `syncTriggered: true` (the UI re-reads once); newly discovered chats start in the owner's `defaultWatchMode` |
| PATCH `/api/connections/[id]/sources` | session (owner) | `{ sourceId, enabled?, mode? (ALL\|MENTIONS\|SUMMARY) }`; nudges the service |
| POST `/api/connections/events` | **internal token** | service→NEXORA callbacks (`status` / `sources` / `source-message`); unknown connectionId → **410 Gone** (service drops the runtime). **D19**: `status: CONNECTED` fires a background source re-discovery; a `sources` payload upserts (existing rows keep the user's enabled/mode) and refreshes `lastSyncAt` |
| GET `/api/connections/watched?connectionId=` | **internal token** | owner identity + ingestion token + enabled sources for the service; unknown id → 410 |

## Integrations

| Method & Path | Auth | Behavior |
|---|---|---|
| POST `/api/integrations/webhook` (`Authorization: Bearer nxt_…` only; `?token=` → 401 since #11) | per-partner token | universal ingestion: `{ content (required), channel?, senderName?, senderInfo?, senderRef? (stable WA JID / TG user id — reconciles the sender into People, D19), subject?, originalRef?, receivedAt? }` → CAPTURE → EXTRACT → EVIDENCE pipeline; idempotent on `originalRef` → `{ item, deduplicated: true }` Optional `contactId` must be visible to the token's partner, else 400 (D50). |
| GET `/api/integrations/token` | session | lazily provisions + returns the personal ingestion token (`nxt_…`) |
| POST `/api/integrations/token` | session | rotates (old token stops working immediately); audits `integrations.token.rotate` |

## Preferences

Server-side automation preferences (D19) — channels are the source of truth. The `UserPrefs` row is **lazy-provisioned on first GET with schema defaults** (no setup screens); the Settings UI auto-saves every control change (optimistic update → PATCH → "Saved" indicator, rollback + destructive toast on failure).

| Method & Path | Auth | Behavior |
|---|---|---|
| GET `/api/preferences` | session | `{ prefs }` — provisions with defaults on first read: `autoSyncSources` true, `defaultWatchMode` ALL, `autoCreateContacts` true, `defaultCaptureChannel` MANUAL, `notifyOverdueTasks`/`notifyNewCaptures` true |
| PATCH `/api/preferences` | session | partial update `{ autoSyncSources?, defaultWatchMode? (ALL\|MENTIONS\|SUMMARY), autoCreateContacts?, defaultCaptureChannel? (MANUAL\|WHATSAPP\|TELEGRAM\|VOICE\|EMAIL\|DOCUMENT), notifyOverdueTasks?, notifyNewCaptures? }` — enums and booleans validated server-side (400; a body that is not an object, an array included, is 400); unknown keys are ignored; returns the updated `{ prefs }` |

## Mission Control (opt-in dev tooling)

| Method & Path | Behavior |
|---|---|
| GET `/api/mission-control/overview` | widget payload: product, dimensions, blockers, gates, next action, activity, drift |
| GET `/api/mission-control/detail` | full roadmap (areas → milestones → tasks/evidence/history), gates, blockers |
| POST `/api/mission-control/verify` | run probes `{ probeKeys? }` (validated; unknown/empty → 400); applies regressions/promotions |
| POST `/api/mission-control/reconcile` | fingerprint + audit-drift reconciliation (idempotent) |
| PATCH `/api/mission-control/blockers/[id]` | `{ status: OPEN\|IN_PROGRESS\|RESOLVED\|WAIVED, note? }`; a body that is not an object or an unknown status → 400, unknown blocker → 404; history + activity recorded |
| POST `/api/mission-control/gates/[id]/approve` | human release approval only; 409 while mandatory gates unmet or already approved |
| GET `/api/mission-control/errors` | error ring buffer: `{ summary: { kept, last24h, api24h, client24h, cap }, events[] }` (newest 50) |
| POST `/api/mission-control/errors` | browser error report `{ message, path? }` → 204; records CLIENT rows only (API rows are server-captured); caps message 600 / path 300 |
