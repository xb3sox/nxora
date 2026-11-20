# NEXORA — Product Overview

NEXORA is an AI-powered business relationship and opportunity management platform — **The Intelligent Business Network** — built as a private two-partner deployment.

- Tagline: **Connections. Intelligence. Opportunity.**
- Brand promise: **Turn relationships into opportunities.**
- Arabic positioning: **الاتصال الذي يصنع الفرص**

NEXORA is not a conventional CRM. It combines relationship management, network intelligence, opportunity discovery, buyer/seller/investor/intermediary matching, introductions, deal and commission management with an append-only ledger, evidence-based verification, and permission-aware AI assistance.

## Users — exactly two partners

| Partner | Email | Role |
|---|---|---|
| Ibrahem Darmosh | `ibrahem@nexora.sa` | Managing Partner |
| Basem Sufan | `basem@nexora.sa` | Founder & Technology |

Founder facts (authoritative): *"Basem Sufan (Strong technical expertise and smart)"* and *"Ibrahem Darmosh (has a lot of strong connections and most of his connections using whatsapp and they like to use voice notes and groups and images)"*. Personas below are built strictly from these quotes plus code evidence; non-founder elements are inference.

### Persona A — Basem · *The Technical Operator*
Trusts the data before acting on it. Needs: API-first capture (personal `nxt_…` webhook token with rotate/copy), traceable evidence (every AI-extracted fact lands UNVERIFIED with origin/sourceRef/confidence), keyboard speed (⌘K palette, Quick Capture anywhere), deterministic explainable systems (per-criterion match reasons, append-only ledger, audit log). JTBD: "When new business information arrives through any channel, I want it captured, structured and traceable without manual entry, so I can verify it fast — and prove the numbers are right."

### Persona B — Ibrahem · *The Master Connector*
Never loses an opportunity buried in WhatsApp chatter, voice notes or group threads. Needs: WhatsApp-first capture (QR link → watched chats → auto-bridge; voice notes → ASR → structured extraction), network leverage (introductions, path-finding with hops + strength), commission fairness (INTRODUCER role, agreements, immutable ledger), native Arabic RTL. JTBD: "When my WhatsApp network surfaces a deal lead — even as a 40-second voice note at midnight — I want it to become a tracked, matched, commission-safe opportunity without leaving the chat."

Shared context: both partners share a Command Center but see only PRIVATE/SHARED data they own — privacy between partners is a designed feature.

## Terminology map

| Function | Product name | Where |
|---|---|---|
| Main dashboard | **Command Center** | `views/command-center.tsx` — `/api/dashboard` |
| Information intake | **Capture** (Quick Capture) | Global dialog in `app-shell.tsx` — `POST /api/inbox` |
| Incoming information | **Inbox** | `views/inbox.tsx` — capture → AI structured draft → verify/dispute/create-opportunity |
| People and relationships | **People** | `views/network.tsx` (legacy filename) — contacts, companies, relationships, intro paths |
| Channel linking | **Channels** | `views/connections.tsx` (legacy filename) — WhatsApp/Telegram connector hub |
| Commercial opportunities | **Opportunities** | `views/opportunities.tsx` |
| Deals and commissions | **Deals** | `views/deal-room.tsx` (legacy filename) |
| Follow-ups | **Follow-ups** | `views/action-center.tsx` (legacy filename) — tasks |
| AI assistant | **Nexora AI** | `views/ai.tsx` — `/api/ai` (streaming) |
| Settings, session, audit | **Settings** | `views/settings.tsx` |

Renames (2026-11-18 IA pass): Connections→**Channels**, Action Center→**Follow-ups**, Network→**People** — view files keep their legacy filenames. The former **Evidence view was removed**; verification lives at the point of extraction in the Inbox structured-draft panel.

## Module map (navigation IA)

- **Workspace**: Command Center · Inbox · Opportunities · Deals · Follow-ups
- **Network**: People · Channels
- **Assistant**: Nexora AI
- **System**: Settings

### Modules

1. **Command Center** — "what deserves attention": KPI tiles, priority opportunities, overdue/due-soon/upcoming follow-ups (inline-completable), recent captures, active deals, currency-grouped commission totals, suggested-match queue (top 10 from the dashboard) with per-criterion explanations.
2. **Inbox** — capture anything (manual/WhatsApp/Telegram/voice/email/document); AI extraction produces a structured draft card (summary/person/opportunity signals/suggested follow-ups/confidence) with inline Verify/Dispute and **Create opportunity from draft**. Original content, sender and `originalRef` preserved; capture idempotent.
3. **Opportunities** — categories BUYER | SELLER | INVESTOR | PARTNERSHIP | INTERMEDIARY | OTHER; structured requirements/offer; budget in integer minor units; status/priority; PRIVATE/SHARED; owner status transitions, edit, sort, legend filters.
4. **People** — contacts, companies, relationships (kind, strength 1–5, owner-only notes), introductions ("who can introduce me"), BFS path-finding (depth ≤ 2) that never leaks hidden contacts.
5. **Channels** — WhatsApp (QR + phone-pairing) and Telegram (bot token) linking with honest liveness states, watched chats/groups (ALL/MENTIONS/SUMMARY modes), health tiles; connector mini-service on :3031.
6. **Deals** — participants (LEAD/INTRODUCER/CONTRIBUTOR), commission agreements (integer percent, collected/earned basis), append-only ledger (EXPECTED/AGREEMENT/EARNED/PAYMENT/PAYOUT/ADJUSTMENT/NOTE), live "Unassigned %" in the split dialog, settlement statements.
7. **Follow-ups** — tasks with due dates, priority, related entities; assignee-only completion; full CRUD.
8. **Nexora AI** — permission-aware, streaming, markdown-rendering; error turns styled destructive with Retry and excluded from model context; never autonomously approves financial actions.
9. **Settings** — session/sign-out, language, theme, ingestion token (reveal/copy/rotate), audit trail with humanized bilingual action labels.

Global: permission-aware search (⌘K), Quick Capture, notifications, light/dark, EN/AR native RTL.

## Requirements summary

- **Privacy**: PRIVATE = owner only; SHARED = both partners; enforced server-side in every endpoint including search, matching and AI context; private notes masked; indirect discovery (paths, introductions) cannot leak hidden contacts.
- **Ownership**: owner-only edit/delete/share for contacts, opportunities, companies, deals; assignee-only task completion.
- **Financial integrity**: integer minor units; explicit currencies; append-only ledger; deletion blocked with history; agreement changes recorded in the ledger.
- **Traceability**: audit log for consequential actions; evidence traceable to sources; AI confidence ≠ verification.
- **Idempotency**: duplicate webhook/retry with the same `originalRef` never duplicates records.
- **Accessibility & i18n**: EN/AR with native RTL (Arabic-Indic numerals for user-facing digits), light/dark, responsive 390px→1920px, keyboard accessible, reduced-motion support.
