# NEXORA — Performance baseline & scale ceilings

First recorded baseline: **2026-11-21** (dev sandbox). Owns Mission Control milestones
`perf-baseline` and `perf-ceilings`. Architecture overview: [ARCHITECTURE.md](ARCHITECTURE.md).
Scope guard: these numbers describe the **two-partner dev deployment as built** — they are
not a claim about any other scale.

## 1. How to re-measure (one command)

```bash
bun scripts/perf-baseline.ts
```

The script is read-only against app data (it never mutates business records; the only
writes it causes are the sanctioned sign-in session + audit row and the app's own
per-request rate-limit counter rows). It signs in **once** per run (budget: 10 sign-ins /
5 min / IP — do not run more than ~8 times inside 5 minutes) and reuses the returned
token via the `x-nexora-session` header. Requests are paced at 250 ms between starts,
which keeps every 60 s window under ~240 requests — safely inside the 300 req/min/user
budget enforced by `requireUser` (`src/lib/session.ts`, `src/lib/rate-limit.ts`).
Overridables via env: `NEXORA_PERF_BASE`, `NEXORA_PERF_N` (40), `NEXORA_PERF_PAGE_N` (20),
`NEXORA_PERF_PACE` (250), `NEXORA_PERF_SEARCH_TERM` ("Tariq"), `NEXORA_PERF_ACCESS_CODE` ("nexora").

## 2. Methodology

- **Where**: this sandbox, `next dev` on port 3000 (the runtime this deployment actually
  uses), measured from a local `bun` client over loopback HTTP. Server was warm: uptime
  1440 s at measurement start; the script runs a warm-up pass (3 requests per API
  endpoint + 1 per page) before measuring so Next's on-demand route compilation and JIT
  warmup land outside the measured window. The first warm-up hit is reported as the
  "cold" column.
- **How many**: N=40 sequential requests per API endpoint, N=20 per page TTFB,
  250 ms pacing. Latency = full response received (headers + body), client-side clock.
  Page TTFB = time to response start (headers), fetched with `redirect: 'manual'`,
  unauthenticated (`/` marketing, `/app` renders the client shell with a client-side
  sign-in gate).
- **Matching**: `scripts/perf-baseline.ts` imports the real engine (`src/lib/matching.ts`,
  `scoreOpposites`), loads opportunities exactly the way `recomputeMatches` does
  (`src/lib/match-service.ts`: owner-or-shared `findMany` + `canSee` visibility filter,
  read-only), then times a pure-compute replica of recompute's compute stage (pair loop +
  threshold + `JSON.stringify` + sort) 5 times. No mutating route is called; nothing is
  persisted. The scaling probe clones the loaded records in memory (objects only, zero
  DB writes) at 1x / 10x / 50x.
- **Cross-check**: server-side timings from `dev.log` (`next dev` prints per-request
  "render" ms) over the same window — client-observed numbers minus ~1–3 ms of loopback
  transport/serialization should match them (they do; see 3.4).

## 3. Recorded baseline — 2026-11-21

### 3.1 Environment & dataset

| Field | Value |
|---|---|
| Date | 2026-11-21T22:30Z |
| Runtime | bun 1.3.14 (node-compat 24.3.0), linux/x64, Intel Xeon x2 cores |
| Server | `next dev` 16.1.5, port 3000, uptime 1440 s at start (warm) |
| DB | SQLite (`db/custom.db`), journal_mode=delete, `SELECT 1` = 1 ms (via /api/health) |
| Dataset | 2 users, 14 companies, 29 contacts, **12 opportunities** (11 visible to the measured partner), 14 inbox items, 3 deals, 10 tasks, 28 matches, 158 audit logs, 14 evidence rows |
| Signed in as | Ibrahem Darmosh (partner 1) — 9 shared + 2 own opportunities visible |

### 3.2 API latency (N=40 each, ms to full response, client clock)

| Endpoint | p50 | p95 | max | cold (first warm-up hit) | payload |
|---|---:|---:|---:|---:|---:|
| GET /api/dashboard | 19.8 | 34.7 | 63.5 | 20.9 | 42.9 KB |
| GET /api/inbox?limit=50 | 12.5 | 15.5 | 93.7 | 12.9 | 4.9 KB |
| GET /api/opportunities | 11.3 | 16.0 | 23.0 | 11.8 | 14.8 KB |
| GET /api/contacts | 13.4 | 16.4 | 22.2 | 13.9 | 19.2 KB |
| GET /api/search?q=Tariq | 14.7 | 17.0 | 25.9 | 14.1 | 2.9 KB |
| GET /api/audit?limit=50 | 12.6 | 16.4 | 34.8 | 11.9 | 17.3 KB |
| GET /api/health (unauth) | 8.3 | 16.2 | 30.0 | 8.2 | 131 B |

All 40/40 requests per endpoint returned 200 (no 429s — the pacing held the budget).

### 3.3 Page TTFB (N=20 each, unauthenticated, redirect: 'manual')

| Path | p50 | p95 | max | cold | payload |
|---|---:|---:|---:|---:|---:|
| `/` (marketing) | 49.6 | 60.0 | 60.1 | 83.1 | 145.2 KB |
| `/app` (workspace shell) | 26.0 | 40.1 | 46.3 | 27.8 | 38.1 KB |

### 3.4 Cross-check (server-side, same window)

`dev.log` per-request server times: dashboard 16–21 ms; inbox / opportunities /
contacts / audit 9–15 ms; health 4–8 ms; `/app` render 19–43 ms. Client-observed p50
minus server render ≈ 1–3 ms of loopback transport + serialization — the two views agree,
so the numbers above are transport-inclusive but not transport-dominated.

### 3.5 Matching engine — in-process, read-only

Live dataset: **11 opportunities -> 55 pairs**, 5 runs of the pure-compute stage
(replica of `recomputeMatches` compute; no persistence):

```
per-run ms: 2.4, 0.9, 0.5, 0.4, 0.3   (mean 0.9 ms; run 1 is in-process JIT warmup)
qualifying pairs (score >= 40): 23 of 55
```

For context, the full live `recomputeMatches` additionally prunes stale SUGGESTED rows
and upserts at most `MAX_PERSISTED = 40` rows (`src/lib/match-service.ts`) — persistence
is bounded, compute is not (see 5.1).

### 3.6 Matching scaling probe (in-memory clones, no DB writes)

| Scale | Opportunities | Pairs (n(n-1)/2) | Compute ms | µs/pair | vs 1x | Qualifying |
|---|---:|---:|---:|---:|---:|---:|
| 1x | 11 | 55 | 0.5 | 8.3 | 1.0 | 23 |
| 10x | 110 | 5,995 | 29.9 | 5.0 | 65.6 | 2,345 |
| 50x | 550 | 150,975 | 493 | 3.3 | 1,080 | 58,725 |

Reading: **time is linear in pair count, i.e. quadratic in opportunities.** µs/pair
*falls* as the dataset grows (8.3 -> 3.3) because the probe is JIT-warm and cache-warm
at scale — so the honest per-pair constant for extrapolation is the warm 3–5 µs.
The qualifying fraction is stable (~39% of pairs), so the extrapolation below holds
structurally for datasets with today's category mix:

| Opportunities | Pairs | Extrapolated compute (3.3–5 µs/pair) |
|---:|---:|---:|
| 200 | 19,900 | ~70–100 ms |
| 500 | 124,750 | ~0.4–0.6 s |
| 1,000 | 499,500 | ~1.7–2.5 s |
| 2,000 | 1,999,000 | ~7–10 s |

Stability: a warm-up run 2 minutes earlier agreed within ~±10% on p50 (dashboard 21.5,
opportunities 13.4, 50x probe 431 ms) — run-to-run noise on this host is real but small.

## 4. Interpretation

- **Fast (comfortable margin)**: every measured endpoint at p50 <= 20 ms and p95 <= 35 ms;
  page TTFB <= 50 ms p50. At two-partner scale nothing is remotely close to a latency
  problem. `GET /api/health` (unauthenticated, one `SELECT 1`) at ~8 ms p50 is the floor
  of the dev-server pipeline; the gap between that floor and the data endpoints is small.
- **Heaviest endpoint**: `/api/dashboard` (p50 ~20 ms, 42.9 KB) — it runs 7 parallel DB
  queries, hydrates matches, computes commissions from the ledger, and probes the
  connector service (`connectorHealthy()`, `src/lib/connector-client.ts`, 1.5 s timeout).
  Today the connector answers in < 1 ms, but this is the one endpoint whose latency is
  coupled to an **external process**: if the connector service hangs, dashboard p95
  degrades to ~1.5 s. That coupling — not DB cost — is the only visible latency risk.
- **Outliers, not patterns**: single-request max spikes (inbox 93.7 ms, dashboard 63.5 ms)
  with clean p95s are host noise / brief SQLite write-lock waits (every authenticated
  request also writes a rate-limit counter row — see 5.3).
- **Borderline**: nothing at current scale. The next section is where the honest limits
  live.

## 5. Scale ceilings (milestone `perf-ceilings`)

These are the recorded, code-backed boundaries of the current architecture. They are
**accepted for this deployment's scale** (two partners, dataset sizes like today's) and
are not defects; they are the trigger map for re-architecture if usage grows.

### 5.1 Matching engine — O(n^2) compute on the mutation path, uncapped

- `src/lib/match-service.ts` `recomputeMatches()` scores **every pair** of visible
  opportunities (`for i… for j=i+1… scoreOpposites(...)`, lines 32–45) — O(n^2) in
  opportunities, ~3–5 µs/pair measured warm. There is **no cap on the compute**.
  `MAX_PERSISTED = 40` (line 22) caps only how many rows are upserted, and the comment
  there already names the trade-off.
- It runs **synchronously inside mutations**: `POST /api/opportunities` (route line 69),
  `PATCH /api/opportunities/[id]` (line 66), and `POST /api/matches` (line 27) all
  `await recomputeMatches(...)`. Every opportunity write pays the full recompute.
- The stale-prune step loads **all** SUGGESTED match rows (`db.match.findMany({ where:
  { status: 'SUGGESTED' } })`, line 55) then filters in JS — O(existing suggested rows)
  per recompute.
- Measured: 11 opps = 55 pairs ≈ 0.3–0.5 ms (negligible). Probe: 550 opps ≈ 0.5 s;
  extrapolated 1,000 opps ≈ 2 s, 2,000 ≈ 8 s — per mutation.

### 5.2 Search — in-JS filtering and hard take-windows

- `src/app/api/search/route.ts` fetches fixed windows from SQLite (contacts `take: 50`,
  opportunities `take: 30`, companies/deals/tasks/inbox `take: 20`, lines 18–39) and
  then filters those windows **in JavaScript** (`String.toLowerCase().includes`, lines
  42–47). Two consequences at scale: (a) the DB ships rows that are then discarded —
  cheap today, wasteful later; (b) beyond the take caps, matching rows are **silently
  never searched** — a correctness cliff (search would miss older contacts/opportunities),
  not just a slowdown.
- The list endpoints are the opposite shape: `GET /api/opportunities`
  (`src/app/api/opportunities/route.ts` lines 18–33) and `GET /api/contacts`
  (`src/app/api/contacts/route.ts` lines 19–35) do **full-table** `findMany` (no `take`)
  and filter `q` in JS — O(table size) rows deserialized per request, payload grows with
  the table. Fine at 12/29 rows; at 5,000+ this is the first thing to move into SQL.

### 5.3 SQLite single-writer, with a write on every read path

- One SQLite file (`db/custom.db`), journal_mode=**delete** (measured via PRAGMA,
  2026-11-21), single writer by design; `docs/ARCHITECTURE.md` §13 and DECISIONS D34/M5
  record single-node as an accepted boundary.
- Every authenticated request **writes** to the same database before doing its read:
  `requireUser` -> `consumeRateLimit` (`src/lib/session.ts` line 186,
  `src/lib/rate-limit.ts`) performs an `INSERT … ON CONFLICT DO UPDATE` on
  `RateLimitBucket`. Read traffic therefore also contends for the single write lock
  (briefly — this is the likely source of the occasional max-outliers in 3.2).
- Write throughput ceiling on this host is unmeasured (out of scope — no mutation
  benchmarks were run), but the design margin is the recorded budget shape: 2 users at
  ~30 req/min steady-state vs a 300 req/min/user cap, plus webhook bursts allowed at
  600/min/IP into the same single writer.

### 5.4 SSE refresh bus — single instance by design

- `src/lib/events-bus.ts` is a globalThis-cached in-process `EventEmitter` (lines 45–55);
  `GET /api/events` (SSE) subscribes within the one process. DECISIONS D34 records the
  boundary verbatim: "the bus is per-process — a multi-instance deployment would need a
  Redis pub/sub swap". The same holds for the in-process error ring buffer
  (`src/lib/error-track.ts`) and connector state helpers.
- Consequence: the app cannot be horizontally scaled or run blue-green behind a load
  balancer without losing live refresh (and 120 s safety polls would mask it as "slow",
  not broken). Sticky sessions alone are not enough — the publisher and the subscriber
  must be the same process.

### 5.5 Capture originals on local disk

- `src/lib/capture-files.ts` stores upload originals under `upload/captures/` on the
  server's local disk (`capturesRoot()`, lines 30–33), best-effort, no quota, no
  dedup. Retrieval reads the whole file into memory (`readCaptureFile`, line 119).
- The backup drill (`scripts/backup.ts`) snapshots **only the SQLite file**
  (`VACUUM INTO`) — `upload/` is **not** covered: a volume loss loses capture
  originals (the extracted text/evidence in the DB survives; the design comment in
  capture-files.ts already ranks originals as "a retrieval convenience on top").

### 5.6 Acceptable ceiling and trigger points

**Acceptable ceiling (as built and measured):** two partners, dataset sizes like today's
— tens of opportunities and contacts, < 100 inbox items, hundreds of audit rows, one app
instance, one connector instance, local disk for capture originals. At that scale every
measured margin is 1–2 orders of magnitude below any trigger below.

| Trigger signal | Threshold (basis) | Re-architecture action |
|---|---|---|
| Opportunities > ~500 | synchronous recompute ~0.4–0.6 s per opportunity mutation (3.6 probe: 150,975 pairs = 493 ms) | move matching off the mutation path (queue/background recompute) or pre-filter candidate pairs by category before scoring |
| Opportunities > ~1,000 | ~2 s per recompute; prune scans all SUGGESTED rows (5.1) | incremental scoring / category index / match storage culling |
| Contacts or opportunities > ~5,000 | `/api/contacts` + `/api/opportunities` deserialize the full table per request (5.2) | push `q`/status/category filters into SQL `WHERE` |
| Search completeness | contacts > 50, opportunities > 30, inbox/deals/tasks/companies > 20 — `/api/search` take-windows silently skip older rows (5.2) | SQL `LIKE` / SQLite FTS5 |
| Inbox > ~100k rows | whole-inbox `groupBy` + counts on every `/api/inbox` load (`src/app/api/inbox/route.ts` lines 46–58) | maintained counters |
| Sustained mutation load or latency | sustained API p95 > ~200 ms or heavy webhook ingestion bursts into the single writer (5.3) | WAL mode, batch rate-limit writes, then Postgres |
| Second app instance (ever) | in-process SSE bus + caches break across processes (5.4, D34) | Redis pub/sub + sticky SSE or a push protocol change |
| Upload volume > ~10 GB total or single captures > ~25 MB | local disk, no quota, not in the backup drill, full-file reads into memory (5.5) | object storage + streaming retrieval; include in backup/restore drill |

## 6. Caveats (inherent to this baseline)

- Single-instance `next dev` server: on-demand route compilation and dev-mode overhead
  are included (the "cold" column shows the compile spike). A production build is
  expected to be faster and steadier; these numbers are the ceiling of what dev offers.
- JIT warmup: visible in the matching runs (2.4 -> 0.3 ms within five runs) and in the
  cold columns; p50/p95 are warm-ish but not perfectly steady at N=40.
- Sandbox host noise: shared/virtualized CPU; two runs minutes apart agreed within
  ~±10% on p50, but single-request outliers (e.g. inbox 93.7 ms max vs 15.5 p95) are
  real and not reproducible on demand.
- Sequential single-client requests measure single-user latency, not concurrent
  throughput; no load/concurrency test was run (mutation endpoints were deliberately
  not exercised — this baseline is read-only by design).
- Matching timings are in-process compute only; the live `recomputeMatches` adds the
  prune + upsert writes (bounded by `MAX_PERSISTED = 40`).
