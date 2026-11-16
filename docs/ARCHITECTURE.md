# NEXORA — Architecture

Describes the architecture **as actually implemented**. Product context: [PROJECT.md](PROJECT.md). Data model: [DATABASE_SCHEMA.md](DATABASE_SCHEMA.md). Endpoint details: [API.md](API.md).

## 1. Topology

```
Browser
   │
   ▼
Sandbox gateway (Caddy, :81)                 ← single externally exposed port
   │  default:  reverse proxy → localhost:3000
   │  XTransformPort=<n> query → reverse proxy → localhost:<n>  (other sandbox services)
   ▼
Next.js 16 dev server (port 3000)
   ├──  '/'            the ONLY page route (client-rendered single-page app)
   ├──  /api/*         REST route handlers (Node runtime, server-only logic)
   │       ├── /api/ai, /api/inbox/[id]/extract  → z-ai-web-dev-sdk (backend only)
   │       └── everything else                   → Prisma
   ▼
Prisma 6 → SQLite (db/custom.db, DATABASE_URL=file:/home/z/my-project/db/custom.db)
```

Sandbox constraints:

- One exposed port; Caddy routes the default path to the Next.js dev server. Other services are reachable only through the `XTransformPort` query gateway.
- Exactly one page route exists: `src/app/page.tsx`. All module navigation is client-side state (`useNexora.setView`), not URLs.
- `bun run build` must not be run in this environment (see AGENTS.md Section 7); the dev server is the served runtime.

## 2. Application Structure

| Layer | Location | Notes |
|---|---|---|
| Page shell | `src/app/page.tsx` | Client-only dynamic import of `NexoraApp` (SSR disabled to avoid hydration mismatches for session/dir/theme) |
| Root layout | `src/app/layout.tsx` | Fonts: Inter (EN), IBM Plex Sans Arabic (AR), Geist Mono; `next-themes` provider; Toaster |
| App shell | `src/components/nexora/app-shell.tsx` | Sign-in screen, sidebar (232px), topbar (h-14), mobile pill nav, Cmd/Ctrl+K palette, Quick Capture dialog, sticky footer, language/theme switches |
| Views (client) | `src/components/nexora/views/*.tsx` | command-center, inbox, opportunities, network, connections, deal-room, action-center, evidence, ai, settings |
| Shared UI | `src/components/nexora/shared.tsx`, `logo.tsx`, `src/components/ui/*` (shadcn/ui, "new-york") | Badges, states, money display, score ring, brand mark |
| API routes | `src/app/api/**/route.ts` | All permission checks and validation live here |
| Lib | `src/lib/session.ts` (session + visibility), `audit.ts`, `money.ts`, `i18n.ts`, `store.ts` (Zustand), `db.ts` (Prisma singleton), `api-client.ts` (typed fetch) | |
| Data | `prisma/schema.prisma`, `prisma/seed.ts` | SQLite; two-partner Gulf demo dataset |

## 3. Session and Identity

- Cookie `nexora_uid` (httpOnly, SameSite=Lax, path=/, maxAge 30 days) set by `POST /api/session` with the partner's user id. No password auth — deliberate two-partner trusted deployment (Decision D3, docs/DECISIONS.md).
- `requireUser()` resolves the user from the cookie on every API call; missing/unknown session → 401.
- `orgPartnerIds()` returns the org's user ids; both partners belong to one organization.

## 4. Permission Model (server-side)

Visibility applies to Contact, Company, Opportunity (`visibility: PRIVATE | SHARED`):

- **PRIVATE** — owner only.
- **SHARED** — every org partner (both partners).

Enforced by `canSee(record, userId, partners)` in `src/lib/session.ts`, applied in every list, detail, search and AI-context query:

| Resource | Visibility rule |
|---|---|
| Contact, Company, Opportunity | `canSee` (PRIVATE/SHARED as above); contact `notes` removed for non-owners (`maskForViewer`) |
| InboxItem | Strictly owner-scoped — a partner's inbox never exposes the other's captures |
| Task | Assignee or creator |
| Deal | Owner or deal participant |
| LedgerEntry, Agreement, Participant | Reachable only through a visible deal |
| Match | Suggestions persisted globally; decisions recorded per pair; UI shows matches computed from the requester's visible opportunities |
| Introduction | Requester-scoped (`fromUserId`); creation requires both contacts visible + a real relationship edge |
| AuditLog | Shared trail, last 50 entries, both partners |
| Relationship paths | BFS runs only over edges whose BOTH endpoint contacts are visible to the requester |

Least privilege inside records: owner-only edit/delete/share for contacts, companies (metadata), opportunities, deals; assignee-only task completion; evidence deletion author-only. Inexistent or invisible records return **404** (never 403) to avoid existence leaks.

## 5. Request Flow (example: contact list)

```
UI (Network view)
  │  api<Persons>("/api/contacts?q=…")            fetch, credentials: include
  ▼
GET /api/contacts  (route handler)
  │  requireUser(req) ──cookie nexora_uid──▶ User or 401
  │  orgPartnerIds()                          partner roster
  │  db.contact.findMany(owner OR SHARED)     Prisma → SQLite
  │  rows.filter(canSee)                      defense in depth
  │  notes masked for non-owners
  ▼
Response JSON { contacts }  ──▶ UI renders (badges, empty/loading/error states)
```

Every mutating route follows the same pattern plus an audit write (`audit(user.id, action, entity, entityId, meta)`), which never breaks the primary operation on failure.

## 6. Deterministic Matching Engine

`GET /api/matches` (documented in detail in API.md):

- Operates on structured fields of the requester's **visible** opportunities only.
- Seven weighted criteria (total 100): category compatibility 25, budget alignment 15, currency 10, location 15, timeline 10, both active 15, requirements↔offer fit 10. Missing data counts as failed and is reported in `missing`.
- Score = round(earned/possible × 100); pairs scoring **≥ 40** are returned (top 12 persisted).
- Every result carries per-criterion `reasons` (matched/failed with details), `missing` list and a rule-based `next action` (≥ 70 propose introduction; ≥ 45 collect missing info; else watchlist).
- Persistence upserts only while `status = SUGGESTED` — ACCEPTED/DISMISSED human decisions are never overwritten.
- `POST /api/matches` records the decision; ACCEPTED flips both opportunities to MATCHED and is audited.
- Semantic/AI matching is deliberately deferred (Decision D6).

## 7. AI Integration

- SDK: `z-ai-web-dev-sdk`, imported **only** in `src/app/api/ai/route.ts` and `src/app/api/inbox/[id]/extract/route.ts`. Never in client components.
- `/api/ai` assembles context **exclusively** from records the requester can see (contacts/opportunities filtered by `canSee`, deals by owner/participant, open tasks by assignee), injects strict rules (use only provided data; distinguish facts vs assumptions; never invent; declare restricted access; no autonomous financial approvals; answer in the user's language), keeps the last 6 conversation turns, and audits `ai.query`.
- `/api/inbox/[id]/extract` (owner-only) asks for strict JSON extraction and stores the result as `Evidence` with `origin: AI_EXTRACTED`, `status: UNVERIFIED`, confidence informational; the inbox item becomes PROCESSED.
- AI confidence is never treated as verification; evidence requires human verification.

## 8. Financial Integrity

- Money stored as integer minor units (halalas/cents); `percentOf(amountCents, percent) = floor(amountCents × percent / 100)`; API converts user-facing decimals with `Math.round(value × 100)` at the boundary.
- `LedgerEntry` is append-only (POST creates; no update/delete endpoints for ledger rows). Types: EXPECTED | AGREEMENT | EARNED | PAYMENT | ADJUSTMENT | NOTE (AGREEMENT rows written by the agreement PUT; 0 amount).
- EARNED entries require an existing commission agreement (409 otherwise).
- Deal DELETE returns **409** when the ledger holds more than one entry (financial history) — close the deal instead.
- Commission math is computed from ledger sums at read time (collected = Σ PAYMENT + ADJUSTMENT for collected basis; earned pool = Σ EARNED for earned basis).

## 9. Audit and Idempotency

- `AuditLog` is append-only; actions include session.signin, contact.create/update/delete, company.create, opportunity.create/update/share/unshare/delete, inbox.capture/status/delete/extract, task.create/update/delete, match.accepted/dismissed, deal.create/update/delete, ledger.append, agreement.set, evidence.create/verify/delete, introduction.request/update, ai.query.
- Inbox capture is idempotent per owner + `originalRef`: a replay returns the original record with `deduplicated: true` and creates nothing.

## 10. i18n and Theming

- `src/lib/i18n.ts` — single EN/AR dictionary (~90 keys), `makeT(lang)`; `langMeta` sets direction (en: ltr, ar: rtl).
- The app shell sets `document.documentElement.dir/lang` on language change; `globals.css` switches the font stack to IBM Plex Sans Arabic for `[dir="rtl"]`.
- Theming via `next-themes` (class attribute, light default, system disabled); CSS custom properties in `globals.css` define light/dark palettes (see [DESIGN_SYSTEM.md](DESIGN_SYSTEM.md)).
- Preferences (`lang`, `theme`, `view`) persist via Zustand `persist` under `nexora-prefs`.

## 11. Frontend State

- Zustand store (`useNexora`): session user + partners, lang, theme, view, cmdkOpen, captureOpen. Only preferences are persisted; session is re-fetched from `/api/session` on load.
- Data fetching is direct `fetch` through `src/lib/api-client.ts` (typed wrappers, JSON in/out, cookie credentials, consistent error surface). React Query is installed but the app does not depend on it.
