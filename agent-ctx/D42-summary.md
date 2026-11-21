# D42 — Restore drill + binary file storage + performance baseline

Lead ran the restore rehearsal (needs live-server control); Agent A shipped perf baseline + ceilings; Agent B shipped int-file-storage (lead restarted server for fresh Prisma client + ran its E2E).

## Shipped
- **docs-runbook COMPLETE_VERIFIED** — full stop→swap→boot drill executed (snapshot 20ms → swap → boot → health ok ~22s → counts exact 2/12/3/18/29; rollback copy kept). RUNBOOK.md §3 → ALL STEPS VERIFIED.
- **int-file-storage COMPLETE_VERIFIED** — DOCUMENT/VOICE originals persisted (additive schema, traversal-safe storage, best-effort policy, no orphans, owner-only retrieval with indistinguishable 404s, DELETE unlinks, bilingual download row); 10 new API E2E (36/36 total) + browser upload→download byte-exact. e2e-cleanup now unlinks files too (lead fix).
- **perf-baseline COMPLETE_VERIFIED** — docs/PERFORMANCE.md + scripts/perf-baseline.ts; p95s 15-35ms; matching 0.3-0.5ms @ 11 opps.
- **perf-ceilings IN_PROGRESS** — code-evidenced ceilings + trigger table; owner sign-off open.

## Ops notes
- One server restart post-Agent-B (stale Prisma client, expected + planned).
- Drill + restart both left zero residue; PW- capture + file cleaned.

## Verification
Probes 17/17 PASS; milestones 32/44 COMPLETE_VERIFIED; gates 7/11; tsc 0; lint clean; unit 236/236; API E2E 36/36; browser 8/8.
