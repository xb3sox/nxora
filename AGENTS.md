# NEXORA — Engineering Constitution

This is the authoritative engineering constitution for NEXORA. It governs human developers and all AI coding agents working in this repository. Detailed context lives in `docs/`; this file stays concise and discoverable.

---

## 1. Mission

NEXORA is an AI-powered business relationship and opportunity management platform — "The Intelligent Business Network" — built as a private two-partner deployment.

- Tagline: **Connections. Intelligence. Opportunity.**
- Brand promise: **Turn relationships into opportunities.**
- Arabic positioning: **الاتصال الذي يصنع الفرص**

The platform turns relationships, conversations, business information and professional connections into actionable commercial opportunities, with strict per-partner privacy, explainable matching and an immutable financial ledger. Product context: [README.md](README.md) (users, personas, terminology, modules).

## 2. Tech Stack — NON-NEGOTIABLE

| Layer | Technology | Status |
|---|---|---|
| Framework | Next.js 16 App Router, React 19, TypeScript 5 (strict) | Fixed |
| Data | SQLite via Prisma 6 (`db/custom.db`) | Fixed |
| Styling | Tailwind CSS 4 + shadcn/ui ("radix-nova" style, Lucide icons) | Fixed |
| State | Zustand 5 with `persist` (preferences only) | Fixed |
| Theming | `next-themes` (light/dark, class attribute) | Fixed |
| AI | `z-ai-web-dev-sdk` — **backend only** (API routes), never in client components | Fixed |

Do not introduce a second data store, a CSS framework, a component library, or a client-side AI call path without an approved decision in [docs/DECISIONS.md](docs/DECISIONS.md).

## 3. Non-Negotiable Rules

| # | Rule | Required behavior | Prohibited behavior | Enforcement | Verification |
|---|---|---|---|---|---|
| R1 | Permissions enforced server-side | Every API route resolves the session user and applies `canSee()` (PRIVATE = owner only, SHARED = all org partners) before returning or mutating data; private notes masked for non-owners | Trusting the UI to hide records; filtering visibility only on the client; returning 200 with partial data leaks | `src/lib/session.ts` (`requireUser`, `canSee`, `maskForViewer`) used in every route | Code review of every route; privacy-boundary scenario verification (see docs/ROADMAP.md) |
| R2 | Money is integer minor units | All amounts stored as `Int` cents/halalas (`budgetCents`, `valueCents`, `amountCents`); percentages via `percentOf()` (floor) | Floats or strings for money; float arithmetic on amounts; rounding at storage time | `src/lib/money.ts`; Prisma schema `Int` columns; API converts at the boundary with `Math.round(parse * 100)` | Commission-math scenario verification (docs/ROADMAP.md); grep for float money usage in review |
| R3 | Append-only LedgerEntry and AuditLog | `LedgerEntry` and `AuditLog` rows are created only; deal PATCH never mutates entries; deal DELETE blocked with 409 when ledger has history | UPDATE or DELETE on ledger rows; silently overwriting financial history | `src/app/api/deals/[id]/route.ts` (409 guard), `src/app/api/deals/[id]/ledger/route.ts` (POST only) | Review diff for any `ledgerEntry.update/delete` or `auditLog.update/delete` |
| R4 | AI evidence starts UNVERIFIED | Anything AI-extracted is stored as `Evidence` with `origin: AI_EXTRACTED`, `status: UNVERIFIED`; verification is a human action (`PATCH /api/evidence/[id]`, surfaced as Verify/Dispute in the Inbox structured-draft panel) | Marking AI output VERIFIED automatically; treating AI confidence as verification | `src/app/api/inbox/[id]/extract/route.ts` | Review; the Inbox draft panel shows UNVERIFIED until a human acts |
| R5 | Marketing site at `/`, app at `/app` | `/` is the public marketing site; the entire product UI is one client-side app at `/app` (view switching via Zustand `useNexora.setView`) | Adding more page routes without need; URL-based navigation between modules | Repository structure: `src/app/page.tsx` and `src/app/app/page.tsx` are the only pages | `glob src/app/**/page.tsx` returns exactly two files |
| R6 | No secrets in code | Secrets live in environment variables (`.env`, git-ignored); AI calls happen server-side via the SDK | Hard-coded API keys, tokens, credentials; committing `.env` | Pre-commit review; SDK usage restricted to API routes | `git status`/diff review; grep for key-shaped literals |
| R7 | Deterministic-first intelligence | Matching is rule-based and explainable (7 weighted criteria, threshold 40; recompute on opportunity POST/PATCH via `src/lib/match-service.ts`); AI is context-aware and cites accessible records only | Presenting AI output as confirmed fact; autonomous financial actions; opaque scoring | `src/app/api/matches/route.ts`, `src/app/api/ai/route.ts` system prompt | Match explanation shown in UI; AI refusal behavior verified (docs/ROADMAP.md) |
| R8 | Documentation-first for consequential changes | Before changing permissions, money handling, schema, or architecture: write the decision to docs/DECISIONS.md and update affected docs | Landing consequential changes with no decision record or stale docs | Review checklist; human-approval triggers (Section 6) | Docs updated in the same change set |
| R9 | Preserve user work | Understand before changing; small incremental reviewable diffs; never reset the repository or discard existing functionality | Wholesale rewrites, `git reset --hard`, replacing working code without evidence | Agent lifecycle (Section 4) | Git diff review against baseline |

## 4. Agent Lifecycle

Every non-trivial task follows this sequence:

```
DISCOVER → BASELINE → UNDERSTAND → PLAN → IMPLEMENT → TEST → REVIEW → VERIFY → DOCUMENT → DELIVER
```

1. **DISCOVER** — inspect the repository, locate relevant files, read this constitution and affected docs.
2. **BASELINE** — record current state (`bun run lint`, `bunx tsc --noEmit`) before changing anything.
3. **UNDERSTAND** — read the actual code paths involved; do not assume from names.
4. **PLAN** — state impact, acceptance criteria, risks, rollback.
5. **IMPLEMENT** — smallest change that satisfies the criteria; respect R1–R9.
6. **TEST** — exercise the affected flows (API behavior via requests; UI flows in the browser).
7. **REVIEW** — independent review for significant changes (builder never approves own work).
8. **VERIFY** — compare against baseline; no regressions introduced.
9. **DOCUMENT** — update the affected files in `docs/`; record decisions.
10. **DELIVER** — evidence-based report: what changed, what was verified, what remains.

Routine, reversible, low-risk changes (copy fixes, minor styling) may compress steps but never skip VERIFY and DOCUMENT.

### Agent workflow (unattended)

GitHub is the source of truth: an issue holds the Outcome and a measurable **Done when** list. The owner labels it `agent` when ready; `.github/workflows/agent.yml` runs the lifecycle above on it (D47).

1. **Pick** — the given issue, else the oldest open `agent` issue by the owner with no assignee, no `blocked`/`human` label and no open PR. No **Done when** → comment, label `blocked`, stop.
2. **Claim** — assign the issue; branch `<type>/<n>-<slug>` from `origin/main`.
3. **Build** — failing test first where it applies, then the smallest change that meets every Done-when item.
4. **Verify** — `bun run lint`, `bunx tsc --noEmit`, `bun run test`; API/UI changes also `bun run test:e2e` and `bun run test:browser`; UI changes add EN/AR × light/dark × 390/1440 screenshots and a clean console.
5. **Review** — independent reviewer on the diff, real bugs only.
6. **PR** — `Closes #<n>`, gate output, Done-when checklist. The agent never merges; the owner merges. Section 6 triggers get label `human`.
7. **Stuck** — same failure 3 times: comment what is needed, label `blocked`, unassign, stop.

## 5. Instruction Hierarchy

When instructions conflict, follow this order and never silently weaken security or existing functionality:

1. System, platform and applicable security requirements
2. Explicit user requirements and approvals
3. Existing project invariants and established architecture (R1–R9)
4. This constitution
5. Scoped agent instructions
6. General agent preferences

Escalate consequential unresolved decisions to the human owner.

## 6. Human-Approval Triggers

Require explicit human approval before:

- Destructive operations (data deletion beyond normal product flows, resets)
- Breaking API or schema changes
- Risky database migrations (`prisma db push --accept-data-loss` on non-empty data)
- Security-sensitive changes (session model, permission rules, cookie flags)
- Major architectural replacements (framework, database, component library)
- Consequential financial logic changes (commission math, ledger semantics)

## 7. Commands

```bash
bun run dev            # dev server on port 3000 (logs to dev.log)
bun run lint           # eslint over the repo
bunx tsc --noEmit      # type safety gate (the production build is never run here, so this is the type check)
bun run db:push        # apply prisma/schema.prisma to SQLite (refuses data-losing changes)
bun run db:push:force  # same with --accept-data-loss — only when intended
bun run db:seed        # seed the demo dataset + Mission Control baseline; exits 1 on a non-empty DB or NODE_ENV=production
bun run db:seed:force  # wipe + reseed anyway (NEXORA_SEED_FORCE=1) — destroys ledger/audit rows
bun run db:generate    # prisma generate
bun run db:backup      # online SQLite snapshot (scripts/backup.ts)
bun run collect:haraj  # Haraj listing collector (D67/D68); does nothing unless HARAJ_COLLECT_TAGS is set; --dry-run writes nothing
bun run test           # vitest unit suite (tests/*.test.ts)
bun run test:e2e       # API suite against a running server (E2E_BASE=http://localhost:3000; tests/e2e/)
bun run test:e2e:clean # remove records the E2E suites created
bun run test:browser   # Playwright journeys (tests/browser/)
bun run audit:deps     # bun audit --prod
bun scripts/prod-preflight.ts  # read-only production preflight (D73, docs/ZAI-DEPLOY.md); exits 1 when a check fails
```

**NEVER run `bun run build` in this environment.** The sandbox serves the dev server behind a gateway (`Caddyfile`: port 81 → localhost:3000, with `XTransformPort` query routing to other local services). Production build/deploy is a pending Phase 6 item (docs/ROADMAP.md).

Note: `mini-services/` holds independent projects with their own package.json (the connector service is product infrastructure — see its README) — it is excluded from the root type gate because it self-manages; `bunx tsc --noEmit` is clean repo-wide. Treat any new error as a hard failure.

## 8. Engineering Philosophies

Eight engineering philosophies (deterministic engineering, context engineering, agent workflows, engineering discipline, systems thinking, TDD, refactoring, SRE reliability) are deliberately not maintained as a separate framework here — they are embodied in the rules above: R1–R9 (Section 3), the fixed stack (Section 2), the agent lifecycle (Section 4) and the human-approval triggers (Section 6). Open gaps (for example no SLOs, and the Phase 6 production build/deploy) are tracked in [docs/ROADMAP.md](docs/ROADMAP.md), not restated here. Tests (`vitest` unit, API E2E, Playwright) and CI (`.github/workflows/ci.yml`) exist; see Section 7.

Rule: do not grow this matrix into a bureaucratic framework. Consolidate overlapping practices; prefer executable controls over documentation-only policies.

## 9. Documentation Map

One authority per topic — no append-only session logs (history lives in git). `docs/` holds 14 files; the table lists each:

| File | Responsibility |
|---|---|
| [README.md](README.md) | Project entry + product definition: what it is, quick start, sign-in, users/personas, terminology, modules, requirements links, stack, doc index |
| [AGENTS.md](AGENTS.md) | This constitution — engineering rules and agent protocol |
| [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) | System: topology, auth, permissions, matching, AI, connector, i18n, Mission Control |
| [docs/API.md](docs/API.md) | Complete endpoint reference |
| [docs/DATABASE_SCHEMA.md](docs/DATABASE_SCHEMA.md) | All 32 models + seed data reference |
| [docs/SECURITY.md](docs/SECURITY.md) | Controls, threats, limitations, PDPL notes |
| [docs/DESIGN.md](docs/DESIGN.md) | Brand + identity + design system (single design source of truth) |
| [docs/ROADMAP.md](docs/ROADMAP.md) | Phases, current verified state, QA verdict, prioritized next-steps register |
| [docs/DECISIONS.md](docs/DECISIONS.md) | Decision log (ADR-style, decisions numbered D1–D74; D30–D32, D36–D38 and D40–D44 have no entry) |
| [docs/RUNBOOK.md](docs/RUNBOOK.md) | Operational runbook: deploy path, backup/restore |
| [docs/PERFORMANCE.md](docs/PERFORMANCE.md) | Performance baseline and scale ceilings |
| [docs/PRODUCT-PLAN.md](docs/PRODUCT-PLAN.md) | v1.0 launch plan |
| [docs/BUILD-QUEUE.md](docs/BUILD-QUEUE.md) | Build-loop queue of pending/done items |
| [docs/DESIGN-PROPOSAL.md](docs/DESIGN-PROPOSAL.md) | Design-system proposal (D47 sprint; its own header says not implemented, pending owner approval) |
| [docs/ZAI-DEPLOY.md](docs/ZAI-DEPLOY.md) | Step-by-step for publishing on Z.ai for real use (D73): database outside the package, secrets, preflight, checks after a publish |
| [docs/UPGRADE-D43.md](docs/UPGRADE-D43.md) | Historical runbook for the D43 `next`/`sharp` upgrade (package.json now pins `next` 16.4.6) |
| [mini-services/connector-service/README.md](mini-services/connector-service/README.md) | Connector service: topology, internal API, env, honest limitations |

Classify important information as VERIFIED, DOCUMENTED, ASSUMED, CONFLICTING, or UNKNOWN. Never invent missing requirements, metrics, capabilities, approvals, or test results.

## This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

