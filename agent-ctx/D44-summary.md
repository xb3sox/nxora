# D44 — Client-nav script-tag fix + react-hooks v7 migration + workspace cleanup

Lead fixed the preview error + re-enabled disabled cron jobs; Agent A completed the lint migration; Agent B swept the workspace + reconciled the roadmap.

## Shipped
- **Preview fix** — React 19 logged "Encountered a script tag while rendering React component" on EVERY client-side navigation (script skipped, console red): the pre-paint lang-boot `<script>` was rendered inside BOTH pages; hoisted to ONE script in the root layout (`src/lib/lang-boot.ts` shared constant). Direct load + client nav + EN↔AR RTL boot all browser-verified, zero console errors.
- **react-hooks v7 migration COMPLETE** — the D43-deferred rules re-enabled as errors; 28 findings fixed at source in 13 files (set-state-in-effect ×25, immutability ×1, preserve-manual-memoization ×2); zero suppressions; MC polling/race-guards/error states preserved. eslint 0/0 with rules ON.
- **Ops cleanup** — BOTH cron jobs were found DISABLED ("Disabled by API") and recreated: daily 03:00 Asia/Riyadh DB backup + 12h dev-server keeper (likely why the preview died unattended before).
- **Workspace cleanup** — 591KB stray root screenshot `--full-page` removed (was accidentally committed); tmp screenshots swept; ROADMAP Phase-6 stale rows reconciled (test/CI, monitoring, rate-limiting, deps); perf-ceilings → READY FOR OWNER SIGN-OFF (doc was complete; only the human action remains).
- Roadmap D44 row added.

## Verification
9-view browser sweep zero errors; Quick Capture → Inbox journey live-verified; GlobalSearch open/close reset; EN↔AR + RTL both ways; Inbox tab switch; tsc 0; eslint 0/0 (rules ON); unit 236/236. Dev server untouched throughout (hot reload).

## Notes for owner
- `upload/captures/cmwr0r8tz…txt` is a live "probe" row (DOCUMENT/NEW, sender Ibrahem) — remove via UI/API if unwanted.
- perf-ceilings (docs/PERFORMANCE.md §5) awaits your sign-off; g-security + g-release-approval remain the human gates.
