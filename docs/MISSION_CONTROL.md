# Mission Control — Delivery & Readiness Subsystem

Opt-in **developer tooling**, not product surface: the floating widget + side panel mount only when `NEXT_PUBLIC_MISSION_CONTROL=1` (they were removed from the default product shell). Never depends on conversation memory — SQLite `Mc*` tables are the source of truth and survive restarts and agent sessions.

## Architecture — four separated responsibilities

| Responsibility | Implementation |
|---|---|
| A. Agents execute work | The NEXORA app itself (`src/app/api/*`, `src/components/nexora/*`) |
| B. Independent verification | Executable probes (`PROBES` in `src/lib/mission-control.ts`) re-checking the real product: DB integrity, ledger math invariants, permission helpers, idempotent capture, matching engine, integer money, route surface, i18n/RTL, test/CI presence, secrets hygiene, build path, backups, monitoring |
| C. Persistent project state | Prisma models `McProduct/McArea/McMilestone/McTask/McEvidence/McVerification/McBlocker/McReleaseGate/McStatusChange/McActivity` |
| D. MC UI | `/api/mission-control/*` + widget + panel (`src/components/mission-control/*`) — see API.md for the endpoint reference |

## Progress model — four independent dimensions (never one misleading %)

1. **Delivery** — weighted milestones implemented vs defined scope (N/A excluded).
2. **Verification** — weighted milestones backed by passing, current evidence.
3. **Production readiness** — mandatory release gates passed (x/11).
4. **Evidence confidence** — freshness/reliability (linear decay over 90 days).

Status vocabulary (never conflated): `COMPLETE_VERIFIED · IMPLEMENTED_UNVERIFIED · IN_PROGRESS · BLOCKED · NOT_STARTED · UNKNOWN · NOT_APPLICABLE`. **Unknown never passes.**

## Verification & regression machinery

- The building agent cannot approve its own work: verified status comes only from recorded evidence (`McEvidence`) or probe runs (`McVerification`).
- `POST /api/mission-control/verify` runs probes; FAIL on a verified milestone **reopens it** (regression), marks evidence OUTDATED, records the transition. PASS promotes unverified milestones.
- `POST /api/mission-control/reconcile` compares a content fingerprint of 20+ watched sources (`src/lib/mc-fingerprint.ts`) against the last pass — changed sources stale scoped evidence and reopen affected milestones; audit-log drift is flagged. This drives the "review suggested" drift banner; reconciling after UI work is by design.
- Blockers carry `impactScore` 0–100 and are ranked by impact; the **next best action** prefers locally-actionable work over external dependencies. Resolving the last open blocker un-blocks its milestone to IMPLEMENTED_UNVERIFIED (probe verification still required).
- Gate governance: 11 mandatory gates; `g-release-approval` requires human approval and stays locked while any other mandatory gate is unmet (approvals are immutable — re-POST → 409).

## Current verified state (latest run)

- Product status: `IN_DEVELOPMENT` — honestly **"Not production ready"**.
- Latest full verification run: **14 probes → 12 PASS / 2 FAIL** (failures: no automated test suite, no CI).
- Dimensions at last audit: delivery 59% · verification 41% · readiness 6/11 gates · evidence confidence 83% (decays; re-run verify/reconcile for current numbers).
- 7 open blockers, 5 critical, ranked by impact: no test suite/CI (95), production build end-to-end proof (80), passwordless sign-in human sign-off (75), error tracking/uptime monitoring (70), WhatsApp Cloud API credentials (external, 60).
- Reconcile verified live via UI ("no code drift, N product events noted" → drift banner cleared); persisted state survives restarts.

## Gaps (honest)

1. **No automated test suite / CI** — the largest blocker. Lint + `tsc --noEmit` are the only gates today; test code was out of authorized scope.
2. **No production build proof** — the build chain is verified by fresh-clone simulation, but a platform-side publish run is the only true proof.
3. **Error tracking / uptime monitoring** not wired (health endpoint shipped).
4. **MC self-tests** — recorded as an open gate rather than silently skipped (same no-test-code constraint).
5. **Panel is English-only** (dev tool — documented, acceptable).

## Risks

- **Network-restricted deploy environment** (fonts.googleapis.com unreachable → self-hosted fonts mitigate; any future build-time fetch dependency will break publish again).
- **Single-node SQLite** — fine for two partners; do not add horizontal-scaling assumptions.
- **Evidence staleness is real** — any watched-file change stales scoped evidence; run Reconcile after UI work (by design).
- **Passwordless access-code sign-in** is functional but needs a formal human acceptance for production (gate pending).

## Integration state

| Integration | State |
|---|---|
| WhatsApp (Baileys 6.7.24, QR/pairing, connector service :3031) | Implemented — live link needs a real device scan by a human |
| Telegram bot (grammY) | Implemented — needs a bot token |
| Webhook ingestion API (token-authed, per-partner) | Implemented + verified |
| Voice transcription / document parsing (ASR, pdf-parse, mammoth) | Implemented + verified (external ASR creds = human decision) |
| Nexora AI (LLM, permission-aware, streaming) | Implemented + verified |
| Z.ai deploy platform | Publish root causes fixed (fonts, self-provisioning); re-publish on the platform pending |

## Baseline & maintenance

`bun prisma/seed-mission-control.ts` rebuilds the audit-backed baseline (touches only `Mc*` tables). `scripts/mc-unblock.ts` corrects baseline data (never grants verified status).
