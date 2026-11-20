# NEXORA — Decision Log

Numbered, ADR-style. Statuses: ACCEPTED (in force), SUPERSEDED (replaced by a later decision), REVERTED (implemented then rolled back), PROPOSED (awaiting approval). Consequential changes to these decisions require human approval (AGENTS.md Section 6).

---

## D1 — Keep the Next.js stack; reject Frappe CRM adoption

- **Status**: ACCEPTED
- **Context**: The mandate asked to evaluate Frappe CRM, EspoCRM and Twenty against NEXORA requirements (record-level permissions, WhatsApp integration, flexibility, operations). The repository already provided a Next.js 16 + TypeScript + Prisma/SQLite + Tailwind/shadcn stack, and the sandbox runs this stack.
- **Decision**: Preserve and extend the existing Next.js application. Do not adopt Frappe/Python as a second runtime.
- **Rationale**: A two-partner deployment does not justify operating a separate Python/Frappe stack; record-level PRIVATE/SHARED permission enforcement is fully contable in the existing API layer.
- **When to revisit**: If self-built CRM features become a bottleneck, or multi-org scale demands battle-tested auth/workflow tooling.

## D2 — Single-page client-side navigation under '/'

- **Status**: SUPERSEDED by D11 (two routes since 2026-11-16: marketing at `/`, product at `/app`)
- **Decision was**: one client-rendered app at `/`, module navigation as Zustand state, no URL routes.
- **Why superseded**: the product needed a public, crawlable marketing face; the app moved to `/app` (still one client-rendered shell with Zustand view switching).

## D3 — Cookie session instead of NextAuth/password auth

- **Status**: SUPERSEDED by D12 (access-code challenge + HMAC-signed cookie since 2026-11-16)
- **Decision was**: bare httpOnly `nexora_uid` cookie with the raw user id, no credential.
- **Why superseded**: the unsigned cookie and credential-free sign-in were cosmetic security; D12 keeps the passwordless UX but adds a real challenge and a signed token.

## D4 — Integer minor units for money

- **Status**: ACCEPTED
- **Decision**: All monetary values stored as integer minor units (halalas for SAR, cents otherwise): `budgetCents`, `valueCents`, `amountCents`. Percentage entitlement via `percentOf(amountCents, percent) = floor(amountCents × percent / 100)`. API boundaries convert with `Math.round(v × 100)`.
- **Rationale**: Eliminates float drift; SAR halala precision matches regional conventions.
- **Consequences**: Display always divides by 100 (`formatMoney`/`formatMajor` in `src/lib/money.ts`); any new money field must be `Int` cents (AGENTS.md R2).

## D5 — Append-only financial ledger

- **Status**: ACCEPTED
- **Decision**: `LedgerEntry` rows are created only; no update/delete endpoints; agreement changes append AGREEMENT rows; commission state recomputed from ledger sums at read time; deal DELETE blocked with 409 while ledger history exists.
- **Rationale**: Financial integrity and auditability; corrections become offsetting entries.

## D6 — Deterministic matching before semantic/AI matching

- **Status**: ACCEPTED
- **Decision**: Rule-based engine: 7 weighted criteria (category 25, budget 15, currency 10, location 15, timeline 10, both-active 15, requirements↔offer fit 10), threshold ≥ 40, explainable reasons/missing/next action. No embeddings or LLM scoring in the match path. Engine lives in `src/lib/matching.ts`; persistence/refresh in `src/lib/match-service.ts` (recomputes on opportunity POST/PATCH).
- **Consequences**: Match quality depends on structured-field completeness; missing data is reported back to encourage enrichment. Semantic matching stays gated on demonstrated need.

## D7 — AI evidence starts UNVERIFIED

- **Status**: ACCEPTED
- **Decision**: All AI-extracted information is stored as Evidence with `origin: AI_EXTRACTED`, `status: UNVERIFIED`; verification (VERIFIED/DISPUTED/OUTDATED) is a human action recorded with reviewer and date; AI confidence is stored but informational only.
- **Consequences**: UI copy communicates "AI confidence is not verification. A human must confirm." Verification happens in the Inbox structured-draft panel.

## D8 — Zustand persist for preferences

- **Status**: ACCEPTED
- **Decision**: Zustand store with `persist` under key `nexora-prefs`, `partialize` limited to `lang`, `theme`, `view`. Session is never persisted — re-fetched from `/api/session`.

## D9 — Consolidate the product record into PROJECT.md

- **Status**: SUPERSEDED by D18 (product record merged into README.md since 2026-11-20)
- **Decision was**: Product vision, users, terminology map, module list and requirements live in `docs/PROJECT.md` (single product source of truth).
- **Why superseded**: ≈1.1 KB of PROJECT.md directly duplicated README content (positioning, taglines, partner roster, module IA, global features) and its requirements summary duplicated SECURITY/ARCHITECTURE rules; in a private two-partner repo the "public entry vs product detail" split no longer justified a separate file (see D18).

## D10 — Seed-based demo data instead of test fixtures

- **Status**: ACCEPTED
- **Decision**: `prisma/seed.ts` wipes tables and inserts a coherent two-partner Gulf business dataset (real principals, pinned ids so sessions survive reseeds); `prisma/seed-mission-control.ts` rebuilds the MC baseline. Scenario verification runs against this dataset.
- **Consequences**: Reproducible demos; not a substitute for an automated test suite (still absent — see ROADMAP).

## D11 — Two-route topology: public marketing at `/`, product at `/app`

- **Status**: ACCEPTED (supersedes D2)
- **Context**: 2026-11-16 marketing-site redesign created NEXORA's first public, crawlable face.
- **Decision**: `/` is a server component (metadata + JSON-LD: SoftwareApplication + FAQPage) wrapping a client `<MarketingSite/>` that imports zero app code; `/app` is `noindex` (route metadata + robots.txt) and mounts the client-only product shell (`ssr:false`). Marketing i18n is a client-side language store (`useSyncExternalStore` + `localStorage["nexora-lang"]`) with a pre-paint inline script that sets `<html lang/dir>` before hydration; server always renders EN. `/app` keeps its own i18n stack.
- **Rationale**: Public face needs SEO/SSR; the product needs cookie/dir/theme-safe client rendering.

## D12 — Passwordless sign-in hardened: access code + HMAC-signed session token

- **Status**: ACCEPTED (supersedes D3)
- **Decision**: `POST /api/session` requires the shared access code (`NEXORA_ACCESS_CODE` env; dev default `nexora`, surfaced as a UI hint only when no env code is configured), OR the internal service token (connector service signs in as ingestion agent), OR an existing valid session (partner switching). The cookie value is `v1.<userId>.<expiresAtMs>.<HMAC-SHA256>` verified timing-safely; in production the server refuses to run on the fallback session secret. Anonymous `GET /api/session` returns the partner roster WITHOUT emails. Sign-in is rate-limited (10 attempts / 5 min / IP → 429). The same signed token is returned in the body for cookie-blocked contexts (transport via `x-nexora-session` header); HTTPS uses `SameSite=None; Secure` + CHIPS `Partitioned`.
- **Rationale**: Keeps friction-free two-partner UX while closing credential-free session minting, email leakage and unsigned cookies.

## D13 — Color discipline: semantic tokens only, no raw hex in components

- **Status**: ACCEPTED
- **Decision**: All colors enter via CSS custom properties in `globals.css` (light + `.dark`, including auto-swapping tint-text tokens); component code uses Tailwind semantic utilities (`bg-teal/10`, `text-teal-strong`, `--match-strong/-medium/-weak` vars). The earlier 40+ hardcoded-hex drift is eliminated and stays eliminated by review.
- **Rationale**: Dark-mode parity for free, docs match code, brand consistency.

## D14 — Vercel AI SDK over Mastra for the AI layer

- **Status**: ACCEPTED
- **Context**: Founder directive "Vercel or Mastra".
- **Decision**: Adopt the Vercel AI SDK (`ai` v7 + `@ai-sdk/openai-compatible`), with `src/lib/ai/provider.ts` bridging the mandated z-ai backend into an OpenAI-compatible model handle. Mastra declined: it is an orchestration layer around one small, deterministic pipeline.
- **When to revisit**: only if durable multi-step agent workflows become a requirement.

## D15 — Self-provisioning deploys

- **Status**: ACCEPTED
- **Context**: Fresh deploy containers had no `DATABASE_URL`, no generated Prisma client and no DB file → every API route 500'd (publish failures).
- **Decision**: Three layers: (1) `package.json` build chain runs `prisma generate && bun prisma/provision.ts && next build …` with `trustedDependencies` (prisma, @prisma/client, sharp, esbuild) so bun runs lifecycle scripts; (2) `prisma/provision.ts` is an idempotent deploy-time provisioner (healthy DB untouched; missing/empty → `db push` + deterministic seeds, absolute `file:` URL); (3) `src/lib/db.ts` falls back `DATABASE_URL` → `db/custom.db` at CWD → `.next/standalone/db/`. Verified by fresh-clone simulation (provision → build → standalone boot → 200s with real data).
- **Note**: environment variables and their fallbacks are documented in `src/lib/db.ts`/`prisma/provision.ts` comments (no `.env.example` file is committed — `.env*` is git-ignored).

## D16 — Identity evolution (display serif + horizon bands + glass tiles)

- **Status**: REVERTED
- **Decision was**: Fraunces display serif (`--font-display`), `.horizon-band` hero surfaces (navy gradient + glows + grain), `.glass-tile` KPI tiles — one hero moment per screen.
- **Why reverted**: the expressive identity conflicted with the calm, tokenized product system; it was rolled back in favor of the single-tier `PageContainer` width system, quiet Command Center and semantic-token discipline (see docs/DESIGN.md). Recorded so the experiment is not re-attempted blind and the font-variable pitfall (next/font variables must sit on `<html>`, not `<body>`, or `:root` chains silently fail) is not repeated.

## D17 — Documentation consolidation: 13 → 11 files

- **Status**: ACCEPTED
- **Context**: Docs had scattered into 13 files with duplicated status content; docs/PROGRESS.md had accumulated dated session-log narratives (violating AGENTS.md's "no append-only session logs" rule) and docs/MISSION_CONTROL.md carried stale live-state snapshots that the MC panel renders live from the DB.
- **Decision**: One authority per topic. PROGRESS.md merged into ROADMAP.md (durable verified state + QA verdict + scenario summary + limitations + deferred items; narratives stay in git history). MISSION_CONTROL.md folded into ARCHITECTURE.md §12 as a compact subsystem section. All cross-references updated; both doc maps (README, AGENTS §9) list the connector README.
- **Consequences**: Status questions start at ROADMAP.md; MC mechanics live in ARCHITECTURE.md §12; live MC numbers come from the MC panel, never a doc snapshot.

## D18 — Documentation consolidation: 11 → 10 files (product record merged into README.md)

- **Status**: ACCEPTED (supersedes D9)
- **Context**: Owner directive to consolidate to the essential core documents only. ≈1.1 KB of PROJECT.md directly duplicated README content (positioning, taglines, partner roster, module IA, global features) and its requirements summary duplicated SECURITY/ARCHITECTURE rules; a private two-partner repo has no "public visitor vs product detail" audience split to justify two files. Separately: a 14-byte junk placeholder (`.zcode/skills/frontend-design/SKILL.md`, content "404: Not Found") was git-tracked; AGENTS.md §8 carried a 2.6 KB philosophy matrix whose content was fully embodied in R1–R9/§4/§6 and ROADMAP.
- **Decision**: Merge docs/PROJECT.md into README.md — README becomes entry + product definition (founder facts, JTBD quotes, terminology map and rename notes preserved verbatim; requirements compressed to link-backed bullets). Delete the junk placeholder. Compress AGENTS.md §8 to a short note (anti-bureaucracy rule preserved verbatim). Sync all doc-structure strings (doc maps, file counts, D-references) and fix stale seed strings in prisma/seed-mission-control.ts: 11→10-document knowledge base, PROJECT.md references → README.md, former demo identities ("Khalid & Sarah") → the real principals, dangling `tool-results/*.png` evidence pointers (13 POC evidence rows) → the established `POC_REF` git-history pattern. Conventional community files (LICENSE, CONTRIBUTING, CHANGELOG, CODE_OF_CONDUCT, SUPPORT, .github/) remain intentionally absent — a private two-partner deployment has no external community to serve.
- **Consequences**: README.md is the product source of truth; product context loads in one read. The MC baseline was re-seeded via `bun prisma/seed-mission-control.ts` (touches only `Mc*` tables; resets MC status history). Validation gates: repo-wide relative-link check, `bun run lint` clean, `bunx tsc --noEmit` 0 errors, both doc maps agree (README table + AGENTS §9 list the same 10 files).

## D19 — Channels as the source of truth: auto-sync, channel-derived people, auto-save preferences

- **Status**: ACCEPTED
- **Context**: Owner directive: zero unnecessary manual input — connected channels are the source of truth; automate onboarding, configuration and updates with sensible defaults; settings with toggles/dropdowns, auto-save and instant feedback. The audit found: chat discovery only happened on a manual "Sync chats" press (and never after linking); incoming WhatsApp/Telegram senders were never reconciled into People (every person typed by hand; Contact had no channel attribution); preferences were localStorage-only with no server model and no settings surface; Settings carried hard-coded "direct API" mock tiles and displayed the insecure `?token=` webhook URL the webhook route itself warns against; the Zustand store held a dead `theme` field while next-themes was the real mechanism (and the UI offered "System" while the provider had `enableSystem=false`); Quick Capture omitted TELEGRAM from its channel list.
- **Decision**: (a) **Auto-sync** — on CONNECTED the events route fires a background source re-discovery at the connector; `GET /api/connections/[id]/sources` triggers one (fire-and-forget) when the stored list is stale (>10 min) and the owner's `autoSyncSources` preference is on (default on), answering `syncTriggered` so the UI re-reads once; the manual button remains for immediate refresh. Newly discovered chats start in the owner's `defaultWatchMode`. (b) **Channel-derived people** — the connector now passes `senderRef` (stable WA JID / TG user id) on forwarded texts; `/api/inbox` and `/api/integrations/webhook` reconcile the sender via `src/lib/contact-sync.ts`: match by `externalRef` → phone (last-9-digits key) → create PRIVATE (only with a stable key, only when `autoCreateContacts` is on). Human-entered names/phones are never overwritten; channel display names win only for channel-sourced contacts; captures link to the matched contact; creations audit `contact.create { auto: true }`. (c) **Server-side UserPrefs** (lazy-provisioned with schema defaults — no setup screens) + `GET/PATCH /api/preferences`; Settings gains an auto-save Preferences section (optimistic update → PATCH → "Saved" indicator; rollback + destructive toast on failure; no save button anywhere). (d) **UX truth pass** — honest live WhatsApp/Telegram status tiles driven by `/api/connections`; Bearer-first webhook panel (the `?token=` pattern is no longer displayed or copied); theme consolidated on next-themes (`enableSystem` on, dead store field removed); TELEGRAM added to Quick Capture; the `defaultCaptureChannel` pref preselects itself; notification kinds respect preferences; a one-time self-completing setup card on Command Center (only while zero channels are linked, dismissible, never returns once a channel connects).
- **Consequences**: Linking a channel is the last manual step — watching, capture, extraction, contact-keeping and matching then run on their own. People can contain auto-created PRIVATE contacts (visible in the audit trail); owners can turn each automation off per-partner in Settings. 29 models (UserPrefs added); Contact gains `source`/`externalRef` (unique `(ownerId, externalRef)`). Older connectors still work (`senderRef` optional). Validation: lint clean; `tsc --noEmit` 0 errors (app + connector); live E2E — lazy provisioning, PATCH persistence, enum rejection (400), webhook → contact create/dedupe/phone-adoption; browser-verified EN/AR × light/dark × 390px with zero console errors.

## D20 — Auth hardening: persistent rate limiting + revocable sessions

- **Status**: ACCEPTED (retires ROADMAP register #3 and #4 — the highest-value executable P1 items after the environment/user-blocked P0s)
- **Context**: The two P1 security gaps: (1) rate limiting existed only on sign-in, per-process in-memory (reset on every restart) with no endpoint-wide coverage; (2) session tokens were stateless HMAC values valid until their 30-day expiry — sign-out merely cleared the cookie (the token stayed valid), and there was no way to invalidate a leaked/stale token. An independent plan review (agent) approved the design with two mandatory fixes that were folded in: GET /api/session inlined token verification and would have leaked partner emails to revoked-token holders; the two internal-token routes (`/api/connections/events`, `/api/connections/watched`) bypassed `requireUser` and had no limits.
- **Decision**: (a) **Persistent rate limiting** — new `RateLimitBucket` model (SQLite fixed-window counters) + `src/lib/rate-limit.ts`: one atomic `INSERT … ON CONFLICT("key") DO UPDATE … RETURNING` upsert per consume (smoke-tested on Prisma 6.19/SQLite before wiring), fail-open on DB error (protection layer, not the auth boundary), opportunistic ~1% sweep of >24 h buckets. Budgets: sign-in 10/5 min/IP (internal-token path exempt — high-entropy constant-time compared, and the v1→v2 cutover burst shares the IP bucket); authenticated API 300/60 s/user enforced inside `requireUser` (every authenticated route funnels there; ~10× polling headroom); anonymous roster + health 120/min/IP; external webhook + connector service routes 600/min/IP (automation platforms share egress IPs — bounded, not throttled). All 429s carry `Retry-After`. (b) **Revocable sessions** — token format `v2.<userId>.<jti>.<expMs>.<sig>` backed by a `SessionRecord` row; verification = signature + expiry + live record (not revoked, not expired); `lastSeenAt` throttled to 5-min writes. Sign-out (`DELETE /api/session`) revokes server-side; new `GET/DELETE /api/sessions` lists own sessions (current flagged) and revokes one (`?id=`) or all others (`?others=true`); all session routes resolve revocation-aware (the GET /api/session email-leak path is closed). Probabilistic GC of records dead >7 days on sign-in. v1 tokens are rejected — one-time re-sign-in with the access code; the client clears its stored token on any 401. (c) **Connector resilience** — voice/image forwarding re-signs-in once and retries on 401 (`originalRef` idempotency makes the retry safe); app + connector deploy together. (d) **Settings → Security card** — active-sessions list (IP, signed-in/last-active relative times, "This device" badge), per-row Revoke + confirm-guarded "Revoke others"; optimistic removal with rollback + destructive toast (same contract as D19 auto-save rows); EN/AR; new audit verbs `session.signout` / `session.revoke` labeled bilingually.
- **Consequences**: Limits survive restarts and are per-deployment (single-instance SQLite — a shared store would be needed for multi-instance). Each authenticated request costs one extra indexed read (SessionRecord) + one upsert (bucket) — negligible at two-partner scale; connector ingestion shares the owner's 300/min budget (fine at this scale, documented). Dev `db:push`/DB resets wipe SessionRecords → fresh sign-in (acceptable, documented). 31 models. Validation: lint clean; `tsc --noEmit` 0 errors (app + connector); live E2E — v2 mint, session list with current flag, revoke → 401 on protected routes + anonymous (email-less) roster on GET /api/session, sign-out kills token server-side, forged v1 rejected, sign-in burst → 429 with `Retry-After` at exactly the 11th attempt while internal-token sign-ins stay exempt, per-user API burst → 429 at exactly request #301, counter survives a dev-server restart; browser-verified EN/AR × light/dark × 390px with zero console errors.

## D21 — Mobile touch-target pass: 44px tap standard without densifying the desktop

- **Status**: ACCEPTED (part of the UX/UI excellence directive)
- **Context**: A JS layout audit across all 9 views (EN/AR, 390px) found interactive controls well below the 44px touch standard on mobile: `Segmented` filter pills at 28px, task checkboxes at 18px, row icon buttons (edit/delete/copy) at 28px, opportunities status-filter chips at 22px, deal-room provenance chips at 24px, and settings actions at 28px. Desktop (≥640px) was already fine — the fix had to stay visually compact there.
- **Decision**: Two complementary techniques, chosen per control density. (a) **Physical sizing for standalone/loose controls** — responsive heights that are generous on touch widths and revert to the previous compact size from `sm:` up: `Segmented` buttons `h-10 → sm:h-7` (px-3.5/text-[13px] → sm:px-3/sm:text-[12.5px]); header/section ghost action buttons and icon buttons `h-9/size-9 → sm:h-7/sm:size-7`; opportunities status chips `py-1.5 text-[12px] → sm:py-0.5 sm:text-[11px]`; deal-room provenance chips likewise; settings copy/revoke/sign-out raised to 36px mobile. (b) **Pseudo-element hit areas for dense rows and tiny controls** — checkbox and icon-in-row buttons keep their exact visual size but gain `after:absolute after:-inset-2.5` (44px tappable region); adjacent row icons (task edit/delete, 2px visual gap) use vertical-only extension (`after:inset-x-0 after:-inset-y-2`) so hit areas never overlap and taps can't land on the wrong button; a global `@media (pointer: coarse)` rule extends every `[role="switch"]` by 12px per side (mouse users are unaffected).
- **Consequences**: All mobile controls now meet or approach the 44px standard while desktop density and visual design are pixel-identical; no layout shifts (pseudo-elements don't affect layout; `Segmented` grows within its own container). No new strings, no API changes, no schema changes. Validation: lint clean; `tsc --noEmit` 0 errors; browser-verified all 9 views × EN/AR × 390px with zero horizontal overflow and zero console errors, desktop 1440px spot-checks unchanged, task checkbox PATCH toggle verified working end-to-end (incl. the 403 privacy boundary on the other partner's task), dark-mode spot checks pass.

## D22 — Application-wide simplification: fewer signals that mean more, zero redundant buttons, progressive disclosure, one copy voice

- **Status**: ACCEPTED (UX/UI excellence directive — "show less, guide better, accomplish more"; preserves all functionality, business logic and essential information)
- **Context**: A three-way audit (independent verbosity audit, independent redundancy audit, live-browser hierarchy review) found: the bell badge counted every recent capture regardless of status, so it never cleared (3 non-equal "attention" numbers over the same rows); Connections carried 3 manual refresh/sync buttons that contradicted the D19 "channels are the source of truth" automation story (auto-refresh + error retries already existed); the Connections KPI band had a counting tile for a max-2 domain plus a permanent "Auto-processing 0 · Up to date" tile (steady-state noise); ~25 user-visible strings were 40-70% longer than needed, coaching the same "it happens automatically" idea ~10× across screens; jargon (ingestion, pipeline, entitlement, idempotent, governance, consequential) appeared in partner-facing copy; two settings reference texts were always visible; three strings were rendered twice on the same screen; and the same action was implemented with two different recipes in three places.
- **Decision**: (a) **Attention signals that mean something** — the bell now lists only NEW/PROCESSING captures (+ overdue tasks, prefs-respecting), so the badge clears when work is handled and agrees with the Inbox "New" count (one number, one meaning; the badge is a glanceable signal capped by the 5-item recent list, the Inbox tab remains the exact count). Connections KPI band: the "Channels" count tile is removed (connection state lives on the channel cards directly below — a counting tile for a max-of-two domain is filler) and the "Auto-processing" tile renders only while `pending > 0` (2 tiles idle, 3 when work is in flight). (b) **Zero redundant manual buttons** — Connections header "Refresh" (20 s auto-poll + separate error retries), the watched-sources header "Sync chats" (server re-discovers on stale lists; the button stays ONLY in the empty state where an immediate action is genuine guidance), and the QR "Refresh code" (socket push + 3 s poll + auto-restart on error) are removed. (c) **Progressive disclosure** — the Settings webhook Bearer/JSON reference note moves behind a native `<details>` "Automation setup guide" (same pattern as the connections explainer; keyboard-operable, collapsed by default). (d) **Say it once** — the ledger immutability note renders only in the append-entry dialog where the commitment is made (dropped from the section header); the Settings retention banner is dropped (the four policy rows beneath it carry the same content); the follow-ups view subtitle and New-task dialog description no longer share one string. (e) **Copy pass, EN+AR together** — ~22 strings rewritten 40-70% shorter (view subtitles now state what the user can DO, not system philosophy; empty states are one sentence; hints lead with the action); jargon replaced (ingestion→capture, entitlement→shares, consequential→dropped, governance→security, endpoint→webhook URL); the automation pitch now lives in the setup card and connections explainer only — everywhere else shows state, not process. 6 orphaned i18n keys removed. (f) **One recipe per action** — "Re-run extraction" is always `outline` + Sparkles (was ghost + Bot in one of two spots); the clickable-StatTile affordance (cursor, hover border/bg, h/w fill) moved into `StatTile`'s own button variant in shared.tsx (the Command Center wrapper-div hack is gone; Connections tiles get the affordance for free); inbox capture/section buttons aligned to the D21 responsive recipe (`h-9 → sm:` compact).
- **Consequences**: No functionality removed — every removed button had an automatic path plus a separate error-state retry; the empty-state "Sync chats" keeps its spinner/disabled state now that it is the only instance. The bell badge can under-count when >5 captures are unprocessed (glanceable signal vs exact ledger — documented trade-off, the Inbox tab stays exact). Copy rewrites apply identically in Arabic (reviewed for meaning, not literal translation); Arabic-Indic numerals preserved. Validation: lint clean; `tsc --noEmit` 0 errors; browser-verified — badge filter (badge cleared itself after the pipeline processed 3 captures), idle vs busy Connections tile states, collapsed disclosure + toggle, ledger dedup, new dialog copy, StatTile navigation, all 9 views × EN/AR × 390/1440 with zero horizontal overflow, dark-mode spot checks, zero console errors, dev.log clean.
