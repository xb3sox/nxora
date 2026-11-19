# NEXORA

**The Intelligent Business Network** — an AI-powered business relationship and opportunity management platform for a private two-partner deployment (Gulf/Saudi context). NEXORA turns relationships, conversations and business information into actionable commercial opportunities: capture anything into a unified Inbox, let AI extract structure (always UNVERIFIED until a human confirms), match buyers with sellers through an explainable deterministic engine, find who can introduce you to whom, and run deals with an append-only commission ledger — with strict per-partner privacy enforced server-side.

- Tagline: **Connections. Intelligence. Opportunity.** · Arabic: **الاتصال الذي يصنع الفرص**

## Quick start

```bash
bun install
bun run dev        # auto-provisions SQLite (db/custom.db) + seeds, then serves :3000
```

Open `/` for the marketing site; `/app` for the product. Static gates: `bun run lint`, `bunx tsc --noEmit`. Never run `bun run build` in the sandbox (see AGENTS.md §7).

**Sign in** (no passwords by design — trusted two-partner deployment): choose a partner and enter the access code (env `NEXORA_ACCESS_CODE`; dev default `nexora`).

- Ibrahem Darmosh — `ibrahem@nexora.sa` (Managing Partner)
- Basem Sufan — `basem@nexora.sa` (Founder & Technology)

## Modules

- **Workspace**: Command Center · Inbox · Opportunities · Deals · Follow-ups
- **Network**: People · Channels (WhatsApp/Telegram connector)
- **Assistant**: Nexora AI
- **System**: Settings

Global: permission-aware search (⌘K), Quick Capture, EN/AR with native RTL, light/dark.

## Stack

Next.js 16 (App Router, two routes) · TypeScript 5 (strict) · React 19 · Tailwind CSS 4 + shadcn/ui ("radix-nova") · Prisma 6 + SQLite · Zustand 5 · next-themes · z-ai-web-dev-sdk (backend-only AI, via Vercel AI SDK bridge) · Bun (bun.lock is authoritative) · Caddy gateway (:81, single exposed port) · connector-service mini-service on :3031 (Baileys + grammY).

## Documentation

| Doc | Contents |
|---|---|
| [AGENTS.md](AGENTS.md) | Engineering constitution & agent protocol |
| [docs/PROJECT.md](docs/PROJECT.md) | Product: vision, partners/personas, terminology, modules, requirements |
| [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) | Topology, auth, permissions, matching, AI, connector, i18n |
| [docs/API.md](docs/API.md) | Complete endpoint reference |
| [docs/DATABASE_SCHEMA.md](docs/DATABASE_SCHEMA.md) | All 28 models + seed data reference |
| [docs/SECURITY.md](docs/SECURITY.md) | Controls, threats, PDPL notes, limitations |
| [docs/DESIGN.md](docs/DESIGN.md) | Brand + identity + design system (one source of truth) |
| [docs/ROADMAP.md](docs/ROADMAP.md) | Phases + prioritized next-steps register |
| [docs/PROGRESS.md](docs/PROGRESS.md) | Verified status, QA verdict, limitations, deferred items |
| [docs/DECISIONS.md](docs/DECISIONS.md) | Decision log (D1–D16, ADR-style) |
| [docs/MISSION_CONTROL.md](docs/MISSION_CONTROL.md) | MC subsystem + current verified state |

## Repo layout

`src/app` (routes + API) · `src/components/nexora` (product) · `src/components/marketing` (public site) · `src/components/mission-control` (opt-in dev tooling, `NEXT_PUBLIC_MISSION_CONTROL=1`) · `src/lib` · `prisma` (schema, seeds, provisioner) · `mini-services/connector-service` (independent Bun project) · `scripts` (backup, MC tools). Package name is being renamed to `nexora`.
