# NEXORA — Roadmap & Status

Phased delivery with honest statuses, the current verified state, and ONE prioritized register of everything open. Session-level detail and history live in git history; durable decisions live in [DECISIONS.md](DECISIONS.md).

## 1. Current verified state

| Area | Verified state |
|---|---|
| Static gates | `bunx tsc --noEmit` 0 errors repo-wide; `bun run lint` clean |
| Runtime | `/api/health` 200 (DB connected); dev script auto-provisions + seeds; dev-only self-heal restores an empty DB |
| Sign-in | Partner roster + access code (`nexora` in dev); wrong code → inline error; 429 after 10 attempts/5 min; header-token transport works cookie-less |
| Core loop | Verified end-to-end: Quick Capture → Inbox → auto-process → AI structured draft → Verify/Dispute → Create opportunity → engine matches (recompute on POST/PATCH) → accept/dismiss persisted → deal settlement math exact (integer halalas) |
| Nav IA | DOM-verified: 4 groups, 9 views; Evidence view removed — verification lives in the Inbox draft panel |
| Width system | DOM-measured: ONE frame product-wide via `PageContainer` — `max-w-[1280px]` for all 9 app views AND the marketing site (frame never jumps between navigations; reading length is an inner-content concern: AI chat `max-w-3xl`, task titles `max-w-2xl`); in-dialog field pairs collapse to 1 column below `sm`; zero horizontal overflow at 390px on all 9 views |
| AI | Streaming (TTFB ~0.9s) + inline markdown; error turns styled destructive and excluded from context; AR answers use Arabic-Indic numerals (live-verified) |
| Responsive / RTL / dark | 390→1920 × EN/AR × light/dark sweeps — zero horizontal overflow |
| Security hardening | Production fails closed without required env secrets ([SECURITY.md](SECURITY.md)) |
| Dependencies | next 16.1.7, zod 4.6.7; next-auth removed (2 critical advisories); D35 sweep: 51 orphan packages + 27 unused ui components dropped (import-graph-verified) |
| Backup / restore | Online `VACUUM INTO` snapshot + integrity drill; scheduled daily 03:00 Asia/Riyadh ([SECURITY.md](SECURITY.md) §10) |
| Deletion cascades | Contact delete clears introductions; opportunity delete cascades evidence, clears task relations, reverts counterpart MATCHED→OPEN ([API.md](API.md)) |
| Channel automation (D19) | Prefs lazy-provisioned + auto-saved (server-persisted, verified); auto source-sync on CONNECTED + stale (>10 min) lists with `syncTriggered` re-read; webhook `senderRef` → contact create/dedupe/phone-adoption verified live; setup card + honest tiles + Bearer panel browser-verified EN/AR × light/dark × 390px |
| Auth hardening (D20) | Persistent rate limiting (SQLite fixed-window, atomic upsert — verified to survive dev-server restart) + endpoint-wide budgets (sign-in 10/5 min/IP with internal-token exemption, 300/60 s/user via `requireUser`, 120/min/IP anonymous, 600/min/IP webhook/service; 429 + `Retry-After` — burst-verified at exactly 10 and 300); revocable sessions (`v2.<userId>.<jti>.<exp>.<sig>` + `SessionRecord`; sign-out/revoke-others kill tokens server-side — revoked-token E2E incl. the GET /api/session email-leak path; v1 cutover one-time re-sign-in) |
| Touch targets (D21) | All interactive controls meet the 44px mobile tap standard (JS-audited all 9 views × EN/AR × 390px): physical responsive sizing for loose controls (`h-10/size-9 → sm:` compact), pseudo-element hit areas for dense rows (adjacent icons use vertical-only extension so taps can't cross); desktop density pixel-identical; `pointer: coarse` switch rule |
| RTL + bilingual data + settings tabs (D23) | 13 ui primitives RTL-swept (Switch thumb mirror verified via compiled-Tailwind cascade test; dropdown/select/command/dialog/sheet/toast/tabs/menubar/context-menu/accordion/alert/badge/button/toggle/input-group/pagination — logical CSS only); 10 nullable `*Ar` mirror columns + native Arabic seed content for every record + `biText()` pick at ~115 render sites (17 serializers incl. `relatedTitleAr`; captures stay verbatim by design) — Arabic app fully Arabic; Settings = 5 anchor tabs (Account/Appearance/Automation/Integrations/Data & audit, one panel mounted); eyebrows removed from 8 headers, restating subs dropped; MatchCard: clickable titles, chips ≤3, no visible "of 100" (aria keeps it), "View all" links ×4; EN/AR × light/dark × 1440/390 browser-verified, zero console errors |
| Simplification (D22) | Bell badge = only NEW/PROCESSING captures + overdue (clears itself; agrees with Inbox count); Connections: 0 redundant manual buttons (auto-refresh + error retries only), KPI band 2 tiles idle / 3 when processing; Settings reference notes behind disclosure; ledger/retention/follow-up strings said once; ~22 strings 40-70% shorter, jargon-free, EN+AR; one recipe per action (rerun, clickable StatTile, section buttons); 6 orphaned i18n keys removed |
| Mission Control | 17 probes → 15 PASS / 2 FAIL (no test suite, no CI — honest gaps); status honestly **"Not production ready"** |
| Channels verifiable + dashboard focus (D28) | Connect flow observable end-to-end: service/runtime chips, listening states, captured counts, Check connection probe, honest sync, zombie demote + boot rehydration (self-heal verified); dashboard caps focus at 3 matches + Channels health strip; browser-verified EN/AR |
| Settings frame + MC product surface (D24) | Settings joins the standard view frame (max-w-3xl centered wrapper removed; every section in the shared bordered card; density grids Appearance 2-col lg / Automation rows 2-col lg / Integrations tiles 3-col xl; PrefRow wraps control under label below sm; sessions/audit lists = muted-inset recipe; "This device" said once); Mission Control ON by default in the shell (NEXT_PUBLIC_MISSION_CONTROL !== "0", opt-out via =0) with bilingual chrome (~70 strings + toasts/dialogs), RTL panel (dir per language, mirrored chevrons, Arabic-Indic digits, counted-noun agreement via arNoun, AR micro-headings without uppercase/tracking); manifest content stays English by design (dev content, dir=auto); live verify run: verified 48% / delivery 59% / gates 6/11 / evidence 30 PASS · 4 PARTIAL · 1 FAIL; EN/AR × light/dark × 1440/390 browser-verified, zero console errors |
| Layout hardening + ticket auth + People activity (D29) | Width audit across all 9 views fixed the last overflow (connections watched-source row wraps controls under the chat name ≤ ~430px, desktop density unchanged), in-dialog field pairs collapse to 1 column below `sm` (8 sites), GlobalSearch people rows truncate, deal-room money slot max-w+truncate, QR plate `min()` sizing; connector socket.io rooms are ticket-gated (register #8: session-issued ~2-min single-use HMAC tickets, room-pinned, replay/forgery/wrong-room rejected — E2E 7 cases + browser-verified live UI, graceful polling fallback); People cards show semantic last-activity (register #12: Captured/Opportunity/Edited + relative age, bilingual, owner-scoped captures — each partner sees their own truth on shared contacts); EN/AR × 390/1440 sweeps zero overflow, zero console errors |
| Lightweight in-MC error tracking (D30) | Register #14 decision shipped as an in-app counter instead of a third-party service: `McErrorEvent` ring buffer (cap 200 / 7-day retention, pruned in-band) fed by three server/browser paths — Next instrumentation `onRequestError` (unhandled route/server errors, node-runtime guarded), `handleError(err, req)` (handled 500s, all 71 call sites carry `req` now), and a bounded browser reporter (window error + unhandled rejection, ≤10 reports/session, dedupe, keepalive, MC env-gated); surfaced as a bilingual RTL "Error log" section in the MC panel + `GET/POST /api/mission-control/errors` (POST accepts CLIENT rows only — API rows are server-captured, feed cannot be forged); capture is fire-and-forget and never throws; probe `ops.error-tracking` PASS (browser-verified live capture end-to-end EN/AR × 390/1440) |
| Channels self-heal + dark/light contrast sweep (D31) | Root cause of "Connector service is offline": dev-server restarts killed the connector's `bun run dev` too (same process name); fixed durably — `scripts/dev-connector.ts` keep-alive is now part of `bun run dev` (idempotent health-check, detached spawn, 30s first-response wait, never blocks the web app); connector verified online end-to-end (Live chip, listening sources, check-connection probe). Contrast: new `--destructive-solid` token (in-gamut red both themes, ~4.8-5.6:1 with white) + Button `destructive-solid` variant used by all 5 confirm/delete actions (the old `bg-destructive` className lost the cascade to `bg-primary` AND used the light dark-mode destructive tone); `text-muted-foreground/60·/70·/80` retired app-wide (~30 sites) in favor of full opacity; light `--muted-foreground` darkened 0.553→0.517 (kbd/badge/chip trio 4.4→4.6:1); input placeholder aligned to full muted; custom sRGB-normalizing WCAG audit (canvas/color-mix conversion for lab/oklch computed colors) run over all 9 views + destructive dialogs × light/dark — ALL PASS |
| Alert routing → ops-monitoring verified (D32) | The last ops-monitoring task: the notification bell polls the error ring buffer (30s, MC env-gated, best-effort, never preference-gated) and surfaces ONE bilingual ops alert when server errors exist in the last 24h; clicking deep-links to the MC panel Error log via the new `mission-control:open` event — E2E browser-verified (synthetic API error → badge 1 → alert item → panel + Error log; EN + AR dictionary). Probe `ops.error-tracking` extended with the alert-routing check (PASS); live baseline patched (task + evidence + activity; status aligned) and seed mirrored; verify run **promoted ops-monitoring to COMPLETE_VERIFIED** (15 probes → 13 PASS / 2 FAIL — the 2 known env-blocked) |
| ONE frame product-wide (D33) | The two-tier width system (D26 default 1280 / D27 reading 896) read as inconsistent — the frame jumped 300px between navigations (user-flagged 3×). `PageContainer` loses the `reading` prop: all 9 views + the marketing site share the single `max-w-[1280px]` frame (marketing `max-w-6xl` → 1280 across all 12 section/nav/footer containers); readability moves inside the content where it belongs (AI chat column `max-w-3xl` unchanged; task titles capped `max-w-2xl` with the row-end cluster pinned via `ms-auto` so badges align across rows — VLM 8/10); DOM-verified uniform 1198px frame at 1440 on all 9 views EN/AR, marketing 1280 EN/AR, zero overflow at 390px × 9 views EN/AR, lint/tsc clean |
| SSE refresh orchestrator (D34) | Register #10 shipped: the polling shell (3s inbox settle-poll, 20s connections, 30s bell) is retired — mutations publish resource changes (`publishRefresh`, 20 route files + the extract/triage async pipelines + the error ring buffer) to an in-process bus (globalThis-cached, single-instance by design); `GET /api/events` streams them per user as SSE (`hello` catch-up + `changed` events + 20s heartbeats, events carry resource names only — never data); EventSource auth = session cookie → short-lived HMAC stream ticket (`POST /api/events/ticket`, domain-separated from the D29 socket tickets — works in cookie-blocked embedded contexts); client `useRefreshStream` (one stream in the shell, backoff reconnect, visibility resume) + `useResourceRefresh` (filtered 250ms-debounced refetch; legacy plain wildcard events stay compatible) wire 7 views + the bell live; every view keeps a 120s safety poll so a dead stream degrades to slow polling; QR dialog polls stay (socket fallbacks). E2E browser-verified: task created via curl outside the browser appeared in the open Follow-ups view in ~2s and vanished on delete; a capture appeared in the open Inbox and settled NEW→PROCESSING→PROCESSED live; stream stable (no retry storm). Probe `ops.refresh-stream` PASS (16 probes → 14 PASS / 2 FAIL) |
| Dead-code sweep (D35) | Register #11 decision executed: 27 unused shadcn ui components (48→21; import-graph-verified — kept = 20 used outside ui + deps) + 3 unrendered marketing sections (PrinciplesStrip, Operators, CapabilityStats) removed; 51 orphaned npm packages dropped (all 23 scoped `@radix-ui/*` — the app uses the `radix-ui` monolith; dnd-kit, react-hook-form + resolvers, recharts, embla, vaul, react-day-picker, input-otp, react-resizable-panels, react-markdown, react-syntax-highlighter, mdxeditor, tanstack query/table, date-fns, next-intl, geist/@ibm/plex — fonts are self-hosted woff2, clsx/tailwind-merge — `cn` is self-contained, uuid, @reactuses/core); `shadcn` kept (globals.css imports its tailwind preset — caught when the removal 500'd the CSS pipeline, restored); `sharp` kept (next/image QR + production optimization); tsc 0 errors + lint clean + full mobile/desktop re-verify, SSE stream re-proven live post-sweep |
| Zero-Arabic EN surfaces + width polish (D36) | User-flagged: English views must never show Arabic. All leaks were deliberate showcase choices or hardcoded `.ar` renders, now UI-language-gated: header + sign-in-card lang toggles ("عربي" → "AR", tooltip "Switch to Arabic"/التبديل إلى الإنجليزية), marketing segmented switch (العربية → AR), footer signature ("English · Arabic" in EN), Settings language segmented (English/Arabic labels per UI lang), hero/showcase mock avatars (س → P in EN), hero + mockup voice-note transcripts follow the interface language with matching dir/lang attrs (the Arabic sample was hardcoded on the EN page), features-bento "Built Arabic-first" mini-card renders EN values on the EN page, `languageDirectionNote` de-Arabicized for EN. Width finishing pass: FAQ section frame was the one 768px island on an otherwise 1280px page — now the standard 1280 container with the accordion keeping its readable 768 measure inside (heading center → start, matching every other section); main scroll area gains `md:pb-20` so the Mission Control FAB never covers end-of-list interactive elements; AI header subtitle deduplicated (was the same line as the empty state). Verified: full-DOM Arabic regex scan CLEAN on marketing + all 9 app views EN (1440 + 390), AR intact (112 strings, RTL, no overflow), channels re-verified end-to-end (connector online, WhatsApp QR modal + Telegram token dialog live), dark-mode programmatic WCAG sweep all 9 views ≥4.5:1 and destructive-solid confirm 5.36:1 dark / 5.81:1 light; lint/tsc clean |
| Cursor pagination + UX simplification (D37) | Register #9 shipped: the two auto-fed feeds are keyset-paginated — `src/lib/cursor.ts` (opaque base64url cursor, id tiebreaker, forged/stale cursor degrades to page 1) + `GET /api/inbox?status&limit&cursor` (status is a server query now; whole-inbox counts via groupBy so filter tabs + `pending` stay exact under pagination) + `GET /api/audit?limit&cursor` (was a hard 50-cap — older history was unreachable; now walkable, with `total`); shared `LoadMore` primitive (honest loaded-of-total caption, 44px target) in Inbox + Settings audit, E2E browser-verified (14-capture inbox paged 10→14 with button retiring; audit 50 of 64 → 64; test captures cleaned up after). UX pass from a fresh VLM design review: dashboard setup card compacted 220→134px (CTA joins the header row); Inbox verified-pill → name-line tick so the right rail is ALWAYS exactly one badge (row alignment); "New 0" renders explicitly (absent count read as unknown, not none); Follow-ups rhythm bar is 4 truthful segments — "Due soon" now means ≤3 days (the DueChip threshold) and far dates are "Scheduled" (before, every future date read as due-soon); linked-opportunity chips in Follow-ups are click-through (openRecord); Channels zero-state hides the 0/0 stat tiles (Connect CTAs own the moment); AI empty state = 4 capability cards incl. new "Prioritize" (suggestion pills removed — they duplicated the cards' exact action); EN/AR × 390/1440 verified, zero console errors; probe `api.cursor-pagination` PASS (17 probes → 15 PASS / 2 FAIL) |
| Draft-panel + opportunity-sheet declutter (D38) | Evidence-driven pass from the user's 4 Arabic screenshots + fresh VLM reviews of live views (VLM Arabic OCR noise filtered against code ground truth). Inbox draft panel: the redundant "AI" origin chip and the "nothing is created until you confirm" sub-line are gone (the Sparkles + title and the bottom fine print each say it once), a summary-echo guard hides the prose summary when it merely restates the capture (normalized containment check, tashkeel/case-insensitive — verified live: the Tariq duplicate hides, the Horizon condensed summary shows), the 4 nested muted boxes are flattened to eyebrow + hairline sections (same recipe as the opportunity sheet), and Re-run extraction moved to the card header as an icon affordance — the decision row is exactly Create (primary) + Verify + Dispute (re-run + processing + fresh-draft render E2E-verified). Opportunity sheet: raw lowercase sources no longer leak into the Arabic UI ("whatsapp" → واتساب via a bilingual source map, unknown sources verbatim by design), the header "private/shared" word is owner-hidden (the Share row says it live; non-owners keep it as their only shared-with-you signal — API-verified: non-owners only ever see SHARED records), and per-match "matched with" eyebrows are dropped (the section title frames every card; title + owner + verdict remain). Cleanups: 2 orphaned i18n keys removed (`inboxDraftSub`, `matchWithSide`), 1 unused icon import. tsc 0 errors, lint clean, EN/AR × light/dark × 1440/390 browser-verified with zero console errors; post-fix VLM design review of the draft panel: clarity 8.5/10, simplicity 9/10 |

## 2. QA verdict & scenario verification

- **QA verdict**: no known P0/P1 defects remain open.
- **Audit history**: independent audits (2026-11-16→19) found and browser-verified fixes for broken sign-in (500), stale seed identities, mobile/tablet overflow, matching-engine dead path + fabricated seed scores, Evidence IDOR, session fallback secret, ~40 i18n leaks, deal-split stranding, nav a11y, task edit/delete, and more — full registers in git history.
- **VLM design rating after fixes**: 7.5/10.

**12 mandate scenarios — 10 PASS · 2 PARTIAL:**

- **PASS (10)**: privacy boundaries (both directions); share-retaining-ownership; collaboration + audit; document→traceable evidence; matching with explanations; relationship paths; exact commission math; history preservation; webhook idempotency; backup/restore drill (executed + scheduled daily).
- **PARTIAL (2)**: WhatsApp Cloud API webhook — needs Meta credentials (register #5); external Arabic ASR — code path wired (`/api/inbox/voice`), external service credentials are a human decision (register #6).

## 3. Phases

**Phase 0 — Discovery & due diligence — DONE.** Repo audit, stack assessment, CRM comparison (D1: keep Next.js), brand strategy, UX research, data model/security assessment, engineering constitution.

**Phase 1 — Foundation — DONE.** Brand + design system (IBM Plex Sans + IBM Plex Sans Arabic + Geist Mono — no Inter), auth session, navigation (4 groups, 9 views), EN/AR i18n with native RTL, database foundation, permission-aware API contracts.

**Phase 2 — Core CRM & network — DONE.** Contacts/companies, relationships with privacy-filtered edges, audited share/unshare, opportunities (categories, structured requirements/offer, integer minor-unit budgets), tasks, permission-aware global search.

**Phase 3 — Capture & Inbox — DONE.** Quick Capture, unified Inbox (MANUAL/WHATSAPP/TELEGRAM/VOICE/EMAIL/DOCUMENT), idempotent `originalRef` capture, source preservation. Connector bridge shipped (WhatsApp QR/pairing + Telegram via connector service :3031); the official WhatsApp Business Cloud API webhook remains BLOCKED on Meta credentials (human decision).

**Phase 4 — Intelligence — DONE.** AI extraction (strict JSON, UNVERIFIED evidence), deterministic matching engine with live recompute on opportunity POST/PATCH, relationship paths, permission-aware streaming AI assistant. Voice-note ASR **is wired** (`/api/inbox/voice` + `/api/inbox/image` vision); external ASR/Arabic capability depends on the provider credentials decision.

**Phase 5 — Commercial operations — DONE.** Deal Room, participants, commission agreements, append-only ledger, exact integer commission math, 409 delete guard. External payment integrations out of scope by mandate.

**Phase 6 — Production readiness — PARTIAL.**

| Item | Status |
|---|---|
| Security controls (SECURITY.md) | DONE — server-side authz, HMAC session + access code, audit, idempotency, immutable ledger, AI controls; production fails closed without required env secrets; connector hardening (constant-time auth, traversal guards, CORS allowlist) |
| Sign-in rate limiting | DONE (10/5 min → 429) |
| Automated backup + restore drill | DONE + scheduled daily (03:00 Asia/Riyadh) |
| Self-provisioning deploy | DONE — verified by fresh-clone simulation (D15) |
| Platform publish re-run | PENDING (user action — fixes shipped) |
| Monitoring / alerting / SLOs | PARTIAL — `/api/health` shipped; error tracking/uptime not wired |
| Test suite + CI | BLOCKED (environment; largest MC blocker) |
| Endpoint-wide rate limiting, CSRF token, revocable sessions | OPEN (P1/P2 below) |

## 4. Next-steps register (single, prioritized)

One prioritized list of everything open; numbering is continuous across tiers.

### P0 — production blockers
| # | Item | Notes |
|---|---|---|
| 1 | Automated test suite (unit: matching engine, money math; E2E: privacy boundaries, deal flows) + CI (lint + tsc + smoke probes) | Environment-blocked; retires MC's top blocker (impact 95) |
| 2 | Re-run platform Publish; confirm production 200s (build chain verified locally) | User action |

### P1 — high value
| # | Item | Notes |
|---|---|---|
| 5 | WhatsApp Business Cloud API credentials | Human decision (Meta app + phone + verify token) |
| 6 | Arabic-capable ASR service credentials/confirmation | Human decision; code path verified |
| 7 | ~~Normalize opportunity `timeline` values~~ | **DONE in D25** — canonical keys + cutover + bilingual render + Select-authored form |
| 8 | ~~Connector socket.io per-connection ticket auth~~ | **DONE in D29** — HMAC single-use room tickets, E2E-verified (7 cases incl. replay/wrong-room/forgery); see [SECURITY.md](SECURITY.md) socket-room tickets |

> Retired: #3 (persistent + endpoint-wide rate limiting) and #4 (revocable sessions) — DONE in D20, E2E-verified (see §1); #7 (normalize opportunity `timeline` values) — DONE in D25, canonical cutover verified on the live DB; #8 (connector socket.io ticket auth) and #12 (People/Channels last-activity) — DONE in D29. Register numbers of remaining items are kept stable.

### P2 — polish & hygiene
| # | Item | Notes |
|---|---|---|
| 9 | ~~Cursor pagination before data growth~~ | **DONE in D37** — keyset cursors on the auto-fed feeds (inbox + audit) with exact server counts + LoadMore UI; working-set lists (contacts/opps/deals/tasks) stay whole at two-partner scale by design |
| 10 | ~~SSE single refresh orchestrator (replace polling shell: 30s dashboard/tasks, 20s connections, 3s inbox)~~ | **DONE in D34** — in-process bus + `GET /api/events` SSE + stream tickets + 7 live views + 120s safety polls; E2E-verified (see §1) |
| 11 | ~~Dead-code sweep: marketing PrinciplesStrip/Operators/CapabilityStats (unrendered) + ~30 scaffold packages + 27 unused ui components~~ | **DONE in D35** — import-graph-verified removal (27 ui + 3 marketing + 51 packages); `shadcn` (tailwind preset) and `sharp` (next/image) deliberately kept |
| 12 | ~~People/Channels cards: last-activity timestamps~~ | **DONE** — Channels side in D28 (listening state + last-message + captured counts); People side in D29 (semantic last-activity: own captures / visible opportunities / record edit, owner-scoped by design) |
| 13 | Human sign-off on passwordless access-code sign-in for production | MC gate g-release-approval dependency |
| 14 | ~~Error tracking / uptime monitoring decision~~ | **DONE in D30** — decision: lightweight in-MC counter (ring buffer + 3 capture paths + panel feed); third-party error/uptime service remains a production-scale decision |
| 15 | Brand validation: domain availability + trademark search | Human action (BRAND validation pending) |
| 16 | OG/Twitter image + `metadataBase` for marketing | Needs founder-supplied domain/asset |
| 17 | Off-site backup storage | Snapshots currently same-host |

### P3 — nice to have
| # | Item | Notes |
|---|---|---|
| 18 | ~~MC panel i18n (currently English-only dev tool)~~ | **DONE in D24** — chrome bilingual + RTL; manifest content stays English by design |
| 19 | ~~Legacy `#386BFF` splash inside `/app` palette migration~~ | **Retired D30** — no `#386BFF` remains in `src/` (grep-verified); palette fully token-driven |
| 20 | Native AR review of public marketing strings | Currently dictionary-sourced |
| 21 | WhatsApp ToS risk: monitor Baileys breakage, plan Cloud API cutover | Ongoing watch (T1/T5) |

## 5. Known limitations

1. No automated test suite / CI — largest blocker (impact 95), environment-blocked (register #1).
2. No production build proof in-sandbox; build chain itself verified by fresh-clone simulation (register #2).
3. Session cookie is `SameSite=None; Partitioned` (sandbox preview requirement) with no CSRF token — Origin-check/CSRF hardening required before multi-user. (Rate limiting + revocable sessions are DONE, D20.)
4. Error tracking shipped in-app (D30: MC error ring buffer); external uptime monitoring still not wired; health endpoint shipped (register #14 remainder).
5. Off-site backup storage not configured — snapshots on the same host (register #17).
6. External credentials pending human decisions: WhatsApp Cloud API (register #5), Arabic ASR service (register #6).
7. MC delivery manifest (milestone/gate/blocker text) is authored English by design — dev-tool content rendered through `dir="auto"`; all panel chrome is bilingual (D24).

## 6. Deferred by design (not defects)

| Item | Decision |
|---|---|
| UX-015 — footer tagline + v1.0 chip on every screen | Kept deliberately (deployment identity, required sticky footer) |
| UX-016 — AI 4-turn context budget (client sends last 4 turns, server caps at 6) | Disclosed via composer tooltip rather than re-architected |
| M4 — pagination | Shipped where growth is real (D37): keyset cursor pagination on the auto-fed feeds (inbox, audit) with exact server counts; working-set lists stay whole at SQLite two-partner volumes (register #9 retired) |
| M5 — polling shell | Retired in D34: SSE refresh orchestrator (bus + `GET /api/events` + per-view subscriptions) with 120s safety polls as the degraded-mode fallback; single-instance bus by design (documented in DECISIONS D34) |
| M10 — dead deps/components | Swept in D35 (register #11 retired): 27 ui + 3 marketing comps + 51 packages removed after import-graph verification |
