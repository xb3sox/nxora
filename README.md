# NEXORA

**The Intelligent Business Network** — an AI-powered business relationship and opportunity management platform for a private two-partner deployment (Gulf/Saudi context). NEXORA turns relationships, conversations and business information into actionable commercial opportunities: capture anything into a unified Inbox, let AI extract structure (always UNVERIFIED until a human confirms), match buyers with sellers through an explainable deterministic engine, find who can introduce you to whom, and run deals with an append-only commission ledger — with strict per-partner privacy enforced server-side.

- Tagline: **Connections. Intelligence. Opportunity.** · Arabic: **الاتصال الذي يصنع الفرص**
- Brand promise: **Turn relationships into opportunities.**

## Quick start

```bash
bun install
bun run dev        # auto-provisions SQLite (db/custom.db) + seeds, then serves :3000
```

Open `/` for the marketing site; `/app` for the product. Gates: `bun run lint`, `bunx tsc --noEmit`, `bun run test` (unit), `bun run test:e2e` (API, server running), `bun run test:browser`. Never run `bun run build` in the sandbox (see AGENTS.md §7).

**Sign in** (no passwords by design — trusted two-partner deployment): choose a partner and enter the access code (env `NEXORA_ACCESS_CODE`; dev default `nexora`).

## Users & personas

Exactly two partners:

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

## Modules

- **Workspace**: Command Center · Inbox · Opportunities · Deals · Follow-ups
- **Network**: People · Channels
- **Assistant**: Nexora AI
- **System**: Settings

1. **Command Center** — "what deserves attention": KPI tiles, priority opportunities, overdue/due-soon/upcoming follow-ups (inline-completable), recent captures, active deals, currency-grouped commission totals, suggested-match queue (top 10 from the dashboard) with per-criterion explanations. A one-time setup card (D19) appears only while no channel is linked — steps complete themselves as the system works; dismissible, never returns once a channel connects.
2. **Inbox** — capture anything (manual/WhatsApp/Telegram/voice/email/document); AI extraction produces a structured draft card (summary/person/opportunity signals/suggested follow-ups/confidence) with inline Verify/Dispute and **Create opportunity from draft**. Original content, sender and `originalRef` preserved; capture idempotent.
3. **Opportunities** — categories BUYER | SELLER | INVESTOR | PARTNERSHIP | INTERMEDIARY | OTHER; structured requirements/offer; budget in integer minor units; status/priority; PRIVATE/SHARED; owner status transitions, edit, sort, legend filters.
4. **People** — contacts, companies, relationships (kind, strength 1–5, owner-only notes), introductions ("who can introduce me"), BFS path-finding (depth ≤ 2) that never leaks hidden contacts.
5. **Channels** — WhatsApp (QR + phone-pairing) and Telegram (bot token) linking with honest liveness states, watched chats/groups (ALL/MENTIONS/SUMMARY modes), health tiles; connector mini-service on :3031.
6. **Deals** — participants (LEAD/INTRODUCER/CONTRIBUTOR), commission agreements (integer percent, collected/earned basis), append-only ledger (EXPECTED/AGREEMENT/EARNED/PAYMENT/PAYOUT/ADJUSTMENT/NOTE), live "Unassigned %" in the split dialog, settlement statements.
7. **Follow-ups** — tasks with due dates, priority, related entities; assignee-only completion; full CRUD.
8. **Nexora AI** — permission-aware, streaming, markdown-rendering; error turns styled destructive with Retry and excluded from model context; never autonomously approves financial actions.
9. **Settings** — session/sign-out, language, theme (System supported), **auto-save preferences (D19: channel auto-sync, default watch mode, people auto-creation, default capture channel, notification kinds — toggles and dropdowns, no save button)**, honest live channel status + Bearer-auth webhook panel, ingestion token (reveal/copy/rotate), audit trail with humanized bilingual action labels.

Global: permission-aware search (⌘K), Quick Capture, notifications, light/dark, EN/AR native RTL.

## Requirements

Authoritative rules live in the reference docs; this is the map:

- **Privacy & ownership** — PRIVATE = owner only, SHARED = both partners, enforced server-side in every endpoint; owner-only edit/delete/share; assignee-only task completion: [SECURITY.md](docs/SECURITY.md) §2.
- **Financial integrity** — integer minor units, explicit currencies, append-only ledger, deletion blocked with history: [ARCHITECTURE.md](docs/ARCHITECTURE.md) §8.
- **Traceability** — audit log for consequential actions; evidence traceable to sources; AI confidence ≠ verification: [SECURITY.md](docs/SECURITY.md) §4, §6 (D7).
- **Idempotency** — duplicate webhook/retry with the same `originalRef` never duplicates records: [SECURITY.md](docs/SECURITY.md) §5.
- **Accessibility & i18n** — EN/AR with native RTL (Arabic-Indic numerals), light/dark, responsive 390px→1920px, keyboard accessible, reduced-motion support: [ARCHITECTURE.md](docs/ARCHITECTURE.md) §10, [DESIGN.md](docs/DESIGN.md).

## Stack

Next.js 16 (App Router, two routes) · TypeScript 5 (strict) · React 19 · Tailwind CSS 4 + shadcn/ui ("radix-nova") · Prisma 6 + SQLite · Zustand 5 · next-themes · z-ai-web-dev-sdk (backend-only AI, via Vercel AI SDK bridge) · Bun (bun.lock is authoritative) · Caddy gateway (:81, single exposed port) · connector-service mini-service on :3031 (Baileys + grammY).

## Documentation

| Doc | Contents |
|---|---|
| [AGENTS.md](AGENTS.md) | Engineering constitution & agent protocol |
| [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) | Topology, auth, permissions, matching, AI, connector, i18n, Mission Control |
| [docs/API.md](docs/API.md) | Complete endpoint reference |
| [docs/DATABASE_SCHEMA.md](docs/DATABASE_SCHEMA.md) | All 32 models + seed data reference |
| [docs/SECURITY.md](docs/SECURITY.md) | Controls, threats, PDPL notes, limitations |
| [docs/DESIGN.md](docs/DESIGN.md) | Brand + identity + design system (one source of truth) |
| [docs/ROADMAP.md](docs/ROADMAP.md) | Phases, current verified state, QA verdict, prioritized next-steps register |
| [docs/RUNBOOK.md](docs/RUNBOOK.md) · [PERFORMANCE.md](docs/PERFORMANCE.md) · [PRODUCT-PLAN.md](docs/PRODUCT-PLAN.md) · [BUILD-QUEUE.md](docs/BUILD-QUEUE.md) · [DESIGN-PROPOSAL.md](docs/DESIGN-PROPOSAL.md) · [UPGRADE-D43.md](docs/UPGRADE-D43.md) | Operations, performance, launch plan, build queue, design proposal, historical upgrade runbook (see AGENTS.md §9) |
| [docs/DECISIONS.md](docs/DECISIONS.md) | Decision log (49 entries, D1–D60, ADR-style) |
| [mini-services/connector-service/README.md](mini-services/connector-service/README.md) | Connector service: topology, internal API, env, honest limitations |

## Repo layout

`src/app` (routes + API) · `src/components/nexora` (product) · `src/components/marketing` (public site) · `src/components/mission-control` (dev tooling: opened from the profile menu; the floating launcher only with `NEXT_PUBLIC_MISSION_CONTROL=1`, D52) · `src/lib` · `prisma` (schema, seeds, provisioner) · `mini-services/connector-service` (independent Bun project) · `scripts` (backup, MC tools).
