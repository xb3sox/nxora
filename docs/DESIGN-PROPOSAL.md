# NEXORA Design System Proposal — Selection Matrix v2 (FINAL, pending owner approval)

D47 design sprint: audit (D1-a) + library research (D1-b) + independent design review (D2-a) + engineering review (D2-b). **Not implemented — awaiting approval.**

## Verdict
The house system wins on every axis. External libraries contribute **patterns, not code**: 0 new runtime deps, $0 spent, no template drift. One pattern source adopted (blocks.so, MIT, zero-dep utility blocks); everything else house-built on existing RTL-hardened primitives.

## Adopted selections (implementation order)

| # | Pri | Selection | Pattern source | Target screens | Rationale | Effort |
|---|---|---|---|---|---|---|
| 1 | P0 | i18n key batch (dict is 393 keys) + ESLint `no-restricted-imports: "motion"` + DESIGN.md sparkline-RTL decision | — | all | One MC-invalidation wave, one reconcile cycle (dashboard route + i18n.ts are MC-watched — changes auto-reopen verified milestones) | S |
| 2 | P1 | Trend deltas + sparklines — **3 tiles only** (opportunities/week, captures-processed/week, ledger flow/week) | blocks.so `stats-01/02` (MIT) | Command Center KPIs, Deals band | "Is my network growing?" at a glance; hidden below 4 weekly buckets (no fake-busy); flows never stocks ("New inbox" stock charts *processed* flow); money renders immediate | M (incl. new `/api/dashboard/trends` + MC reconcile) |
| 3 | P1 | **StageSteps** shared primitive (numbered/done/connector, `localDigits`, logical props) | house | SetupCard, WA dialog, capture timeline | Kills existing Latin-digits-in-AR bug (connections.tsx:713); prevents 3 divergent dialects | S |
| 4 | P1 | Channels **live link-state stepper** (scan → pairing → syncing → done, from existing socket states) | blocks.so `onboarding-02` pattern (MIT) | WA/Telegram link dialog | The real repeated pain — WhatsApp relinks; kills 20–60s "is it working?" anxiety | S–M |
| 5 | P2 | Money-flow settlement bar (collected/earned/paid/outstanding) | house rhythm-bar recipe | Deal Room sheet | Settlement state in <1s; per-currency grouping (never sum SAR+USD); degenerate-ratio guard | S–M |
| 6 | P2 | Capture lifecycle timeline (captured → extracted → verified → became opportunity) | house Reveal/Stagger + StageSteps | Inbox sheet | Makes the evidence/trust story visible — the brand promise | S–M |
| 7 | P2 | Quick-schedule presets (today/tomorrow/3d/next week) + inline snooze | house chips, 44px | Follow-ups | 2 taps instead of 6 on the daily-driver screen | S |
| 8 | P2 | Pipeline stage stepper (OPEN→MATCHED→NEGOTIATION→WON/LOST) | house NEW component (`aria-current` steps; NOT Segmented reuse; layoutId never inside transformed parents) | Opportunities sheet | Core funnel glanceable, next step always visible | M |
| 9 | P2 | **AI persisted threads + record deep-links** | house data-layer (schema + API + thread list) | Nexora AI | The P1 gap the v1 matrix missed — AI becomes a workspace, not one-shot chat | M–L |
| 10 | P3 | CSS edge-fade utility (`mask-image`, `[dir=rtl]` mirror, `pointer-events-none`) | house ~6-line utility | overflowing Segmented only | 90% of Progressive Blur's value at 10% cost, zero JS | S |
| 11 | P3 | Intro-path diagram (you → via → target, 2 hops) | house SVG (bilingual labels, explicit RTL mirror decision, 390px fit) | People sheet | "Who can introduce me" finally looks like a network | M |

**Deferred**: audit filter chips (P3 — behind real trail-length pain; API has no filter params, 2 actors make actor-filter useless). **Cut**: SetupCard onboarding-02 import (onboarding theater — users already onboarded, house SetupCard already better), Scroll Progress bar (docs-site chrome, violates calm/honest D16 register), Progressive Blur library (see #10).

## Rejected (with evidence)

| Rejected | Reason |
|---|---|
| Aceternity UI (Timeline et al.) | RTL-unsafe (verified `left-3`/`left-8` hardcodes) + non-OSS license ("all IP reserved") |
| Magic UI Marquee | `translateX(-100%)` keyframes break in RTL |
| Magic UI Blur Fade | starts invisible (violates fail-visible contract) + animates `filter` (breaks transform/opacity-only rule) |
| Magic UI Number Ticker | duplicates house CountUp (motion-primitives.tsx) |
| Text Shimmer (marketing) | cosmetic; sweeps across Arabic ligatures read busy; D16 reverted this register |
| Kokonut UI (empty-state, notifications) | duplicates house EmptyState; notifications ~paid + bell already SSE-live |
| Tremor | recharts+remixicon deps vs a 30-line SVG sparkline need; fixed-stack rule |
| 21st.dev systematic use | per-author licenses + 2-installs/day free cap |
| Efferd | ~94% paid ($149 Pro) — fails $0 |
| Origin UI / coss | geo-blocked registry + drifting to Base UI (away from Radix/shadcn NY) |
| **`motion` package (any component requiring it)** | **duplicate runtime**: motion@14 pins framer-motion@14 inside itself → two engines, broken `layoutId` contexts. Copy code, rewrite imports to `framer-motion@12` — hence ESLint ban |

## Engineering gates (all rows)
SSR-safe (app is `ssr:false`; marketing `useScroll` server-renders 0) · sparkline static SVG, no path-draw animation · reduced-motion: `useMotionSafe()` everywhere, edge-fade degrades to plain mask · time flows LTR in `dir="ltr"` SVG island (financial convention, documented pre-build) · dashboard API near p95 ceiling (34.7/35ms) — trends endpoint must be lean select-only buckets · one MC reconcile pass budgeted · ladder must stay green (253 unit + 50 E2E + 8 browser + 17 probes).

## Review provenance
- D1-a audit: 10 informational gaps ranked (kanban/graph-viz/animated-bg deliberately excluded as decoration)
- D1-b research: 11 libraries verified live (cptn-ui + finitevs: don't exist; both called out)
- D2-a design review: APPROVE-WITH-CHANGES (rows 1-2 modified/split, 3-4 cut, StageSteps + AI-threads added)
- D2-b engineering review: APPROVE-WITH-CHANGES (motion ban, 3-not-4 tiles, MC cycle priced, implementation order)
- Conflicts resolved by lead: scroll progress CUT (brand register > cheapness); motion dep BANNED (runtime duplicate).
