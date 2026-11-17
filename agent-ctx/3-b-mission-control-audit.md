# Task 3-b — Mission Control audit, fix & polish (work record)

Agent: 3-b (senior full-stack engineer, second 3-b session — Mission Control scope)
Date: 2026-11-16 (UTC). Scope: src/components/mission-control/**, src/app/api/mission-control/**, src/lib/mission-control.ts, src/lib/mc-fingerprint.ts, prisma/seed-mission-control.ts (read), prisma/schema.prisma Mc* (read-only).

## Audit findings and dispositions

### Server / progress model
1. **Probe evidence had empty scopeKeys** (src/lib/mission-control.ts, runVerification) — evidence created on probe promotion was `scopeKeys: []`, so `reconcile()` could never stale it when watched sources changed. FIXED: probe evidence now inherits `milestone.scopeKeys`.
2. **Reconcile scope matching ignored milestone-level scopeKeys** — seed stores scopes on both evidence and milestone rows; matching only evidence-level rows left seeded milestones (e.g. feat-session) blind to drift. FIXED: reconcile unions `ev.scopeKeys` with `ev.milestone.scopeKeys`.
3. Blocker ranking: impactScore desc everywhere (overview/detail/next-best-action) — correct, no date-based ranking found. No change.
4. UNKNOWN never counted as passed in any dimension (delivery counts CV/IU/IN_PROGRESS-half only; verification CV only; readiness gates; confidence evidence) — verified, no change.
5. mc-fingerprint: correct inputs (curated watched file list; all seeded scopeKeys are covered by it), deletion detection works, no stale-timestamp logic. No change.

### API routes
6. **blockers/[id]** — "last open blocker" unblock check counted only `status: "OPEN"`, so a milestone could be unblocked while an IN_PROGRESS blocker stayed active. FIXED: counts `OPEN` + `IN_PROGRESS`. Also the history row hardcoded `fromStatus: "BLOCKED"` even when milestone was NOT_STARTED. FIXED: uses actual `milestone.status`.
7. **gates/[id]/approve** — re-POSTing approval silently overwrote `approvedBy/approvedAt`. FIXED: 409 "approvals are immutable" when already approved.
8. **verify** — `probeKeys` accepted arbitrary strings; an all-unknown list produced a misleading `200 {total: 0}`. FIXED: 400 on unknown keys / empty list (validated against PROBES).
9. overview/detail/reconcile: session auth on every route (requireUser), consistent `{error}` shapes via handleError, reconcile idempotent (second pass reports no drift, no duplicate activity rows). Verified, no change.

### Client
10. **use-mission-control.ts** — no abort/unmount protection; overlapping refreshes could resolve out of order. FIXED: single-flight AbortController helper (new refresh aborts previous, unmount aborts + guards setState), listeners/intervals still cleaned.
11. **widget.tsx** — physical `right-*` positioning broke RTL (widget should anchor inline-end); chevron didn't mirror; mobile aria-label lacked the verified %; product-status dot used red for normal IN_DEVELOPMENT state. FIXED: `end-3/end-5` logical inset, `rtl:-scale-x-100` chevron, aria-label includes verified % on both variants, dot = emerald/amber/muted (red reserved for blockers), motion-reduce gates on transitions/pulse, decorative elements aria-hidden. Testids `mc-widget` / `mc-widget-mobile` and required aria content preserved.
12. **shared.tsx** — SegmentedBar conditionally rendered segments (no width animation possible). FIXED: five segments always render, width transitions 420ms ease-out with motion-reduce:transition-none. UNKNOWN color moved violet → muted zinc per the color system (emerald=verified, amber=attention, red=blocked, muted=unknown).
13. **panel.tsx** — several issues:
    - SheetContent hardcoded `dir="ltr"` + default right side → wrong slide side in RTL. FIXED: `side={rtl ? "left" : "right"}` from the persisted lang store; content stays LTR (panel copy is English-only).
    - Width classes `w-full sm:max-w-[560px]` were dead — sheet base classes `data-[side=…]:w-3/4` / `data-[side=…]:sm:max-w-sm` win by specificity. FIXED with Tailwind 4 trailing-important (`w-full! sm:max-w-[560px]!`) → true full-width on mobile, 560px on desktop.
    - Scroll container used `ScrollArea` with magic `h-[calc(100%-136px)]` that breaks when the header wraps on mobile. FIXED: flex layout `flex-1 min-h-0 overflow-y-auto overscroll-contain nexora-scroll` + safe-area bottom padding.
    - Expandable rows had no height animation and hidden content stayed focusable-free but popped instantly. FIXED: new `Expandable` (grid-template-rows 0fr→1fr, 240ms, lazy-mount on first open, `inert` + `aria-hidden` while collapsed, motion-reduce:transition-none) used for blocker details, area bodies and milestone detail cards.
    - Section order didn't match the 5-second contract. FIXED: Where we are → What is blocking → What remains → What's next → gates → activity; header meta line now answers "verified % · delivery % · code · reconciled" first.
    - Next-best-action had no action. FIXED: single primary button — "Start work" (OPEN local) or "Mark resolved" (IN_PROGRESS or external), wired to the blockers PATCH with busy state; blocker list buttons also disable while a mutation is in flight.
    - animate-spin/pulse gated with motion-reduce:animate-none; icons aria-hidden; status conveyed via sr-only text on milestone rows.

## Deliberately NOT changed
- Panel is English-only (no i18n keys added) — src/lib/i18n.ts is outside this task's scope; `dir="ltr"` keeps its copy correct inside an RTL app. Flagged for a future i18n pass.
- `prisma/schema.prisma` Mc* models — no schema bug found; read-only honored. No `db:push` needed.
- `prisma/seed-mission-control.ts` — no defect in its reconciliation-relevant data (all scopeKeys map to watched files; ranking fields correct); untouched.
- Reconcile's loose scope matcher (`c === s || c.startsWith(s) || s.endsWith(c)`) — slightly fuzzy but correct for all seeded exact-path scopes; left as-is (minimal diff).
- Radix Sheet/Dialog focus trap, Escape and backdrop close used as-is (built into Radix; no custom trap needed).

## Verification results
- `bunx tsc --noEmit` → exit 0 (repo-wide, including my files).
- `bunx eslint` on all 12 touched files → exit 0. Repo-wide `bun run lint` currently fails in `src/components/nexora/motion-primitives.tsx` (empty interface, line 421) — that file belongs to the parallel motion agent, not this task; my files are clean.
- Read-only DB smoke of the engines: overview/detailed payloads correct — verification 41%, delivery 59%, readiness 55%, confidence 83%, gates 6/11, 5 critical / 7 open blockers, next action b-no-tests, 11 areas / 44 milestones, stored fingerprint matches disk (c56b694), auditDrift 1.
- Read-only validation of route guards confirmed by code path; no mutating endpoint was exercised (no verify/reconcile POST run — state left untouched for the orchestrator's browser pass).
- dev.log tail clean; dev server never touched.

## Honest limitations
- Browser verification (visuals, animations, RTL slide direction, Sheet width on mobile) could not be executed here — dev-server/browser processes are restricted; a step-by-step checklist was handed to the orchestrator.
- Exact evidence-confidence % (83) decays over time and drops if reconcile stales evidence — the checklist states expected values "at time of writing".
- The next-action primary button and blocker PATCH were exercised via code reading + typecheck only, not live POSTs (mutations avoided to preserve seeded demo state).
