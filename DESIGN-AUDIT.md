# NEXORA — Design & Product Audit (full-application)

**Date:** 2026-11-16 (post-marketing-v2 audit cycle)
**Method:** Read-only codebase exploration + live API probes (curl against dev server :3000) + typecheck (`tsc --noEmit`) + lint. Every claim carries file:line evidence or a live-test result. No browser claims in this file — browser QA is logged in DESIGN-DECISIONS.md §14.
**Scope:** the entire application — routes, APIs, auth, database, design system, all ten app views, connector service. Not just the landing page.

---

## 1. Route & surface map (verified)

| Surface | File | Auth | Notes |
|---|---|---|---|
| `/` marketing | `src/app/page.tsx` | public | SSR EN shell, pre-paint AR lang script, JSON-LD (SoftwareApplication + FAQPage) |
| `/app` workspace | `src/app/app/page.tsx` → `app-client.tsx` | client gate | `ssr:false` dynamic import; splash hexes #F4F6FA/#386BFF/#64748B (app-client.tsx:13-16) |
| 42 API routes | `src/app/api/**` | mixed | 68 handlers; auth models: session cookie / webhook token / internal service token / public-by-design |
| connector service | `mini-services/connector-service` (:3031) | internal token | Baileys 6.7.24 + grammY 1.46.0; live at audit time |

**Views** (render switch `app-shell.tsx:95-104`): command · inbox · opportunities · network · connections · deals · actions · evidence · ai · settings. Shell extras: SignInGate, ⌘K GlobalSearch, QuickCapture, StickyFooter, MissionControl dev widget.

## 2. Critical findings (all reproduced live, not suspected)

### C1. Authentication was cosmetic — FIXED this cycle
- `POST /api/session` accepted any `{userId}` with no credential (session/route.ts:15-18 pre-fix). Live probe minted Ibrahem's session anonymously, then read `/api/deals` (200).
- `GET /api/session` leaked partner **emails** to anonymous callers (pre-fix, live-verified).
- Session cookie held the **raw user id**, unsigned ("signed-ish" comment was false — session.ts:7).
- **Fix shipped:** HMAC-signed self-expiring cookie (`v1.<id>.<exp>.<sig>`, SHA-256, timing-safe verify), access-code challenge (`NEXORA_ACCESS_CODE`, constant-time compare, dev default `nexora` with UI hint), anonymous roster without emails, per-IP rate limit (10 / 5 min), internal-token path for the connector service, profile-switch allowed for already-authenticated sessions. All six flows re-verified live (wrong code 401 → correct 200 → emails revealed → anon API 401 → service token 200 → rate limit 429).

### C2. Production deploy failure — root-caused and FIXED
- `src/components/ui/resizable.tsx` used react-resizable-panels **v2** API (`Group`, `GroupProps`, `Separator`, `SeparatorProps`) against installed **v3.0.6** (renamed `PanelGroup*`/`PanelResizeHandle*`) → `tsc` failed → `next build` fails → platform deploy error.
- `mini-services/**` (Bun runtime, `import.meta.dir`) was inside tsconfig scope and failed typecheck.
- **Fix shipped:** resizable.tsx rewritten to the v3 API; `mini-services` excluded from tsconfig (independent Bun projects). `tsc --noEmit` → 0 errors; `eslint` → clean.

### C3. Empty database shipped as "broken" — FIXED
- `db/custom.db` had **0 users / 0 companies / 0 contacts** at session start → sign-in gate rendered the technical string "No partner profiles found. Seed the database first."
- **Fix shipped:** both seeds re-run (2 principals / 14 companies / 29 contacts / 14 inbox items / 44 mission-control milestones); `bun run db:seed` script added to package.json; gate empty-state rewritten in plain bilingual language (no "seed the database" jargon).

### C4. Flagship matching feature was orphaned — FIXED
- `/api/matches` (7-criterion deterministic engine), `MatchRow` type, `ScoreRing`, and 9 i18n keys existed with **zero UI references**. The Command Center "Suggested matches" tile navigated to Connections, which renders no matches — a broken navigation promise (command-center.tsx:78 pre-fix).
- **Fix shipped:** a "Suggested matches" panel on the Command Center (full-width section): ScoreRing per match, A↔B titles, matched-criteria count, expandable "Why it matches" with per-criterion detail, missing-information count, recommended next action, Accept/Dismiss wired to `POST /api/matches` (Accept links opportunities as MATCHED). StatTile now scrolls to the panel. Live-verified: dashboard returns 2 suggested matches (top score 100).

## 3. High-priority findings

### H1. ~40 hardcoded English strings bypassed i18n — FIXED
Full inventory in the audit working notes; worst offenders: network.tsx (11 strings), app-shell GlobalSearch/TopBar (9), settings.tsx (7 + 2 misused keys), raw enum rendering in six views (inbox filters, opportunity status/priority, ledger types, task priorities, evidence kinds).
**Fix shipped (T-i18n subagent):** +44 bilingual dict keys; 10 files; every workflow enum (status, priority, channel, ledger type, relationship kind, intro status, evidence subject/kind) now renders human bilingual labels; `StatusBadge`/`PriorityBadge` self-translate via `useNexora()` with graceful fallback for unknown enums; settings string misuse (`t("uploadFailed")` for unrelated errors) replaced with correct keys; settings audit fetch failure now renders an explicit error instead of silently showing the empty state.

### H2. Brand token drift — FIXED
- `--primary` was near-black while docs declared Electric Blue #386BFF; **no blue token existed**; 40+ hardcoded hex usages (`#36B7A0` ×15, `#1d7a6b` ×12, `#f0a13c` ×8, `#8b5cf6` ×5…).
- **Fix shipped:** token layer added to globals.css — `--blue` #386bff, `--amber`/`--violet` families, plus auto-swapping tint text tokens (`--tint-teal-text` #1d7a6b light → #5fd0bd dark, same pattern amber/violet) exposed as Tailwind utilities (`bg-teal/10 text-teal-strong`, `text-amber-strong`, `text-violet-strong`). shared.tsx fully tokenized (badges, ScoreRing → `var(--teal)`/`var(--blue)`/`var(--muted-foreground)`). Docs now match code (this file + DESIGN-DECISIONS.md).

### H3. Marketing CTA dead-end — FIXED
- Footer "Request access" and pricing org-tier CTA resolved to `/app` (partner sign-in) with no contact path.
- **Fix shipped:** both route to the partners' real contact inbox (`mailto:basem@nexora.sa?cc=ibrahem@nexora.sa&subject=NEXORA access request`) — addresses taken from the product's own partner records, no fabricated contact.

## 4. Medium-priority findings

| # | Finding | Evidence | Status |
|---|---|---|---|
| M1 | Container widths: 1200/1000/900/860/800 across views | views/*.tsx | **Fixed** — two-tier system: Command Center 1200 (dashboard density), every other view 900 |
| M2 | Three competing filter idioms (pills / Segmented / Selects) | inbox:194, action-center:101, opportunities:107 | Kept intentionally for now: pills carry counts (inbox), Segmented for binary/ternary status, Selects for high-cardinality facets — documented as the rule in DESIGN-DECISIONS.md §14 |
| M3 | No delete affordances in UI while DELETE endpoints exist for contacts/opportunities/tasks/evidence | contacts/[id]/route.ts:82 etc. | **Open** — planned row overflow menus |
| M4 | No pagination; lists capped by scroll containers | opportunities.tsx:135 | Deferred — SQLite volumes small; add cursor pagination before data grows |
| M5 | Polling-heavy shell (30s dashboard+tasks, 20s connections, 3s inbox sweep, 60s MC) | app-shell.tsx:242, connections.tsx:882 | Accepted for single-instance scale; SSE/single-orchestrator is the recorded next step |
| M6 | Arabic greeting not time-aware | command-center.tsx:48 | **Fixed** — AR now uses goodMorning/goodAfternoon/goodEvening keys |
| M7 | Arabic dates defaulted to Islamic calendar (`ar-SA`) | FollowUpRow toLocaleDateString | **Fixed** — `ar-SA-u-ca-gregorian` in command-center; sibling views to be swept in the RTL pass |
| M8 | AGENTS.md R5 stale ("exactly one page route") | AGENTS.md | **Open** — update to two-route reality |
| M9 | Schema comment omits `PROCESSING` InboxItem status | schema.prisma:143 | **Open** — comment fix |
| M10 | Dead deps (~15) + dead ui components (~20) inflate installs | package.json, ui/ | Deferred — removal risks import churn for zero user-visible gain; documented |

## 5. What is genuinely strong (keep and protect)

- **Server-side permission model**: `canSee()` / `maskForViewer()` enforced in every list/detail/search/AI-context route — PRIVATE stays private even from AI.
- **Append-only ledger discipline**: DEAL deletes blocked once history exists; commission splits recorded as AGREEMENT entries.
- **Honest-state connector UI**: liveness only from API payloads, never faked; offline banner disables Connect with a tooltip; WhatsApp ToS risk disclosed as Beta.
- **Marketing site integrity**: zero fabricated testimonials/traction; sample data tagged Illustrative; jargon-free copy (grep-verified).
- **Explainable AI**: matches show every criterion and weight; AI context assembly is permission-aware; evidence stays UNVERIFIED until a human verifies.

## 6. Acceptance criteria for the fix cycle

1. `tsc --noEmit` and `eslint` clean — **met**.
2. Sign-in requires the access code; anonymous callers cannot mint sessions or read emails — **met (live-verified)**.
3. `/api/dashboard` returns matches and the Command Center renders them with accept/dismiss — **met (live-verified)**.
4. No raw English enum text in Arabic mode across the ten views — **met (code sweep)**; browser re-verification logged in DESIGN-DECISIONS.md §14.
5. Deploy blocker count = 0 — **met (typecheck evidence)**.
