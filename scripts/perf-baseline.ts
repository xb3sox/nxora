/**
 * NEXORA performance baseline — repeatable measurement script.
 *
 * Run:          bun scripts/perf-baseline.ts
 * Overridables: NEXORA_PERF_BASE        (default http://localhost:3000)
 *               NEXORA_PERF_N           (default 40 — samples per API endpoint)
 *               NEXORA_PERF_PAGE_N      (default 20 — samples per page TTFB)
 *               NEXORA_PERF_PACE        (default 250 — minimum ms between request starts)
 *               NEXORA_PERF_SEARCH_TERM (default "Tariq" — a seeded SHARED contact)
 *               NEXORA_PERF_ACCESS_CODE (default "nexora" — dev partner access code)
 *
 * What it does (READ-ONLY against app data — no mutations, no AI endpoints):
 *   1. Environment context: runtime versions, server uptime via GET /api/health,
 *      dataset sizes via direct read-only Prisma counts.
 *   2. Signs in ONCE (POST /api/session) and reuses the returned token via the
 *      x-nexora-session header for every authenticated call. Sign-in budget is
 *      10 attempts / 5 min / IP — this script consumes exactly ONE per run.
 *   3. Warm-up pass (3 requests per API endpoint) so Next dev on-demand
 *      compilation and JIT warmup land OUTSIDE the measured window. The first
 *      warm-up hit per endpoint is reported as the "cold" column.
 *   4. Measured pass: p50/p95/max per endpoint, N samples each, sequential,
 *      paced (default 250 ms between request starts -> at most ~240 req/min,
 *      safely under the 300 req/min/user budget in src/lib/rate-limit.ts).
 *      Latency = full response received (headers + body), client-side clock.
 *   5. Page load: time-to-first-byte for / (marketing) and /app
 *      (unauthenticated), fetched with redirect:'manual'.
 *   6. Matching engine, in-process: loads opportunities exactly the way
 *      src/lib/match-service.ts recomputeMatches() does (read-only findMany +
 *      visibility filter over the two-partner org), then times a pure-compute
 *      replica of its compute stage (pair scoring + threshold + JSON.stringify
 *      + sort — NO database writes, NO route calls) N=5 times over the live
 *      dataset.
 *   7. Synthetic scaling probe: clones the loaded opportunity objects x10 and
 *      x50 IN MEMORY (objects only, zero DB writes) and re-times the same
 *      compute stage — shows how matching cost grows with opportunity count.
 *
 * Honest caveats (printed at the end of every run):
 *   - single-instance `next dev` server: on-demand route compilation and
 *     dev-mode overhead are included; a production build is expected faster;
 *   - JIT warmup: mitigated by the warm-up pass, but early samples still skew;
 *   - sandbox host noise: shared/virtualized CPU, run-to-run variance is real;
 *   - sequential single-client requests measure single-user latency, not
 *     concurrent throughput.
 */

import { existsSync } from 'node:fs'
import { cpus } from 'node:os'
import path from 'node:path'
import { PrismaClient } from '@prisma/client'
import { scoreOpposites } from '@/lib/matching'

/* ------------------------------------------------------------------ config */

const BASE = process.env.NEXORA_PERF_BASE ?? 'http://localhost:3000'
const N = Number(process.env.NEXORA_PERF_N ?? 40)
const PAGE_N = Number(process.env.NEXORA_PERF_PAGE_N ?? 20)
const PACE_MS = Number(process.env.NEXORA_PERF_PACE ?? 250)
const SEARCH_TERM = process.env.NEXORA_PERF_SEARCH_TERM ?? 'Tariq'
const ACCESS_CODE = process.env.NEXORA_PERF_ACCESS_CODE ?? 'nexora'
const WARMUP_PER_ENDPOINT = 3
const MATCH_RUNS = 5
const SCALE_FACTORS = [1, 10, 50]

/** Mirrors SUGGESTION_THRESHOLD in src/lib/match-service.ts. */
const SUGGESTION_THRESHOLD = 40

interface EndpointSpec {
  label: string
  path: string
  auth: boolean
}

const API_ENDPOINTS: EndpointSpec[] = [
  { label: 'GET /api/dashboard', path: '/api/dashboard', auth: true },
  { label: 'GET /api/inbox?limit=50', path: '/api/inbox?limit=50', auth: true },
  { label: 'GET /api/opportunities', path: '/api/opportunities', auth: true },
  { label: 'GET /api/contacts', path: '/api/contacts', auth: true },
  { label: `GET /api/search?q=${SEARCH_TERM}`, path: `/api/search?q=${encodeURIComponent(SEARCH_TERM)}`, auth: true },
  { label: 'GET /api/audit?limit=50', path: '/api/audit?limit=50', auth: true },
  { label: 'GET /api/health', path: '/api/health', auth: false },
]

/* ----------------------------------------------------------------- helpers */

interface Sample {
  status: number
  ttfbMs: number
  totalMs: number
  bytes: number
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms))
}

/** Nearest-rank percentile over an unsorted array. */
function pct(values: number[], p: number): number {
  if (values.length === 0) return NaN
  const sorted = [...values].sort((a, b) => a - b)
  const rank = Math.max(1, Math.ceil((p / 100) * sorted.length))
  return sorted[Math.min(sorted.length - 1, rank - 1)]
}

function fmt(ms: number): string {
  if (!Number.isFinite(ms)) return 'n/a'
  return ms >= 100 ? ms.toFixed(0) : ms.toFixed(1)
}

/** Run an async action, ensuring at least `minIntervalMs` elapses before it
 * returns, so successive request STARTS are never closer than the pace. */
async function paced<T>(minIntervalMs: number, fn: () => Promise<T>): Promise<T> {
  const t0 = performance.now()
  const result = await fn()
  const remaining = minIntervalMs - (performance.now() - t0)
  if (remaining > 0) await sleep(remaining)
  return result
}

async function requestOnce(
  url: string,
  token: string | null,
  redirect: RequestRedirect = 'follow',
): Promise<Sample> {
  const headers: Record<string, string> = {}
  if (token) headers['x-nexora-session'] = token
  const t0 = performance.now()
  const res = await fetch(url, { headers, redirect, cache: 'no-store' })
  const ttfbMs = performance.now() - t0
  const body = await res.arrayBuffer()
  const totalMs = performance.now() - t0
  return { status: res.status, ttfbMs, totalMs, bytes: body.byteLength }
}

/** The Bun global, accessed without requiring its ambient types. */
function bunRuntime(): { version: string } | null {
  const g = globalThis as { Bun?: { version: string } }
  return g.Bun ?? null
}

/* ------------------------------------------------- matching compute replica */

type OppRecord = Record<string, unknown>

/**
 * Pure-compute replica of the compute stage of recomputeMatches()
 * (src/lib/match-service.ts): the O(n^2) pair loop + suggestion threshold +
 * JSON.stringify + descending sort. Deliberately does NOT touch the database —
 * this isolates the matching computation from persistence cost.
 */
function computeMatchesPure(opps: OppRecord[]): number {
  const results: Array<{ aId: string; bId: string; score: number; reasons: string; missing: string }> = []
  for (let i = 0; i < opps.length; i++) {
    for (let j = i + 1; j < opps.length; j++) {
      const { score, reasons, missing } = scoreOpposites(opps[i], opps[j])
      if (score >= SUGGESTION_THRESHOLD) {
        results.push({
          aId: String(opps[i].id),
          bId: String(opps[j].id),
          score,
          reasons: JSON.stringify(reasons),
          missing: JSON.stringify(missing),
        })
      }
    }
  }
  results.sort((x, y) => y.score - x.score)
  return results.length
}

/** In-memory clone of a record list (objects only — never persisted). */
function cloneTimes(src: OppRecord[], factor: number): OppRecord[] {
  const out: OppRecord[] = []
  for (let k = 0; k < factor; k++) {
    for (const o of src) out.push({ ...o })
  }
  return out
}

/* ------------------------------------------------------------------- main */

async function main(): Promise<number> {
  const bun = bunRuntime()
  const stamp = new Date().toISOString()
  console.log('=== NEXORA performance baseline ===')
  console.log(`date: ${stamp}`)
  console.log(
    `runtime: ${bun ? `bun ${bun.version}` : `node ${process.versions.node}`} | ` +
      `node-compat ${process.versions.node} | ${process.platform}/${process.arch} | ` +
      `${cpus()[0]?.model ?? 'unknown CPU'} x${cpus().length}`,
  )
  console.log(`target: ${BASE} | samples: ${N}/endpoint, ${PAGE_N}/page | pace: ${PACE_MS} ms between request starts`)

  /* -- 1. health / uptime ------------------------------------------------ */
  const healthT0 = performance.now()
  const healthRes = await fetch(`${BASE}/api/health`, { cache: 'no-store' })
  const healthMs = performance.now() - healthT0
  if (healthRes.status !== 200) {
    console.error(`FATAL: GET /api/health returned ${healthRes.status} — is the dev server up?`)
    return 1
  }
  const healthBody = (await healthRes.json()) as {
    uptimeSeconds?: number
    db?: { latencyMs?: number }
  }
  console.log(
    `server: healthy, uptime ${healthBody.uptimeSeconds ?? '?'}s (warm if >> 0), ` +
      `db check ${healthBody.db?.latencyMs ?? '?'} ms (GET /api/health: ${fmt(healthMs)} ms)`,
  )

  /* -- 2. sign in ONCE ---------------------------------------------------- */
  const rosterRes = await fetch(`${BASE}/api/session`, { cache: 'no-store' })
  const roster = (await rosterRes.json()) as { partners?: Array<{ id: string; name: string }> }
  const partner = roster.partners?.[0]
  if (!partner) {
    console.error('FATAL: no partners in roster — is the database seeded?')
    return 1
  }
  const signin = await fetch(`${BASE}/api/session`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ userId: partner.id, code: ACCESS_CODE }),
    cache: 'no-store',
  })
  if (signin.status !== 200) {
    console.error(`FATAL: POST /api/session returned ${signin.status} — sign-in budget is 10 attempts / 5 min / IP.`)
    return 1
  }
  const { token } = (await signin.json()) as { token: string }
  console.log(`signed in once as: ${partner.name} (token reused via x-nexora-session for all authenticated calls)`)

  /* -- 3. dataset sizes + matching inputs (read-only, direct Prisma) ------ */
  const db = new PrismaClient({
    ...(process.env.DATABASE_URL
      ? {}
      : existsSync(path.join(process.cwd(), 'db', 'custom.db'))
        ? { datasources: { db: { url: `file:${path.join(process.cwd(), 'db', 'custom.db')}` } } }
        : {}),
  })
  const [counts, allUsers, oppRows] = await Promise.all([
    (async () => ({
      users: await db.user.count(),
      companies: await db.company.count(),
      contacts: await db.contact.count(),
      opportunities: await db.opportunity.count(),
      inboxItems: await db.inboxItem.count(),
      deals: await db.deal.count(),
      tasks: await db.task.count(),
      matches: await db.match.count(),
      auditLogs: await db.auditLog.count(),
      evidence: await db.evidence.count(),
    }))(),
    db.user.findMany({ select: { id: true } }),
    // Load opportunities EXACTLY the way recomputeMatches() does (match-service.ts):
    // owner-or-shared findMany with owner+contact includes, then canSee() filter.
    db.opportunity.findMany({
      where: { OR: [{ ownerId: partner.id }, { visibility: 'SHARED' }] },
      include: { owner: { select: { id: true, name: true, hue: true } }, contact: { select: { id: true, name: true } } },
    }),
  ])
  const partnerIds = new Set(allUsers.map((u) => u.id))
  const canSee = (record: { ownerId: string; visibility: string }): boolean =>
    record.ownerId === partner.id || (record.visibility === 'SHARED' && partnerIds.has(partner.id))
  const opps: OppRecord[] = oppRows
    .filter((o) => canSee(o))
    .map((o) => o as unknown as OppRecord)
  await db.$disconnect()
  console.log(
    `dataset: ${counts.users} users, ${counts.companies} companies, ${counts.contacts} contacts, ` +
      `${counts.opportunities} opportunities, ${counts.inboxItems} inbox items, ${counts.deals} deals, ` +
      `${counts.tasks} tasks, ${counts.matches} matches, ${counts.auditLogs} audit logs, ${counts.evidence} evidence`,
  )
  const sharedCount = opps.filter((o) => o.visibility === 'SHARED').length
  console.log(
    `matching load: ${opps.length} opportunities visible to ${partner.name} ` +
      `(${sharedCount} shared, ${opps.length - sharedCount} own)`,
  )

  /* -- 4. warm-up pass ----------------------------------------------------- */
  const coldFirst = new Map<string, number>()
  for (const ep of API_ENDPOINTS) {
    for (let i = 0; i < WARMUP_PER_ENDPOINT; i++) {
      const sample = await paced(PACE_MS, () => requestOnce(`${BASE}${ep.path}`, ep.auth ? token : null))
      if (i === 0) coldFirst.set(ep.label, sample.totalMs)
      if (sample.status === 429) {
        console.error(`FATAL: 429 during warm-up on ${ep.label} — rate budget exhausted, wait 60s and re-run.`)
        return 1
      }
      if (sample.status >= 400) {
        console.error(`FATAL: ${sample.status} on ${ep.label} during warm-up — refusing to measure a broken endpoint.`)
        return 1
      }
    }
  }
  // Warm the pages once each so on-demand compilation is not measured below.
  for (const p of ['/', '/app']) {
    const sample = await requestOnce(`${BASE}${p}`, null, 'manual')
    coldFirst.set(p, sample.ttfbMs)
  }
  console.log(`warm-up: ${WARMUP_PER_ENDPOINT} req per API endpoint + 1 per page done (dev compile + JIT now outside the measured window)`)

  /* -- 5. measured API pass ------------------------------------------------ */
  console.log('')
  console.log(`API latency — N=${N} each, sequential, paced; ms to FULL response (client clock); "cold" = first warm-up hit`)
  console.log('endpoint'.padEnd(30) + 'p50'.padStart(8) + 'p95'.padStart(8) + 'max'.padStart(8) + 'cold'.padStart(8) + 'bytes'.padStart(9) + '  status')
  for (const ep of API_ENDPOINTS) {
    const samples: Sample[] = []
    for (let i = 0; i < N; i++) {
      samples.push(await paced(PACE_MS, () => requestOnce(`${BASE}${ep.path}`, ep.auth ? token : null)))
    }
    const totals = samples.map((s) => s.totalMs)
    const statuses = [...new Set(samples.map((s) => s.status))]
    const bytes = samples[samples.length - 1]?.bytes ?? 0
    console.log(
      ep.label.padEnd(30) +
        fmt(pct(totals, 50)).padStart(8) +
        fmt(pct(totals, 95)).padStart(8) +
        fmt(Math.max(...totals)).padStart(8) +
        fmt(coldFirst.get(ep.label) ?? NaN).padStart(8) +
        String(bytes).padStart(9) +
        `  ${statuses.join(',')}${statuses.length > 1 ? ' (MIXED!)' : ''}`,
    )
    const rejected = samples.filter((s) => s.status === 429)
    if (rejected.length > 0) {
      console.error(`  WARNING: ${rejected.length}/${N} requests on ${ep.label} were rate-limited (429) — numbers above are tainted; re-run when the budget is idle.`)
    }
  }

  /* -- 6. page TTFB -------------------------------------------------------- */
  console.log('')
  console.log(`Page TTFB — N=${PAGE_N} each, unauthenticated, redirect:'manual'; ms to response start (headers)`)
  console.log('path'.padEnd(10) + 'p50'.padStart(8) + 'p95'.padStart(8) + 'max'.padStart(8) + 'cold'.padStart(8) + 'bytes'.padStart(9) + '  status')
  for (const p of ['/', '/app']) {
    const samples: Sample[] = []
    for (let i = 0; i < PAGE_N; i++) {
      samples.push(await paced(PACE_MS, () => requestOnce(`${BASE}${p}`, null, 'manual')))
    }
    const ttfbs = samples.map((s) => s.ttfbMs)
    const statuses = [...new Set(samples.map((s) => s.status))]
    const bytes = samples[samples.length - 1]?.bytes ?? 0
    console.log(
      p.padEnd(10) +
        fmt(pct(ttfbs, 50)).padStart(8) +
        fmt(pct(ttfbs, 95)).padStart(8) +
        fmt(Math.max(...ttfbs)).padStart(8) +
        fmt(coldFirst.get(p) ?? NaN).padStart(8) +
        String(bytes).padStart(9) +
        `  ${statuses.join(',')}${statuses.length > 1 ? ' (MIXED!)' : ''}`,
    )
  }

  /* -- 7. matching engine, in-process -------------------------------------- */
  const pairs = (n: number): number => (n * (n - 1)) / 2
  console.log('')
  console.log(`Matching engine — in-process, read-only; pure-compute replica of recomputeMatches() compute stage`)
  console.log(`live dataset: ${opps.length} opportunities -> ${pairs(opps.length)} pairs; ${MATCH_RUNS} runs:`)
  const runMs: number[] = []
  let qualifying = 0
  for (let i = 0; i < MATCH_RUNS; i++) {
    const t0 = performance.now()
    qualifying = computeMatchesPure(opps)
    runMs.push(performance.now() - t0)
  }
  console.log(
    `  per-run ms: ${runMs.map((m) => fmt(m)).join(', ')} | qualifying pairs (score >= ${SUGGESTION_THRESHOLD}): ${qualifying}` +
      ` | mean ${fmt(runMs.reduce((a, b) => a + b, 0) / runMs.length)} ms`,
  )

  console.log('')
  console.log(`Matching scaling probe — in-memory clones (objects only, NO DB writes), same compute stage:`)
  console.log('scale'.padEnd(6) + 'opps'.padStart(6) + 'pairs'.padStart(9) + 'ms'.padStart(10) + 'us/pair'.padStart(9) + 'vs 1x'.padStart(9) + '  qualifying')
  let baseMs = NaN
  for (const factor of SCALE_FACTORS) {
    const scaled = cloneTimes(opps, factor)
    const t0 = performance.now()
    const q = computeMatchesPure(scaled)
    const ms = performance.now() - t0
    if (factor === 1) baseMs = ms
    console.log(
      `${factor}x`.padEnd(6) +
        String(scaled.length).padStart(6) +
        String(pairs(scaled.length)).padStart(9) +
        fmt(ms).padStart(10) +
        fmt((ms / pairs(scaled.length)) * 1000).padStart(9) +
        fmt(ms / baseMs).padStart(9) +
        `  ${q}`,
    )
  }
  console.log(`  (pairs grow n(n-1)/2 — time tracks pair count: quadratic in opportunities, linear in pairs)`)

  /* -- 8. honest caveats ---------------------------------------------------- */
  console.log('')
  console.log('Caveats (read these before quoting any number above):')
  console.log('  - single-instance `next dev` server: on-demand route compilation + dev-mode overhead included;')
  console.log('    a production build is expected to be faster and steadier.')
  console.log('  - JIT warmup: warm-up pass ran first, but p50/p95 still contain some warmup skew at N=40.')
  console.log('  - sandbox host noise: shared/virtualized CPU; expect run-to-run variance.')
  console.log('  - sequential single-client requests = single-user latency, NOT concurrent throughput.')
  console.log('  - matching timings are in-process compute only (no persistence): the live')
  console.log('    recomputeMatches() additionally prunes stale rows + upserts (bounded by MAX_PERSISTED=40).')
  console.log('=== end of baseline ===')
  return 0
}

main()
  .then((code) => process.exit(code))
  .catch((e) => {
    console.error('FATAL:', e)
    process.exit(1)
  })
