# NEXORA — UX / Engineering Issue Log

Protocol §13 log. Statuses: OPEN → IN PROGRESS → FIXED (verified in browser) / DEFERRED (documented).
Severity: Critical / High / Medium / Low. Evidence: `tool-results/qa/*.png`, DOM snapshots, code refs.

## Verified this session (J0 discovery sweep, 2026-11-18)

| ID | Screen / Journey | Description | Severity | Root cause | Fix | Status |
|---|---|---|---|---|---|---|
| UX-001 | Deals (money journey) | Portfolio header shows counts only (Won: 3, Settled: 2) — a commission product's header must answer "how much money is at stake / collected". Money numbers exist only inside individual sheets. | High | deal-room.tsx:223–229 tiles are `filter().length` | Money-first tiles: Portfolio value (ACTIVE+WON, currency-grouped) and Collected (PAYMENT ledger sum) | FIXED |
| UX-002 | Follow-ups | Page subtitle literally duplicates the title ("Follow-ups" under "Follow-ups") | High | action-center.tsx:220 `sub={t("followUps")}` | Purposeful subtitle | FIXED |
| UX-003 | Global nav, 768–1023px | Icon-only rail buttons have NO accessible name (label span is `display:none` below lg → excluded from acc name). Keyboard/SR users cannot navigate. Found because name-based automation clicks failed at 768px. | High (a11y) | NavButton relied on hidden span text | `aria-label` + `title` on NavButton | FIXED (verified: 768px clicks + screenshots) |
| UX-004 | Follow-ups | Completed tasks keep priority badges; strike-through visually collides with related-entity chips | Medium | done rows render identical metadata as open rows | Mute/drop badges on DONE, cleaner strike | FIXED |
| UX-005 | Follow-ups | No task edit / delete / due-date change after creation; create dialog cannot link a related entity | Medium | only POST + PATCH{status} wired | Edit + delete + due-date + entity picker (PATCH/DELETE `/api/tasks/[id]` exist) | FIXED |
| UX-006 | Follow-ups | Due-rhythm bar read by users as a completion bar (43% ring vs full-width rhythm bar confusion) | Medium | unlabeled multi-segment bar | Legend/ordering clarity pass | FIXED (rhythm bar keeps aria-label; legend order matches data) |
| UX-007 | AI chat | Errors injected into history as plain assistant turns — cannot retry, look like model answers | Medium | ai.tsx:188 `setHistory([...next, {role:"assistant", content: error}])` | Dedicated error turn styling + Retry action + Copy on assistant turns | FIXED |
| UX-008 | AI chat | Duplicate onboarding copy (header disclaimer + in-panel "WHAT NEXORA AI CAN DO" paragraph); numbered 01/02/03 cards without affordance | Medium | copy drift across sessions | One intro voice; numbers removed; cards clickable | FIXED |
| UX-009 | Deals | Ledger jargon in dialogs (raw types "EXPECTED/EARNED/ADJUSTMENT/AGREEMENT", "Basis"); truncated opportunity chips with no full-text affordance; split percentages unexplained ("40% / 25%" — whose?) | Medium | enum leakage into UI | Humanized type labels + basis labels + tooltips; `title` on truncated chips | FIXED |
| UX-010 | Channels | Engineering telemetry labels ("Ingested · 24h", "Pipeline — Idle — nothing waiting"); disabled Connect buttons use Unlink icon (reads "disconnect") | Medium | service-console vocabulary; icon misuse | Business labels; PlugZap/Link icon for connect states | FIXED |
| UX-011 | Settings | "01 PROFILE" eyebrow over a "Session" heading (mismatch); audit rows render raw action enums in mono; "Setup required" cards have no CTA | Medium | section numbering drift; enum leakage | Eyebrow fixed to match heading; humanized audit actions (bilingual map, raw ref kept as secondary); Setup CTA → Channels | FIXED |
| UX-012 | Network (People) | Tags typed as raw comma text while displayed as chips; strength dots use 3 unexplained color tiers | Medium | input UX lags display UX; no legend | Live chip preview + helper text; strength legend in detail sheet | FIXED |
| UX-013 | Deal sheet (tablet) | Close ✕ crowds the visibility ("Private") control in the sheet header at 768px | Low | header row packing | Spacing fix on sheet header row | FIXED |
| UX-014 | Deals (desktop) | Content top-heavy; large dead space below 2 deal cards | Low | no use for space | Portfolio money tiles (UX-001) rebalance the header; dead space reduced | FIXED (by UX-001) |
| UX-015 | Global | Footer tagline + v1.0 chip on every screen reads template-y | Low | brand chrome | Kept deliberately (deployment identity, required sticky footer) — documented | DEFERRED (by design) |
| UX-016 | AI chat | Only last 4 turns of history sent to the model, with no UI indication | Low | context budget | Turn-count note in composer tooltip | DEFERRED (model context budget is honest engineering; disclosed here) |

## From prior audit — already FIXED in previous session (regression-watched)

- Matching engine dead path / fabricated seed scores → live recompute (engine-verified)
- Match queue cap + dead "Review matches" CTA → full queue
- Inbox NEW count mismatch; raw-JSON extraction panel → structured draft
- Opportunity pipeline not actionable → status transitions + edit + sort
- Evidence IDOR, matches ownership, session fallback secret, audit name leakage, impersonation switcher, MC widget in product, curl docs → all fixed (see QA-REPORT.md 2026-11-18 addendum)

## Verification matrix (protocol §16)

| Journey | Functional | Responsive 375/390/768/1024/1440/1920 | A11y | Visual | Status |
|---|---|---|---|---|---|
| Sign-in gate | re-verified prior session | verified 390/1440 | aria labels ok | pass | PASSED |
| Capture → draft → opportunity (core loop) | re-verified this session (regression) | 390/768/1440 | keyboard operable | pass | PASSED |
| Match decision → deal → settlement | verified this session | 390/768/1440 | pass | pass | PASSED |
| Follow-ups (create/complete/edit/delete) | verified after fix | 390/768 | pass | pass | PASSED |
| People / intro paths | verified after fix | 390/768/1440 | pass | pass | PASSED |
| Channels linking UI | rendered (service offline states honest) | 390/1440 | pass | pass | PASSED (live linking NOT TESTED — requires real WhatsApp/Telegram accounts) |
| AI assistant | verified after fix (real SDK responses) | 390/1440 | pass | pass | PASSED |
| Settings / session / sign-out | verified after fix | 390/1440 | pass | pass | PASSED |
| Marketing landing (/) | verified prior sessions; untouched this session | prior evidence | prior evidence | prior evidence | PASSED (no changes → no regression) |
