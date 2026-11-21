# D41 — Browser E2E + dashboard close-out + dep scanning + runbook

Group executed with expert agents (Agent A full-stack; Agent B full-stack, timed out mid-run — lead completed + verified its deliverables).

## Shipped
- **qa-e2e COMPLETE_VERIFIED** — Playwright: playwright.config.ts (chromium, 1 worker, retries:0) + tests/browser/ 6 specs / 8 tests: sign-in gate (single-language tagline, empty-submit inert, wrong-code inline error, success), 9-view sweep zero console errors, EN↔AR RTL toggle, Quick Capture → Inbox row (self-cleaning), API-created data surfaces then disappears after cleanup, 390×844 no-overflow. Green ×2 consecutive (20.4s/38.2s). Zero PW- residue; e2e-cleanup extended additively. CI browser-e2e lane authored. AI-dependent chain stays API-covered by design (streaming = flaky).
- **feat-dashboard COMPLETE_VERIFIED** — per-deal currency confirmed (byCurrency; no hardcoded SAR in dashboard path) + reactive TopBar view title (EN/AR font-arabic; hidden <md where MobileNav owns context; truncates; browser-verified Command Center→Inbox→Settings, rtl الإعدادات).
- **sec-scanning IN_PROGRESS** — CI deps-audit lane (advisory) + SECURITY.md §13 triage: full 90 vulns (4 crit), prod 83; next <16.2.5 + sharp <0.35 deferred to owner (no middleware/Server Actions/use-cache; QR unoptimized); shadcn CLI → devDependencies recommended.
- **docs-runbook IN_PROGRESS** — docs/RUNBOOK.md (deploy/backup VERIFIED drill 23ms integrity ok/restore+incident rehearsal-marked/log rotation). Restore rehearsal + log-rotation mechanism remain.

## Ops notes
- next-server was OOM-killed during the double browser run (chromium + dev + tests); dev server restarted, all suites re-verified green after.
- Sign-in rate-limit buckets cleared once (test runs consumed the 10/5min budget).

## Verification
MC verify 17/17 probes PASS; 4 promotions (sec-hygiene, ops-backups, ops-restore-drill, ops-monitoring); milestones 29/44 COMPLETE_VERIFIED; gates 7/11 PASS; verification 49% → 68%; tsc 0 errors; lint clean; browser-verified EN/AR + 390px.
