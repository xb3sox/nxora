# Task 1 — Agent A (D42 group) — perf-baseline + perf-ceilings

Task ID: 1 · Agent: A · Date: 2026-11-21 · Repo: /home/z/my-project (branch main)
Milestones: `perf-baseline` (Performance baseline measurements) + `perf-ceilings` (Scale ceilings documented) — both were status UNKNOWN before this task.

## Files created / touched (nothing else was modified)

| File | Action |
|---|---|
| `scripts/perf-baseline.ts` | NEW — repeatable, read-only measurement script (`bun scripts/perf-baseline.ts`) |
| `docs/PERFORMANCE.md` | NEW — baseline record + scale ceilings (owns both milestones' content) |
| `docs/ARCHITECTURE.md` | PATCHED (it existed) — added link in the header doc list + new "## 14. Performance & scale ceilings" pointer section (lines 139–148). No other sections touched. |
| `agent-ctx/1-a-perf-baseline.md` | this record |

NOT touched: everything under `src/`, `prisma/`, `tests/`, `package.json`, `.github/`, other docs. No `db:push`/`db:reset`, no `next dev`, no `next build`, no restart of the running dev server. No AI endpoints called. Two sign-ins total (one per script run; budget 10/5 min). No mutations beyond the sanctioned sign-in session/audit rows and the app's own per-request rate-limit counter rows.

## What was measured (recorded run 2026-11-21T22:30Z; warm-up run 22:28Z discarded for numbers)

- Runtime: bun 1.3.14 (node-compat 24.3.0), linux/x64, Xeon x2. Server: `next dev` 16.1.5, uptime 1440 s at start (warm). SQLite journal_mode=delete; `SELECT 1` = 1 ms.
- Dataset: 2 users, 14 companies, 29 contacts, 12 opportunities (11 visible to measured partner Ibrahem Darmosh), 14 inbox items, 3 deals, 10 tasks, 28 matches, 158 audit logs, 14 evidence.
- Method: N=40 sequential paced (250 ms) requests per API endpoint (client clock, full response); N=20 page TTFB (`redirect: 'manual'`, unauthenticated); warm-up pass (3/endpoint + 1/page) so dev-compile/JIT land outside measurement; matching timed in-process via the real `scoreOpposites` (`src/lib/matching.ts`) over data loaded exactly like `recomputeMatches` (`src/lib/match-service.ts`), pure-compute replica, 5 runs; scaling probe = in-memory clones 1x/10x/50x (no DB writes).

### API latency (p50 / p95 / max, ms; all 40/40 = 200, zero 429s)

| endpoint | p50 | p95 | max | cold | payload |
|---|---:|---:|---:|---:|---:|
| GET /api/dashboard | 19.8 | 34.7 | 63.5 | 20.9 | 42.9 KB |
| GET /api/inbox?limit=50 | 12.5 | 15.5 | 93.7 | 12.9 | 4.9 KB |
| GET /api/opportunities | 11.3 | 16.0 | 23.0 | 11.8 | 14.8 KB |
| GET /api/contacts | 13.4 | 16.4 | 22.2 | 13.9 | 19.2 KB |
| GET /api/search?q=Tariq | 14.7 | 17.0 | 25.9 | 14.1 | 2.9 KB |
| GET /api/audit?limit=50 | 12.6 | 16.4 | 34.8 | 11.9 | 17.3 KB |
| GET /api/health | 8.3 | 16.2 | 30.0 | 8.2 | 131 B |

Page TTFB: `/` 49.6/60.0/60.1 ms (145.2 KB), `/app` 26.0/40.1/46.3 ms (38.1 KB).
Cross-check: `dev.log` server render times agree (dashboard 16–21 ms; others 9–15 ms; health 4–8 ms) — client adds ~1–3 ms loopback/serialization.

### Matching engine + scaling

- Live: 11 opps -> 55 pairs -> 0.3–0.5 ms warm per full compute (run 1 of 5 = 2.4 ms JIT warmup); 23 qualifying (score >= 40).
- Probe (in-memory clones): 11 opps/55 pairs = 0.5 ms; 110/5,995 = 29.9 ms; 550/150,975 = 493 ms. Time is linear in pairs (µs/pair falls 8.3 -> 3.3 with warm JIT), i.e. quadratic in opportunities. Extrapolation at 3.3–5 µs/pair: 500 opps ≈ 0.4–0.6 s, 1,000 ≈ 1.7–2.5 s, 2,000 ≈ 7–10 s.
- Stability: warm-up run agreed within ~±10% p50 (dashboard 21.5, 50x probe 431 ms).

### Surprises worth knowing

1. `/api/dashboard` is coupled to an external process: `connectorHealthy()` (src/lib/connector-client.ts, 1.5 s timeout) runs inside every dashboard request. Connector is up (<1 ms today), but if it hangs, dashboard p95 degrades to ~1.5 s. Noted in PERFORMANCE.md section 4 — the only visible latency risk in the read path.
2. Every authenticated request WRITES to SQLite before reading (rate-limit counter upsert in `requireUser`) — single-writer contention explains the isolated max outliers (inbox 93.7 ms vs p95 15.5). Recorded as a ceiling fact, not a defect.
3. Only 11 of 12 opportunities are visible to partner 1 (one is partner 2's PRIVATE row) — the "12-opportunity dataset" is 11 pairs-visible for the measured user; the 12th belongs to the other partner's recompute scope.

## Ceilings summary (full detail + trigger table in docs/PERFORMANCE.md section 5)

- **Matching O(n²), uncapped compute, capped persistence**: `recomputeMatches` (`src/lib/match-service.ts` lines 32–45) scores every pair, runs synchronously inside POST/PATCH `/api/opportunities*` and POST `/api/matches`; `MAX_PERSISTED=40` caps upserts only; prune loads all SUGGESTED rows (line 55). Trigger: >500 opps -> ~0.5 s per mutation.
- **Search = in-JS filtering over fixed take-windows**: `/api/search` (take 50/30/20) silently misses older rows beyond the caps — correctness cliff; list endpoints (`/api/opportunities`, `/api/contacts`) instead load full tables per request. Triggers: search caps; >5k rows in contacts/opportunities.
- **SQLite single-writer, delete journal mode, write-on-every-read-path** (rate-limit upsert via `requireUser`/`src/lib/rate-limit.ts`). Trigger: sustained p95 > 200 ms or heavy webhook bursts -> WAL, then Postgres.
- **SSE bus in-process by design (D34)**: `src/lib/events-bus.ts` globalThis EventEmitter — a second app instance breaks live refresh; recorded boundary in DECISIONS D34 ("Redis pub/sub swap").
- **Capture originals on local disk, outside the backup drill**: `src/lib/capture-files.ts` stores under `upload/captures/`; `scripts/backup.ts` snapshots only the SQLite file. Trigger: >10 GB total or >25 MB singles -> object storage.

Acceptable ceiling (recorded): two-partner scale, dataset sizes like today's — every measured margin is 1–2 orders of magnitude below the first trigger.

## Facts for Mission Control (lead)

- **What was measured**: 7 API endpoints (N=40 paced), 2 page TTFBs (N=20), in-process matching compute (5 runs) + 1x/10x/50x scaling probe; zero mutations, zero AI endpoints, zero 429s, server never restarted (uptime before/after: 1337 s -> 1440 s at run starts).
- **Where recorded**: `docs/PERFORMANCE.md` (sections 1–6: methodology, tables, interpretation, ceilings + trigger table, caveats). Pointer added to `docs/ARCHITECTURE.md` (header link + new section 14).
- **Re-measure command**: `bun scripts/perf-baseline.ts` (one sign-in per run; ≤8 runs per 5 min window; env overrides documented in the script header and PERFORMANCE.md section 1).
- **Milestone status suggestion**: `perf-baseline` — the measurement now exists (IMPLEMENTED_UNVERIFIED-grade evidence: POC_RUN style, script + doc + verbatim numbers); `perf-ceilings` — analysis recorded with code references (DOC/CODE_INSPECTION grade). I did NOT touch McTask/McEvidence rows (read-only constraint) — the lead decides whether to record evidence/flip statuses.

## Validation

- `bunx tsc --noEmit` -> 0 errors (after adding scripts/perf-baseline.ts).
- `bun run lint` -> clean (no output).
- Script ran twice end-to-end (warm-up + recorded); both completed with all-200s; exit code 0.
