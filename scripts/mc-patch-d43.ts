/**
 * One-off D43 baseline patch — AI privacy automation, security hardening,
 * dependency upgrade (criticals → 0), gate/blocker reconciliation.
 * Mirrors the same changes into prisma/seed-mission-control.ts (kept in sync).
 *
 * Run: bun scripts/mc-patch-d43.ts
 */
import { db } from '@/lib/db'

const NOW = new Date()

async function main() {
  const product = await db.mcProduct.findFirst()
  if (!product) throw new Error('no MC product')

  const setMilestone = async (key: string, status: string, note?: string) => {
    const m = await db.mcMilestone.findUnique({ where: { key } })
    if (!m) { console.log('MISSING milestone', key); return }
    await db.mcMilestone.update({ where: { key }, data: { status, ...(note !== undefined ? { remainingWork: note } : {}) } })
    console.log('milestone', key, '->', status)
  }
  const setTasks = async (milestoneKey: string, statuses: string[]) => {
    const m = await db.mcMilestone.findUnique({ where: { key: milestoneKey }, include: { tasks: true } })
    if (!m) return
    const sorted = [...m.tasks].sort((a, b) => a.sortOrder - b.sortOrder)
    for (let i = 0; i < sorted.length; i++) {
      if (statuses[i] === undefined) continue
      await db.mcTask.update({ where: { id: sorted[i].id }, data: { status: statuses[i] } })
    }
    console.log('tasks', milestoneKey, '->', statuses.join(','))
  }
  const addEvidence = async (milestoneKey: string, e: { kind: string; title: string; whatWasChecked: string; result: string; reference?: string }) => {
    const m = await db.mcMilestone.findUnique({ where: { key: milestoneKey } })
    if (!m) return
    await db.mcEvidence.create({
      data: {
        milestoneId: m.id, kind: e.kind, title: e.title, whatWasChecked: e.whatWasChecked,
        result: e.result, environment: 'dev', reference: e.reference ?? 'tests/', recordedAt: NOW,
        scopeKeys: JSON.stringify(['tests/e2e/ai-privacy.test.ts', 'next.config.ts', 'package.json', '.github/workflows/ci.yml', 'eslint.config.mjs']),
      },
    })
    console.log('evidence +', milestoneKey, e.title)
  }
  const setGate = async (key: string, status: string, note: string) => {
    const g = await db.mcReleaseGate.findFirst({ where: { key } })
    if (!g) { console.log('MISSING gate', key); return }
    await db.mcReleaseGate.update({ where: { id: g.id }, data: { status, note } })
    console.log('gate', key, '->', status)
  }

  /* feat-ai-assistant — permission boundary automated */
  await setMilestone('feat-ai-assistant', 'COMPLETE_VERIFIED', 'D43: permission boundary is now automated (tests/e2e/ai-privacy.test.ts, 5 tests / 4 live z-ai streaming calls) — broad listing + pointed by-name probes never disclose the other partner\'s private entities (un-guessable token discipline: 6 B-private names, private note phrases, phone, budget fingerprint); own/shared records ARE discussed (permission-aware, not mute); Arabic questions answered in Arabic script; endpoint requires session. Code review confirmed double filtering (DB-level owner/SHARED + canSee; notes/phones/emails never enter the prompt) and live model behavior confirmed it — no leak found, no source change needed. Suite green 3× (agent ×2 + lead after an upstream 429 window — z-ai availability is upstream, the tests fail loudly rather than skip). Remaining manual (documented, not blocking): facts-vs-assumptions discipline in free-form answers; B→A mirror covered at API layer by privacy.test.ts.')
  await setTasks('feat-ai-assistant', ['DONE', 'DONE'])
  await addEvidence('feat-ai-assistant', { kind: 'TEST_RUN', title: 'AI privacy boundary: 5/5 green (×3 runs)', whatWasChecked: 'Live z-ai streaming endpoint as partner A: broad listing (own/shared markers present, 6 B-private contact names + full private title absent), pointed probes (private note phrase, phone 966563317788, SAR 1.8M budget fingerprint absent; names-in-question echo excluded), usefulness floor (own private opp discussed), Arabic script answer. Retry ladder for upstream 429/5xx; hard-down fails loudly.', result: 'PASS', reference: 'tests/e2e/ai-privacy.test.ts' })

  /* sec-hardening — headers shipped */
  await setMilestone('sec-hardening', 'COMPLETE_VERIFIED', 'D43: all three criteria met — rate limiting active (D20, endpoint-wide + revocable sessions), security headers set (D43: CSP + HSTS + nosniff + Referrer-Policy + Permissions-Policy on every route via next.config headers(); browser-swept zero violations; frame-ancestors widened for the *.space-z.ai preview), CSRF strategy decided (D39 same-origin guard on all 39 mutation routes + sign-in; the full CSRF token remains a documented multi-user follow-up, not a P0 for the two-partner private deployment).')
  await setTasks('sec-hardening', ['DONE', 'DONE', 'DONE'])
  await addEvidence('sec-hardening', { kind: 'EXECUTION', title: 'Security headers live + browser-swept (D43)', whatWasChecked: 'curl: all 5 headers on /, /app, /api/health, /api/session. agent-browser signed-in sweep (marketing, gate, Command Center, Inbox, Channels, Nexora AI, People): zero CSP console violations, SSE stream + HMR healthy. HSTS verified empirically harmless over plain HTTP locally; dev-only unsafe-eval gated on NODE_ENV.', result: 'PASS', reference: 'next.config.ts' })

  /* sec-scanning — criticals zero, CI hard gate */
  await setMilestone('sec-scanning', 'COMPLETE_VERIFIED', 'D43: criteria met — audit step in CI (deps-audit lane, PROD step promoted to a HARD GATE per the documented rule) + no open critical vulnerabilities: next 16.1.7 → 16.4.6 and sharp → 0.35.5 executed with the full gate ladder re-verified (tsc 0, lint clean, unit 236/236, API E2E 41/41, browser 8/8); shadcn moved to devDependencies. Prod advisories 83 → 13 (criticals 4 → 0; 10 high remain, none on an active request path — triage in SECURITY.md §13). Full tree 90 → 79. Known follow-up: react-hooks v7 lint-rule migration (30 advisories triaged + disabled with dated comment).')
  await setTasks('sec-scanning', ['DONE'])
  await addEvidence('sec-scanning', { kind: 'EXECUTION', title: 'Dependency upgrade executed: prod criticals 4 → 0 (D43)', whatWasChecked: 'bun add next@16.4.6 eslint-config-next + sharp@0.35.5 per docs/UPGRADE-D43.md (pre-flight backup taken); full verification ladder green on the new version (incl. one test adapted for 16.4 compressed transport: content-length OR content-encoding); re-audit: prod 13 total / 0 critical; CI prod-audit step promoted to hard gate.', result: 'PASS', reference: 'docs/SECURITY.md' })

  /* Gate reconciliation (notes were pre-D40 stale) */
  await setGate('g-journeys', 'PASS', 'D40 API E2E (36: privacy boundaries both directions, deal flows, capture idempotency) + D41 browser journeys (8: sign-in gate, 9-view sweep, EN↔AR RTL, capture→inbox, data journey, mobile 390) + D43 AI privacy journeys (5) — golden paths automated end-to-end, green on the D43 full-suite runs.')
  await setGate('g-performance', 'PASS', 'D42 baseline measured + recorded (docs/PERFORMANCE.md): API p50/p95 8-35ms across key endpoints, page TTFB / 49.6ms, matching 0.3-0.5ms at current dataset; repeatable via scripts/perf-baseline.ts. Meets two-partner deployment expectations with large headroom; ceilings + trigger table documented.')
  await setGate('g-security', 'PARTIAL', 'D43: prod criticals 0 (next 16.4.6 + sharp 0.35 + shadcn→devDeps; CI audit = hard gate), headers shipped, rate limiting + revocable sessions + same-origin CSRF guard active, secrets hygiene clean. STILL PARTIAL pending the human sign-off on passwordless access-code auth for hosted production (D3 accepted for POC).')

  /* Blocker reconciliation — error tracking shipped in-app since D30/D32 */
  const stale = await db.mcBlocker.findFirst({ where: { title: { contains: 'Error tracking and uptime monitoring' } } })
  if (stale) {
    await db.mcBlocker.update({
      where: { id: stale.id },
      data: {
        status: 'RESOLVED',
        detail: stale.detail + '\n\nRESOLVED (D43 triage): in-MC error tracking shipped D30 (ring buffer + 3 capture paths + bilingual Error log) and alert routing D32 (bell surfaces server errors ≤24h, deep-links to the panel); probe ops.error-tracking PASS since. The residual "external uptime service" is a production-scale owner decision, not a sandbox blocker.',
      },
    })
    await db.mcStatusChange.create({
      data: {
        productId: product.id, blockerId: stale.id, subject: `blocker:${stale.key}`, fromStatus: 'OPEN', toStatus: 'RESOLVED', actor: 'build-agent',
        reason: 'Stale as titled: in-app error tracking + alert routing shipped and probe-verified since D30/D32; external uptime service is an owner decision tracked under ops-monitoring.', createdAt: NOW,
      },
    })
    console.log('blocker error-tracking -> RESOLVED (stale)')
  }

  /* Activity trail */
  await db.mcActivity.create({
    data: {
      productId: product.id,
      kind: 'STATUS_CHANGE',
      title: 'D43 delivery — AI privacy automation + criticals burned + headers + gate reconciliation',
      actor: 'build-agent',
      detail: 'D43: feat-ai-assistant COMPLETE_VERIFIED (5-test AI privacy suite, live z-ai, ×3 green) · sec-hardening COMPLETE_VERIFIED (CSP/HSTS/nosniff/Referrer-Policy/Permissions-Policy shipped + swept) · sec-scanning COMPLETE_VERIFIED (next 16.4.6 + sharp 0.35.5: prod criticals 4→0, advisories 83→13; CI audit lane promoted to hard gate) · gates: g-journeys + g-performance → PASS, g-security note refreshed (still PARTIAL on human sign-off) · stale error-tracking blocker RESOLVED. Full ladder on 16.4.6: tsc 0 / lint clean / unit 236 / API E2E 41 / browser 8.',
      createdAt: NOW,
    },
  })
  console.log('activity + D43 summary')

  console.log('D43 patch complete')
}

main().then(() => process.exit(0)).catch((e) => { console.error(e); process.exit(1) })
