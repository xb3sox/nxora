# NEXORA

**The Intelligent Business Network** — an AI-powered business relationship and opportunity management platform for a private two-partner deployment.

- Tagline: **Connections. Intelligence. Opportunity.**
- Arabic positioning: **الاتصال الذي يصنع الفرص**

NEXORA turns relationships, conversations and business information into actionable commercial opportunities: capture anything into a unified Inbox, let AI extract structure (always UNVERIFIED until a human confirms), match buyers with sellers through an explainable deterministic engine, find who can introduce you to whom, and run deals with an append-only commission ledger — all with strict per-partner privacy enforced server-side.

> Screenshot placeholder: add a Command Center screenshot here (`tool-results/shot-command.png` from verification sessions can be used).

## Quick Start

```bash
bun install
bunx prisma db push      # create SQLite schema (db/custom.db)
bun prisma/seed.ts       # two-partner Gulf business demo dataset
bun run dev              # dev server on port 3000
```

Open the preview panel on `/` (the only page route — the whole UI is a client-side single-page app).

**Sign in** as one of the seeded partners on the start screen (no password by design — trusted two-partner deployment):

- Khalid Al-Rashid — `khalid@nexora.sa` (Managing Partner)
- Sarah Al-Otaibi — `sarah@nexora.sa` (Partner, Investments)

## Modules

Command Center · Inbox (Capture) · Opportunities · Network · Connections (matching engine) · Deal Room · Action Center · Evidence · Nexora AI · Settings — with global permission-aware search (Cmd/Ctrl+K), Arabic RTL / English LTR, and light/dark themes.

## Documentation

| Document | Contents |
|---|---|
| [AGENTS.md](AGENTS.md) | Engineering constitution, non-negotiable rules, agent lifecycle |
| [docs/PROJECT.md](docs/PROJECT.md) | Product vision, users, modules, terminology |
| [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) | Actual architecture, request flow, sandbox constraints |
| [docs/DATABASE_SCHEMA.md](docs/DATABASE_SCHEMA.md) | Data model reference (16 models, money as integer minor units) |
| [docs/SECURITY.md](docs/SECURITY.md) | OWASP-aligned controls, threats, limitations, PDPL notes |
| [docs/API.md](docs/API.md) | Full endpoint reference |
| [docs/BRAND_STRATEGY.md](docs/BRAND_STRATEGY.md) | Name rationale, positioning, validation status |
| [docs/BRAND_GUIDELINES.md](docs/BRAND_GUIDELINES.md) | Palette, typography, logo, do/don't |
| [docs/DESIGN_SYSTEM.md](docs/DESIGN_SYSTEM.md) | Tokens, components, states, layout, RTL, accessibility |
| [docs/ROADMAP.md](docs/ROADMAP.md) | Phase 0–6 status and next steps |
| [docs/PROGRESS.md](docs/PROGRESS.md) | Verified completion record, blockers |
| [docs/DECISIONS.md](docs/DECISIONS.md) | Decision log (ADR-style, D1–D10) |
| [docs/POC_TEST_RESULTS.md](docs/POC_TEST_RESULTS.md) | The 12 mandatory critical scenarios, results |

## Tech Stack

Next.js 16 (App Router, single page route) · TypeScript 5 · React 19 · Tailwind CSS 4 + shadcn/ui ("new-york") · Prisma 6 + SQLite · Zustand 5 (persisted preferences) · next-themes · z-ai-web-dev-sdk (backend-only AI) · Lucide icons.

**Note:** do not run `bun run build` in this environment (sandbox serves the dev server behind a gateway). Type safety gate: `bunx tsc --noEmit`.
