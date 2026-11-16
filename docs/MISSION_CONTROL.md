# Mission Control — Product Delivery & Production Readiness System

Mission Control gives a trustworthy, always-updated picture of NEXORA's actual state and guides the agent to a genuinely production-ready release. It is integrated into the app (floating widget + side panel), not an isolated dashboard, and never depends on conversation memory as the source of truth.

## Architecture — four separated responsibilities

| Responsibility | Implementation |
|---|---|
| A. Agents execute work | The NEXORA application itself (`src/app/api/*`, `src/components/nexora/*`) |
| B. Independent verification | Executable probes (`PROBES` in `src/lib/mission-control.ts`) that re-check the real product: DB integrity, ledger math invariants, permission-helper enforcement, idempotent capture, matching engine, integer money, route surface, i18n/RTL, test/CI presence, secrets hygiene, build path, backups, monitoring |
| C. Persistent project state | Prisma models (`McProduct`, `McArea`, `McMilestone`, `McTask`, `McEvidence`, `McVerification`, `McBlocker`, `McReleaseGate`, `McStatusChange`, `McActivity`) in the same SQLite DB — survives agent sessions and app restarts |
| D. Mission Control UI | `/api/mission-control/*` + floating widget + side panel (`src/components/mission-control/*`) |

## Progress model — four independent dimensions

Never one misleading percentage:

1. **Delivery** — weighted milestones implemented vs defined scope (N/A milestones excluded).
2. **Verification** — weighted milestones backed by passing, current evidence.
3. **Production readiness** — mandatory release gates passed (`x/y`).
4. **Evidence confidence** — freshness and reliability of evidence (linear decay over 90 days; stale evidence lowers it).

Status vocabulary (never conflated): `COMPLETE_VERIFIED`, `IMPLEMENTED_UNVERIFIED`, `IN_PROGRESS`, `BLOCKED`, `NOT_STARTED`, `UNKNOWN`, `NOT_APPLICABLE`. **Unknown never passes.**

## Independent verification & regressions

- The building agent cannot approve its own work: verified status only comes from recorded evidence (`McEvidence`) or probe runs (`McVerification`).
- Probes run via `POST /api/mission-control/verify`. `FAIL` on a previously verified milestone **reopens it** (regression), marks its evidence OUTDATED, and records the transition in `McStatusChange`. `PASS` on an unverified milestone promotes it and attaches probe evidence.
- `POST /api/mission-control/reconcile` compares a content fingerprint of watched sources (`src/lib/mc-fingerprint.ts`) against the last pass. Changed sources stale any evidence scoped to them and reopen affected milestones; audit-log drift (new product events since last pass) is flagged for review.
- The widget/panel refresh on the app's `nexora:refresh` event (after meaningful product actions) and poll every 60s.

## Blockers & intelligence

Blockers carry `impactScore` (0–100), `criticality`, business impact, owner, recommended resolution, `blocksProduction` and `externalDependency` flags. Ranking is by impact, not creation date. The **next best action** is the highest-impact open blocker, preferring locally-actionable work over external dependencies.

## Production governance

Eleven mandatory release gates (requirements, journeys, testing, security, performance, infrastructure, deployment, monitoring, backups, documentation, human approval). A product cannot be production-ready while any mandatory gate is FAIL/UNVERIFIED/PARTIAL. The final gate (`g-release-approval`) **requires human approval** (`POST /api/mission-control/gates/g-release-approval/approve`) and stays locked until every other mandatory gate is PASS. Resolving/waiving blockers is recorded in history with the acting user's name.

## API surface

| Endpoint | Purpose |
|---|---|
| `GET /api/mission-control/overview` | Widget payload: product, dimensions, blockers, gates, next action, activity, drift |
| `GET /api/mission-control/detail` | Full roadmap (areas → milestones → tasks/evidence/verifications/history), gates, blockers |
| `POST /api/mission-control/verify` | Run probes (optionally `{ probeKeys: string[] }`); applies regressions/promotions |
| `POST /api/mission-control/reconcile` | Fingerprint + audit-drift reconciliation |
| `PATCH /api/mission-control/blockers/[key]` | Update blocker status (history + activity recorded) |
| `POST /api/mission-control/gates/[key]/approve` | Human release approval (409 while mandatory gates unmet) |

## Baseline seeding

`bun prisma/seed-mission-control.ts` (re)builds the audit-backed baseline from the Stage-1 audit evidence: docs/ROADMAP.md, docs/PROGRESS.md, docs/POC_TEST_RESULTS.md (9 PASS / 2 PARTIAL / 1 NOT EXECUTED), docs/DECISIONS.md, docs/SECURITY.md and direct code inspection. It touches only `Mc*` tables — never product data.

## Design rules honored

Minimal modern UI; one segmented delivery bar (not four competing percentages); consistent status colors (verified=emerald, unverified=amber, in-progress=cyan, blocked=red, not-started=zinc, unknown=violet, n/a=gray); simple vertical roadmap with progressive disclosure (area → milestone → evidence/tasks/history); responsive desktop + mobile; the four questions (WHERE ARE WE / WHAT IS BLOCKING / WHAT REMAINS / WHAT NEXT) answerable in five seconds via the widget and panel header.

## Current honest state (updated 2026-11-15)

Delivery 55% · Verification 48% · Readiness 6/11 gates · Confidence ~82%.

Progress this session (all independently probe-verified):
- **Repository hygiene** — `.env` and runtime DB untracked and ignored; scaffold route removed. Milestone `sec-hygiene` promoted by probe `security.secrets-hygiene`.
- **Automated backup + restore drill** — `scripts/backup.ts` (`bun run db:backup`): online `VACUUM INTO`, integrity check, live-vs-snapshot count comparison, manifest, retention 14, daily schedule 03:00 Asia/Riyadh. Milestones `ops-backups` + `ops-restore-drill` promoted by probe `ops.backup`; gate `g-backups` PASS.
- **Health endpoint** — `GET /api/health` (DB readiness, latency, uptime; 503 when degraded). Probe `ops.monitoring` PASS; gate `g-monitoring` PASS.
- **Strict build path** — `typescript.ignoreBuildErrors` removed; scaffold folders excluded from the type gate; `bunx tsc --noEmit` clean repo-wide. Probe `build.production-path` PASS; gates `g-infrastructure` + `g-deployment` PASS.

Engine fixes shipped:
- Blocker resolution now un-blocks its linked milestone (BLOCKED/NOT_STARTED → IMPLEMENTED_UNVERIFIED) when the last OPEN blocker closes — recorded in history; probe verification still required for promotion (`src/app/api/mission-control/blockers/[id]/route.ts`).
- Probe runs now also record gate-scoped verifications (`McVerification.gateId`), fixing a defect where probe-bound gates could never recompute from probe results (`src/lib/mission-control.ts`).
- New maintenance tool `scripts/mc-unblock.ts` for baseline data corrections (never grants verified status).

Still open (honest): no automated tests/CI (g-testing FAIL — test code out of current authorized scope), critical user journeys gate, security findings gate, performance gate, human release approval; monitoring half-done (error tracking + uptime decision); standalone build end-to-end proof pending outside sandbox; WhatsApp/ASR external dependencies; passwordless auth needs human sign-off.
