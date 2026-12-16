# NEXORA — Architecture

Describes the system **as actually implemented**. Product context: [README.md](../README.md). Data: [DATABASE_SCHEMA.md](DATABASE_SCHEMA.md). Endpoints: [API.md](API.md). Performance baseline & scale ceilings: [PERFORMANCE.md](PERFORMANCE.md).

## 1. Topology

```
Browser
   │
   ▼
Sandbox gateway (Caddy, :81)                 ← single externally exposed port
   │  default:                    reverse proxy → localhost:3000
   │  ?XTransformPort=<n> query:  reverse proxy → localhost:<n>
   ▼
Next.js 16 (port 3000, dev server is the sandbox runtime)
   ├──  /        marketing page (SSR shell + JSON-LD → client <MarketingSite/>)
   ├──  /app     product (server page → app-client.tsx → client-only shell, ssr:false, noindex)
   └──  /api/*   REST route handlers (Node runtime)
        ├── /api/ai, /api/inbox/*/extract → z-ai-web-dev-sdk (backend only)
        └── everything else               → Prisma → SQLite (db/custom.db)

connector-service (mini-services/connector-service, :3031)   ← reached via ?XTransformPort=3031
   Baileys 6.7.24 (WhatsApp) + grammY (Telegram) + socket.io
   authenticates to NEXORA with the internal service token (x-internal-token)
   stateless except WhatsApp session files + short-lived digest buffers
```

- **Dev self-provisioning**: `bun run dev` runs `prisma/provision.ts` first (idempotent: healthy DB untouched, empty/missing → db push + seeds); `src/lib/bootstrap.ts ensureSeeded()` additionally self-heals an empty DB on the first `/api/session` call in dev (production excludes runtime auto-seed by design — build-time provisioning covers fresh deploys).
- Mission Control (opt-in dev tooling): see §12.
- `bun run build` must not be run in this sandbox (AGENTS.md §7); the build chain itself is verified (D15).

## 2. Application structure

| Layer | Location | Notes |
|---|---|---|
| Marketing | `src/app/page.tsx` + `src/components/marketing/*` | 8 rendered content sections + nav/footer; imports zero app code |
| Product page | `src/app/app/page.tsx` → `app-client.tsx` | dynamic import, `ssr:false` |
| App shell | `src/components/nexora/app-shell.tsx` | sign-in gate, sidebar/topbar, mobile pill nav, ⌘K palette, Quick Capture, sticky footer |
| Views (9) | `src/components/nexora/views/*.tsx` | command-center, inbox, opportunities, deal-room, action-center, network, connections, ai, settings — **no evidence.tsx**. Legacy filenames: action-center=Follow-ups, connections=Channels, network=People |
| Shared UI | `shared.tsx` (ViewHeader, Segmented, StatTile, PageContainer, badges, states), `logo.tsx`, `motion-primitives.tsx`, `src/components/ui/*` (shadcn) | |
| API routes | `src/app/api/**/route.ts` | all permission checks + validation live here |
| Lib | `session.ts`, `money.ts`, `i18n.ts` (~340 keys), `store.ts`, `db.ts`, `bootstrap.ts`, `extract.ts`, `audit.ts`, `api-client.ts` (typed fetch layer), `connector-client.ts`, `rate-limit.ts` (persistent fixed-window limiter, D20), `error-track.ts` (in-MC error ring buffer, D30), `related.ts` (server-side related-entity visibility), `prefs.ts` (UserPrefs, D19), `contact-sync.ts` (channel→People reconciliation, D19), `matching.ts` + `match-service.ts` + `matching-i18n.ts` (engine, persistence, bilingual render), `mission-control.ts` + `mc-fingerprint.ts`, `motion.ts`, `utils.ts`, `ai/provider.ts` + `ai/triage.ts` | AI SDK bridge (`ai` v7, openai-compatible) over z-ai |
| Data | `prisma/schema.prisma` (32 models), `seed.ts`, `seed-mission-control.ts`, `provision.ts` | |
| Connector | `mini-services/connector-service/` | independent Bun project (excluded from root tsconfig) |

## 3. Session & identity

- Sign-in = choose a partner + shared **access code** (`NEXORA_ACCESS_CODE` env; dev default `nexora`, hinted in the UI only when no env code is configured). No passwords by design (trusted two-partner deployment, D12).
- Session token: `v2.<userId>.<jti>.<expiresAtMs>.<HMAC-SHA256>` in an httpOnly cookie (SameSite=Lax locally; `None; Secure` + CHIPS `Partitioned` under HTTPS); verified timing-safely on every request. Production refuses to boot on the fallback session secret.
- **Revocable sessions (D20)**: each token's `jti` has a `SessionRecord` row; verification requires the record to be live (not revoked, not expired), so sign-out (`DELETE /api/session`) and session management (`GET/DELETE /api/sessions` — list own, revoke one, revoke others) kill tokens server-side before the 30-day expiry. `lastSeenAt` updates are throttled (5 min).
- The same token is returned in the POST body for cookie-blocked contexts → transported via the **`x-nexora-session` header**.
- `POST /api/session` accepts: access code, **internal service token** (connector service signs in as the connection owner for cookie-authed ingestion routes), or an existing valid session (partner switching).
- Rate limiting (D20): persistent fixed-window counters (`RateLimitBucket`, SQLite — survives restarts; `src/lib/rate-limit.ts`, atomic upsert, fail-open on DB error). Sign-in 10/5 min/IP (internal-token path exempt); authenticated API 300/60 s/user via `requireUser`; anonymous roster + health 120/min/IP; webhook + connector service routes 600/min/IP. 429 → `Retry-After`.
- Anonymous `GET /api/session` returns the partner roster **without emails** (+ `accessCodeConfigured` flag).
- `requireUser()` resolves the user on every API call; missing/unknown → 401.

## 4. Permission model (server-side)

Visibility (`PRIVATE | SHARED`) applies to Contact, Company, Opportunity:

| Resource | Rule |
|---|---|
| Contact, Company, Opportunity | `canSee` (PRIVATE = owner, SHARED = both partners); contact `notes` masked for non-owners (`maskForViewer`) |
| InboxItem | strictly owner-scoped |
| Task | assignee or creator; completion assignee-only |
| Deal (+ledger/agreements/participants) | owner or participant |
| Match | decisions on visible pairs only (ownership check on POST) |
| Introduction | requester-scoped; creation requires both contacts visible + a real relationship edge |
| AuditLog | shared trail (last 50) |
| Relationship paths | BFS only over edges whose BOTH endpoint contacts are visible |

Invisible/inexistent records → **404** (never 403) to avoid existence leaks. Owner-only edit/delete/share; evidence delete author-only; evidence PATCH requires subject visibility (IDOR closed).

## 5. Deterministic matching engine

- `src/lib/matching.ts` — 7 weighted criteria (total 100): category 25, budget 15, currency 10, location 15, timeline 10, both-active 15, requirements↔offer fit 10. Score = round(earned/possible × 100). A pair surfaces when it scores ≥ 40 **and** its requirements↔offer criterion matched (D72, `suggestPair` in `src/lib/match-rule.ts` — the one rule both GET `/api/matches` and `recomputeMatches` call; it reads the matcher's result and scores nothing itself), so category + currency + status alone (50) no longer make a suggestion. Non-complementary pairs (e.g. BUYER↔BUYER) are structurally capped below threshold.
- `src/lib/match-service.ts recomputeMatches()` runs on opportunity **POST and PATCH**: prunes stale SUGGESTED rows, upserts honest engine scores. **User decisions (ACCEPTED/DISMISSED) are never overwritten.**
- Persistence caps at 40 SUGGESTED rows (`MAX_PERSISTED`); `GET /api/matches` returns the top 24; the dashboard serves 10 and Command Center renders those.
- Every result carries per-criterion `reasons`, `missing`, and a rule-based `next action`. Semantic/AI matching deliberately deferred (D6).

## 5a. Haraj listing collector (D67/D68/D69, optional, off by default)

`scripts/collect-haraj.ts` (`bun run collect:haraj`, compose tool service `collect-haraj`, host cron) — a separate short-lived process, not part of the web server. Rules live in `src/lib/listings/` and are unit-tested (`tests/listings-*.test.ts`).

- **In the app (D71)**: Settings → Integrations shows a read-only status card (on/off, last run, new ads stored by it, last stop on an error) from GET `/api/listings/status` (`src/lib/listings/status.ts`, built from the `listing.collect` audit rows). A want is recorded with the **New request** sheet (`src/components/nexora/new-request-sheet.tsx`, on the Command Center and Opportunities headers): one form — person (existing, or new name + phone), the words an ad must contain, optional budget and city — that calls the existing POST `/api/contacts` and POST `/api/opportunities` (a SHARED `BUYER` with `requirements` = `title` = those words — SHARED since D72, so both partners see it and the collector looks for it; a new person stays PRIVATE), then opens the record. Each card of the opportunity sheet's Matches section carries every action for the pair: Open on Haraj, message the contact, Accept / Dismiss (POST `/api/matches`), then Create deal.
- **Outreach status (D72)**: a tap on the card's WhatsApp / copy button records `SENT` on the stored match (PATCH `/api/matches`, `Match.outreach` + `outreachAt`; pure helpers in `src/lib/match-outreach.ts`); the card then shows the state with its date and takes the contact's answer, Interested or Not interested, which can be changed. A Not interested card is listed last and muted; nothing is deleted. Only a partner who owns a side can record it (the route's rule); the engine never sets or clears it.
- **Deal done (D72)**: "Create deal" on an accepted match, and "Deal done" on an ACTIVE deal its owner opens in the Deal Room, open one short sheet (`src/components/nexora/deal-done-sheet.tsx`; the plan and the runner are pure, `src/lib/deal-done.ts`): sale price, fee, "fee received", and who gets the fee when the deal has no agreement. One save calls the existing routes in order — create the deal, set the split, `EARNED`, `PAYMENT` when received, status `WON` — and stops at the first refusal with a per-step report and no retry. No ledger route or rule was changed for it and it never writes a `PAYOUT`; the New-deal dialog and the Deal Room's ledger view stay as "Details".

- **Off unless configured**: no `HARAJ_COLLECT_TAGS` → exits before any request.
- **What it requests**: `https://haraj.com.sa/robots.txt` first, then `https://haraj.com.sa/tags/<tag>/` — one page per configured tag, at most 10. Nothing else: no listing pages, no `/post/`, `/m/`, search, pagination or API hosts (`isCollectableUrl`). Each path is checked against the robots.txt rules for `*` (or for the collector's own token; longest percent-decoded pattern wins, Allow wins a tie); robots.txt that is unreadable, or a 200 answer that is neither empty nor holds a `User-agent:` line (`isRobotsTxt`), ends the run.
- **How**: one request at a time, 5 s to 10 min apart (`clampDelayMs`: the configured pause or the robots.txt `Crawl-delay` of the applicable group, whichever is longer; a `Crawl-delay` above 10 min ends the run), `User-Agent: nexora-listing-collector/1.0`, no cookies, no login, redirects not followed, no retry, response bodies read up to 2 MB (`readBodyCapped`). HTTP 403/429, any 5xx, a bot-challenge page or two failed requests in a row stop the whole run. One run at a time: a lock file next to the database (`lock.ts`; refreshed before every request, stale after 30 min) makes a second run exit before any request.
- **What it keeps** (`parseListingPage`): the listing URL, the title with control and direction characters, link-like tokens (`stripLinksAndControls`) and phone-like digit runs removed, the SAR price as integer halalas (R2; a number, or text such as "25,000" / "٢٥٠٠٠" / "25000 ريال" read with integer arithmetic; null when absent, not a plain amount, beyond the Int column, or a placeholder — `isPlaceholderPrice`: a whole amount under 10 SAR, one digit repeated three times or more, or the run 123…) and the city. Description, images, seller name and phone are never read into the result. Phone-like runs (`stripPhoneRuns`): digits counted across any non-alphanumeric separators, Arabic-Indic digits included, in the forms 05x / 01x, +966 / 00966 / 966, 9200, 800, any 8–15 digits after `+`, and any unbroken 7+ digits; model years and prices stay. A URL slug holding one is dropped (`https://haraj.com.sa/<id>/`), and so is a city holding one.
- **Wanted or for sale** (`isWantedTitle`, D68): read from the title only, deterministically — a wanted marker (مطلوب / مطلوبة, ابحث عن / نبحث عن, ابغى / أبغى / ابغا / نبغى, احتاج / نحتاج / محتاج, ادور) as a whole word among the first three words, or "ابي" / "اريد" as the first word → wanted. Never wanted (D69): a buyer word (مشتري / مشترٍ / مشترين / زبون) among the first three words, or a first-word marker followed by فيها / فيه / لها / له or by a selling verb ("ابي ابيع"). With "للبيع" in the title only a first-word marker wins ("مطلوب كامري للبيع" is wanted), and not when the next word is a number ("مطلوب 80 الف … للبيع") or the marker is "محتاج" ("محتاج صيانة … للبيع"); everything else → for sale.
- **Fit filter** (`fitsWant`, `listingsFit`, `keepFitting`, R7): an ad is kept only if it fits (a) an OPEN opportunity on the other side that the collecting user can see (own or SHARED, R1) — a BUYER opportunity for a for-sale ad, a SELLER opportunity for a wanted ad — or (b) an ad on the other side in the same run (Haraj ↔ Haraj). "Fits" is the content rule below. Everything else is discarded without being stored.
- **Content rule** (`scorePair` / `scoreContentPair` in `fit.ts`, D68): (1) at least one keyword of the request is in the offer — the engine's requirements↔offer criterion, fed the keywords below; (2) when both sides carry an amount in the same currency, the seller's price is at or under the buyer's budget or — above it — the engine's budget criterion matched (the smaller amount at least 40% of the larger); an amount of 0 or less is "not given", and amounts in two currencies are not compared; (3) the score reaches the suggestion threshold; (4) one shared word is not enough — all the keywords of a partner-written request must be in the offer, or two of them (or the only one) when the request is itself a Haraj wanted ad — a pure number (a year) does not stand in for a word, and a one-word ad still needs its number (D69); (5) an offer that says spare parts ("قطع غيار", "قطعة غيار", a bare "قطع" not followed by ارض / اراضي) or scrap ("تشليح", "تشاليح", "سكراب") fits only a request that says the same kind (D69). A match pass scores every pair, so each record's text is read once per record object (`WeakMap` in `fit.ts`, read again when a field changes) and a pair under the threshold stops at the matcher's score. **Keywords** (`tokens`, `keywords`): text is Arabic-normalised (diacritics, tatweel, alef/hamza forms, ta marbuta, alef maksura, ک / ی), Arabic-Indic digits read as digits, split on everything that is not a letter or a digit, an Arabic word and a number written together split in two, the article forms ال / لل / وال / بال removed when three letters or more remain. Words are compared whole, never as substrings; two neighbouring words written as one count as the same words. Every word of two characters or more, or holding a digit, is a keyword, except a short fixed list of particles and the wanted markers ("ابي" / "اريد" only as the first word). A partner's request and offer are read in both language versions (`requirements` / `requirementsAr`, `offer` / `offerAr`); a request fits when either version fits whole. A request with no keyword fits nothing (`unmatchable`; the collector logs the count). The same rule decides every suggestion that involves an opportunity whose `source` is a Haraj pointer — in `recomputeMatches` (stored rows and `match.notify`), in GET `/api/matches` and in the score a first decision stores — so a collected ad is never suggested on category + currency + status alone. Pairs with no Haraj-sourced side are not read by this rule; since D72 they need the matcher's own requirements↔offer criterion (section 5).
- **Sold ads** (`isSoldTitle`): a title saying تم البيع / تم بيعه / تم بيعها, مباع / مباعة, انباع / انباعت or "sold" as whole words, not after لم / ما / لا, is never kept.
- **Storage** (`storeFittingListings`): a SHARED opportunity owned by `HARAJ_COLLECT_OWNER_EMAIL`, existing columns only — `title`, `budgetCents`, `currency` SAR, `location` (city), `source` (the listing URL), `createdAt` (date seen); a for-sale ad is a `SELLER` with `offer` = title, a wanted ad a `BUYER` with `requirements` = the title without its marker words. De-duplicated by the numeric listing id — in `source` of stored records and in `meta.listingId` of the `opportunity.create` audit row each collected record gets (same transaction, create-only) — so reruns never store a listing twice and a listing a partner deleted is not created again (records collected before the id was written to the audit row are not remembered once deleted); each create re-checks the id inside its transaction; at most 25 new per run, both sides together, and an ad left with nothing to fit after de-duplication or the cap is not stored. Then `recomputeMatchesForPartners()` runs as after any opportunity write, which records the `match.notify` bell rows (D58). Each run that made requests writes one `listing.collect` AuditLog row with its counts (`parsed`, `wanted`, `forSale`, `fitting`, `created`, `createdBuyers`).
- **UI**: `sourceLabel` shows "Haraj / حراج" for such a source and the opportunity detail adds an "Open on Haraj" link (`harajListingUrl` accepts only an `https://haraj.com.sa/<id>/[<slug>/]` value as an href) — by `source`, so the same for BUYER and SELLER records. An accepted match offers the "Create deal" prefill — since D72 in the Deal done sheet, with the Deal Room dialog behind "Details"; nothing Haraj-specific was added to it.
- **Best first, one reason line** (`rank.ts`, D69, pure): GET `/api/matches` adds a computed `haraj` field (`priceCents`, `savingCents` = budget − price, `currency`, `sameCity`, `adAt`) to every pair with a Haraj-sourced side and puts those rows best first among themselves — within budget, over budget, price without a budget, no price; then the same known city (`cityKeys`: a fixed table of 18 major Saudi cities, Arabic spellings and English names, whole words; a name after طريق / شارع / حي / street / road / st or before street / road / st, inside one part of the location, is a road or district and does not count); then the bigger saving / smaller excess / lower price; then the newer ad. Rows without a Haraj side stay where their score put them (`orderHarajBestFirst` only permutes the Haraj rows inside one status group). The match card and the daily brief print `harajReason`: "SAR 12,500 under budget · same city". Nothing of it is stored; the engine's score and reasons are untouched.
- **One tap to the contact** (`outreach.ts`, D69, pure): when exactly one side is a Haraj ad and the other side has a linked contact the viewer can see, the match card offers "Send to <name> on WhatsApp" — an ordinary link to `https://wa.me/<digits>?text=<message>` (`whatsappDigits` normalises Saudi and international forms — a national 05x / 5x / 01x form is assumed Saudi, a field with two numbers gives none; `harajMessage` builds greeting, one sentence, title, price when known, city when known, Haraj link, in the app's language; title and city pass `stripLinksAndControls`, so the Haraj link is the only link, and values are filled in as plain text). No usable phone → "Copy message" (clipboard). The server sends nothing and stores nothing. The match card also carries "Open on Haraj" when the counterpart is the ad.
- **Daily brief** (`daily-brief.ts`, D69): SUGGESTED matches with a Haraj side stored in the last 24 h, after the top match, best first by the order above, at most three lines; the same visibility and own-side rule as the brief's match item.
- **Strangers**: the people behind Haraj-sourced records are not NEXORA contacts. No name, phone or account is stored for either side; the partner reaches each of them through Haraj. The deal prefill's counterparty comes from the other opportunity's contact or owner, which for a Haraj record is the collecting partner — to be corrected by hand.
- **Limits**: the collector is a second process, so the bell updates on its next poll or reload, not through the SSE push. The wanted/for-sale reading is a short marker list checked on synthetic titles only (the one live page read on 2026-12-15 had 21 ads, none wanted). Normalisation and whole-word keywords cover Haraj-sourced pairs only — ordinary matching is still literal — and not city names (جده / جدة, Arabic↔English names do not overlap; the city is not part of the content rule). No synonyms and no fuzzy matching: spelling variants (هايلكس / هايلوكس), Arabic ↔ Latin names (Camry / كامري) and plural forms (شقق / شقة) do not match; a negation ("ليست كامري") still fits on its words; only "قطع غيار", "قطعة غيار", a bare "قطع", "تشليح", "تشاليح" and "سكراب" are read as parts/scrap ads; without "للبيع", "مطلوب 80 الف كامري" and "محتاج صيانة كامري" are still read as wanted; "محجوز" is not read as sold; a wanted ad's two-word rule accepts any two words that are not numbers (a brand plus a trim); an ad already stored is not re-read when it is later marked sold. A user who types a Haraj listing URL into an ordinary opportunity's `source` puts it under the content rule. Whether Haraj serves `https://haraj.com.sa/<id>/` without a slug is NOT VERIFIED (listing pages are never requested).

## 6. AI integration

- SDK `z-ai-web-dev-sdk` — **backend only** (`/api/ai`, `/api/inbox/[id]/extract`, vision in `/api/inbox/image`, ASR in `/api/inbox/voice`); bridged through the Vercel AI SDK (D14).
- `/api/ai` assembles context **only from records the requester can see**; system prompt enforces facts-vs-assumptions, no invention, no autonomous approvals, reply in the user's language. Client sends the last 4 turns (server caps at 6).
- **Streaming**: `body.stream === true` → OpenAI-format deltas parsed server-side and forwarded as `text/plain` chunks (TTFB ~0.9s); client renders incrementally with AbortController cleanup; legacy JSON mode kept for non-stream callers.
- `/api/inbox/[id]/extract` (owner-only) → strict JSON (summary, person, opportunity, tasks, confidence) → Evidence `origin: AI_EXTRACTED, status: UNVERIFIED` → item PROCESSED (retry-safe: PROCESSING → NEW on failure). The Inbox renders this as the structured-draft panel.
- Error turns: client styles them destructive with Retry and **excludes them from the model history payload**.

## 7. Connector subsystem (channels)

- **Ownership split**: NEXORA owns the database; the connector service owns the live protocol sockets. All service→NEXORA calls use the internal token; NEXORA→service calls use `CONNECTOR_SERVICE_URL` (:3031).
- Linking: WhatsApp via Baileys QR (data URL, ~55s expiry) or phone-number pairing code; Telegram via BotFather token (getMe validation). Status transitions reported to `POST /api/connections/events`.
- **Dead-runtime contract**: unknown connectionId → **410 Gone** on `/api/connections/events` and `/api/connections/watched`; the service drops the runtime (stop sockets, remove from map) instead of retrying forever.
- Watched sources: NEXORA decides what is bridged (`GET /api/connections/watched`, internal token — returns owner identity + lazily-provisioned ingestion token + enabled sources). Modes ALL / MENTIONS / SUMMARY (digest buffer flushed every 5 min or 20 messages, in-memory by design).
- **Auto-sync (D19)**: on CONNECTED the events route fires a background source re-discovery; `GET /api/connections/[id]/sources` also triggers one (fire-and-forget) when the stored list is stale (>10 min) and the owner's `autoSyncSources` preference is on, answering `syncTriggered` so the UI re-reads once. Newly discovered chats start in the owner's `defaultWatchMode`; a landed sync refreshes `lastSyncAt`.
- **Channel-derived people (D19)**: forwarded texts carry `senderRef` (stable WA JID / TG user id); `/api/inbox` and `/api/integrations/webhook` reconcile the sender into People via `src/lib/contact-sync.ts` (match by `externalRef` → phone → create PRIVATE when allowed; human-entered names/phones never overwritten) and link the capture to the matched contact.
- Ingestion routing: text/caption → `/api/integrations/webhook` (per-partner `nxt_…` token, idempotent); voice notes → `/api/inbox/voice` (ASR); images → `/api/inbox/image` (vision; original bytes never stored — description + refs are the record).
- Live UI updates via socket.io (`/?XTransformPort=3031`) with polling fallback.

## 8. Financial integrity

- Money = integer minor units; `percentOf = floor(cents × percent / 100)`; boundary conversion `Math.round(v × 100)`.
- `LedgerEntry` append-only (no update/delete endpoints); EARNED requires an existing agreement (409); deal DELETE → 409 with history; commission computed from ledger sums at read time; split dialog shows live "Unassigned: X%".

## 9. Refresh stream (live UI)

- Mutations publish named resource changes to an in-process bus (`src/lib/events-bus.ts`, globalThis-cached — single-instance by design, same scale decision as the rest of the runtime).
- `GET /api/events` (SSE) forwards them per user (`hello` catch-up + `changed` + 20s heartbeats); auth = session cookie → HMAC stream ticket (`POST /api/events/ticket`, D29-pattern, domain-separated from socket tickets).
- Client: `useRefreshStream` (one EventSource in the shell, backoff reconnect, visibility resume) + `useResourceRefresh` (filtered, 250ms-debounced refetch; legacy plain `nexora:refresh` wildcards stay compatible). 7 views + the notification bell are live; every view keeps a 120s safety poll as the degraded-mode fallback.
- Publish sites: 20 API route files (inbox/tasks/opportunities/contacts/companies/deals/ledger/matches/connections) + the extract & triage async pipelines + the error ring buffer (ops alerts).

## 10. Audit & idempotency

Append-only `AuditLog` for consequential actions (signin, CRUD, share/unshare, capture/extract, match decisions, ledger/agreement, evidence, introductions, ai.query, connections, token ops); audit meta is redacted server-side (private record names never cross the API); `audit()` never breaks the primary operation. Inbox capture is idempotent per `(ownerId, originalRef)` → `deduplicated: true` on replay.

## 11. i18n & theming

- Single EN/AR dictionary (`src/lib/i18n.ts`, ~340 keys), `makeT(lang)`; app shell sets `document.documentElement.dir/lang`; marketing uses a client language store + pre-paint `<html lang/dir>` script (SSR always EN) with `localStorage["nexora-lang"]` persistence.
- Arabic dates use Gregorian (`calendar: "gregory"`), Arabic-Indic numerals for user-facing digits (money already; general digit rendering via the shared `localDigits` helper).
- `globals.css` switches the font stack to IBM Plex Sans Arabic for `[dir="rtl"]`; logical properties (`ms-/me-/start-/end-`) throughout; `dir="auto"` on mixed-direction content.
- Theming: `next-themes` (class attribute, System supported) — theme persists under next-themes' own storage; app-local `lang`/`view` persist via Zustand `nexora-prefs`; automation preferences are server-side (`UserPrefs`, D19) — lazy-provisioned, auto-saved from Settings.

## 12. Frontend state

Zustand `useNexora` (session, lang, view, server-synced prefs, cmdkOpen, captureOpen, focus/oppDraft cross-view record focus); data fetching via typed `api-client.ts`; refreshes coordinate on the `nexora:refresh` event; polling intervals documented in ROADMAP (M5).

## 13. Mission Control (opt-in dev tooling)

Developer tooling, not product surface (D52, reversing D24's default): partners see no floating element. `NEXT_PUBLIC_MISSION_CONTROL` unset (default) → the side panel opens from one explicit entry, profile menu › Mission Control (and from the bell's ops alert, D32); `=1` → the floating launcher is mounted too; `=0` → MC off (no entry, no client error reporter, no ops alert). Never depends on conversation memory — the `Mc*` tables are the source of truth and survive restarts.

- **Four responsibilities**: (1) agents execute work in the NEXORA app; (2) independent verification via executable probes (`PROBES` in `src/lib/mission-control.ts`) re-checking the real product (DB integrity, ledger invariants, permission helpers, idempotent capture, matching, integer money, route surface, i18n/RTL, secrets hygiene, backups…); (3) persistent state in the `Mc*` models ([DATABASE_SCHEMA.md](DATABASE_SCHEMA.md)); (4) the MC UI (`/api/mission-control/*` — [API.md](API.md)).
- **Progress model** — four independent dimensions (delivery, verification, production readiness, evidence confidence with 90-day decay); never one misleading percentage. Status vocabulary never conflates `COMPLETE_VERIFIED` with `IMPLEMENTED_UNVERIFIED`; unknown never passes.
- **Self-verification ban**: the building agent cannot approve its own work — verified status comes only from recorded evidence or probe runs; a FAIL on a verified milestone reopens it (regression).
- **Reconcile after UI work**: `POST /api/mission-control/reconcile` compares a content fingerprint of 19 watched sources against the last pass — changed sources stale scoped evidence and reopen affected milestones (by design).
- **Error tracking (D30)**: a lightweight in-app counter instead of a third-party service — the `McErrorEvent` ring buffer (cap 200 / 7-day retention) is fed by `src/instrumentation.ts` `onRequestError` (unhandled server errors), `handleError(err, req)` (handled 500s across all API routes), and the bounded browser reporter (`src/components/nexora/error-reporter.tsx`, MC env-gated); surfaced as the panel's bilingual "Error log" section via `/api/mission-control/errors`. Capture is best-effort and never throws; POST accepts CLIENT rows only so the feed cannot be forged into fake server failures.
- **Live state comes from the MC panel, not this doc**: run verify/reconcile for current numbers. Baseline rebuild: `bun prisma/seed-mission-control.ts` (touches only `Mc*` tables); `scripts/mc-unblock.ts` corrects baseline data (never grants verified status).
- Single-node SQLite — do not add horizontal-scaling assumptions to MC or the app.

## 14. Performance & scale ceilings

Measured baseline (API/page latencies, matching-engine timings, scaling probe) and the
recorded trigger points for re-architecture live in **[PERFORMANCE.md](PERFORMANCE.md)**.
Re-measure with one command: `bun scripts/perf-baseline.ts`. Summary of the recorded
boundaries: matching is O(n²) per opportunity mutation (uncapped compute, capped
persistence — `src/lib/match-service.ts`); `/api/search` filters fixed take-windows in
JS; SQLite is single-writer with a rate-limit write on every authenticated request; the
SSE bus is in-process by design (D34); capture originals live on local disk outside the
backup drill. Acceptable at the two-partner scale this deployment serves.
