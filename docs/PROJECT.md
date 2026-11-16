# NEXORA — Product Overview

NEXORA is an AI-powered business relationship and opportunity management platform — **The Intelligent Business Network**. It transforms relationships, conversations, business information and professional connections into actionable commercial opportunities.

- Tagline: **Connections. Intelligence. Opportunity.**
- Brand promise: **Turn relationships into opportunities.**
- Arabic positioning: **الاتصال الذي يصنع الفرص**

NEXORA is not a conventional CRM. It combines relationship and contact management, business network intelligence, opportunity discovery, buyer/seller/investor/intermediary matching, introductions and collaboration, deal and commission management, evidence-based verification, and permission-aware AI assistance.

## Users

The initial deployment serves **two business partners** in one organization (Gulf/Saudi business context), seeded as:

| Partner | Email | Role |
|---|---|---|
| Khalid Al-Rashid | `khalid@nexora.sa` | Managing Partner |
| Sarah Al-Otaibi | `sarah@nexora.sa` | Partner, Investments |

Requirements:

- Each partner owns records privately; controlled sharing enables collaboration.
- Bilingual usage: Arabic (RTL) and English (LTR) are native, not superficial translations.
- Non-technical daily use: fast capture, clear follow-ups, no jargon.
- Architecture must support growth to additional users and organizations without premature complexity (currently one org, two users).

## Terminology Map

Product language is consistent across UI, docs and API. This maps product names to generic functions (from the product mandate):

| Function | Product name | Where implemented |
|---|---|---|
| Main dashboard | **Command Center** | `views/command-center.tsx` — `/api/dashboard` |
| Information intake | **Capture** (Quick Capture) | Global capture dialog in `app-shell.tsx` — `POST /api/inbox` |
| Incoming information | **Inbox** | `views/inbox.tsx` — `/api/inbox`, `/api/inbox/[id]/extract` |
| People and relationships | **Network** | `views/network.tsx` — contacts, companies, relationships |
| Commercial opportunities | **Opportunities** | `views/opportunities.tsx` — `/api/opportunities` |
| Matching engine | **Connections** | `views/connections.tsx` — `/api/matches` |
| Deals and commissions | **Deal Room** | `views/deal-room.tsx` — `/api/deals/*` |
| Verification and sources | **Evidence** | `views/evidence.tsx` — `/api/evidence` |
| AI assistant | **Nexora AI** | `views/ai.tsx` — `/api/ai` |
| Follow-ups | **Action Center** | `views/action-center.tsx` — `/api/tasks` |
| Settings, session, audit | **Settings** | `views/settings.tsx` — `/api/session`, `/api/audit` |

Avoid unnecessary sub-brands.

## Module List

1. **Command Center** — personalized answer to "what deserves attention": priority opportunities, overdue/due-soon follow-ups, recent captures, active deals, my commission summary, suggested matches. Aggregate served by `GET /api/dashboard`, scoped by ownership and permissions.
2. **Capture / Inbox** — manual and Quick Capture of anything heard, read or discussed; channels MANUAL | WHATSAPP | VOICE | EMAIL | DOCUMENT. Original content, sender and source reference (`originalRef`) are preserved; capture is idempotent per `originalRef`. AI extraction turns an item into structured JSON plus UNVERIFIED evidence.
3. **Opportunities** — categories BUYER | SELLER | INVESTOR | PARTNERSHIP | INTERMEDIARY | OTHER with structured requirements/offer, budget (integer minor units), location, timeline, status, priority, source, related contact, collaborators, PRIVATE/SHARED visibility.
4. **Network** — people, companies, relationships (kind, strength 1–5, notes), private notes (owner-only), introductions. Answers "who knows this person, who can introduce us, and how strong is the connection?" without leaking private contacts.
5. **Connections** — deterministic matching engine across visible opportunities; every match shows score, per-criterion matched/failed reasons, missing information and a recommended next action. Matches are suggestions, never confirmed facts.
6. **Deal Room** — deals with participants (LEAD | INTRODUCER | CONTRIBUTOR), commission agreements (integer percent, collected/earned basis), and an append-only transaction ledger (EXPECTED | AGREEMENT | EARNED | PAYMENT | ADJUSTMENT | NOTE). Financial history is immutable.
7. **Action Center** — tasks with due dates, priority, assignee; only the assignee can complete/reopen; creator or assignee can edit/delete.
8. **Evidence** — provenance for every important fact: origin (AI_EXTRACTED | USER_PROVIDED), status (UNVERIFIED | VERIFIED | DISPUTED | OUTDATED), confidence (informational only), source reference back to the original message/document/recording, reviewer and verification date.
9. **Nexora AI** — permission-aware assistant. Context is assembled only from records the requester may see; it distinguishes facts from assumptions, cites internal data, refuses to reveal restricted records, and never autonomously approves deals or financial commitments.
10. **Settings** — session (sign out, switch partner), language, theme, audit trail view, data policy notes.

Global features: permission-aware global search (`/api/search`), Cmd/Ctrl+K command palette, notifications entry point, light/dark theming, EN/AR with RTL.

## Requirements Summary

- **Privacy**: PRIVATE records visible to owner only; SHARED records visible to both partners; enforced server-side in every endpoint including search and AI context; private notes masked for non-owners. Indirect discovery (relationship edges, paths, introductions) must not leak hidden contacts.
- **Ownership**: owner-only edit/delete for contacts, opportunities, companies metadata, deals; owner-only sharing changes; assignee-only task completion.
- **Financial integrity**: integer minor units; explicit currencies; append-only ledger; deletion blocked once history exists; agreement changes recorded in the ledger.
- **Traceability**: audit log for consequential actions (create/share/unshare/capture/extract/append/verify/signin/AI queries); evidence traceable to sources.
- **Idempotency**: duplicate webhook/retry capture with the same `originalRef` never duplicates records.
- **Accessibility & i18n**: Arabic RTL and English LTR, light/dark themes, responsive layouts, keyboard accessibility, reduced-motion support.

Detailed records: [docs/ARCHITECTURE.md](ARCHITECTURE.md) · [docs/DATABASE_SCHEMA.md](DATABASE_SCHEMA.md) · [docs/SECURITY.md](SECURITY.md) · [docs/API.md](API.md) · [docs/ROADMAP.md](ROADMAP.md)
