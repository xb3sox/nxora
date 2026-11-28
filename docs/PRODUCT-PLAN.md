# NEXORA — v1.0 Launch Plan

Single source of truth for shipping v1.0. Mirrored on GitHub as epics + issues (`xb3sox/nxora`). The continuous build loop (cron) works this plan top-down and closes the matching GitHub issue per item.

## Principles (2026 lean)

- **Outcome over output** — every issue names the user outcome, not just the artifact.
- **Thin slices** — each issue ships independently, verified in-browser, no big-bang phases.
- **Edge cases are requirements** — bilingual (EN/AR), RTL, light/dark, 390px, reduced-motion, degraded states are in every Definition of Done.
- **Zero ceremony** — no specs nobody reads; the issue body IS the spec.

## Milestones (outcome phases)

| # | Milestone | Outcome | Issues |
|---|---|---|---|
| M1 | **Complete the core** | A partner can run their whole day in NEXORA with zero dead-ends | Contact merge · Conversion funnel · Onboarding · Shortcuts |
| M2 | **Premium & fast** | The product feels and performs like a paid tool | Inbox pass · People pass · Consistency sweep · Lazy-load · Design QA gate |
| M3 | **Launch ready** | Safe to hand to real users | SEO · Release gates · Credentials · Runbook |

## User journeys → coverage map

| Journey | Covered by |
|---|---|
| First-run (empty account → first win) | M1 onboarding checklist |
| Daily operator (inbox → opportunity → deal → settle) | Core loop (shipped) + M1 merge/funnel |
| Power user (speed, keyboard) | M1 shortcuts |
| Multilingual (AR/EN, RTL) | Every issue's DoD |
| Mobile (390px, touch) | Every issue's DoD + shipped board drag-drop |
| Partner collaboration (shared/private) | Core loop (shipped) + M1 merge privacy AC |
| Operator/admin (ops, errors, audit) | Mission Control (shipped) + M3 runbook |
| Growth (discoverability) | M3 SEO |

**Post-v1 (parked, not gaps):** notification digests, billing expansion, public API, team seats.

## Issue standards

- **Labels:** `type: feature|chore|epic` · `area: backend|frontend|design|pm|ops|qa` · `priority: P0|P1|P2` · `size: S|M|L` · `blocked` · `accessibility`
- **Hierarchy:** Delivery Hub issue → Epic issues → child issues (GitHub native sub-issues).
- **Body = spec:** Why (outcome) → Journey → Scope → Acceptance criteria (Given/When/Then) → Edge cases → Out of scope → Owner experts.
- **Definition of Done (every issue):** tsc 0 · lint 0 · all tests green · browser-verified EN+AR × light+dark × 1440+390 · zero console errors · committed + issue closed with evidence.

## Team & expert routing

| Team | Expert (build loop) |
|---|---|
| Product | PM review pass (opus) — sequencing, AC, outcomes |
| Design | `frontend-styling-expert` (opus) |
| Frontend | `frontend-styling-expert` / `full-stack-developer` |
| Backend | `full-stack-developer` (opus for architecture, haiku for implementation) |
| QA | Verification ladder + browser sweeps |
| Ops | Watchdog, backup, Mission Control |
