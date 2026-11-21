/**
 * One-off D41 baseline patch — browser E2E journeys, dashboard title,
 * dependency scanning, operational runbook.
 * Mirrors the same changes into prisma/seed-mission-control.ts (kept in sync).
 *
 * Run: bun scripts/mc-patch-d41.ts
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
        scopeKeys: JSON.stringify(['tests/browser/', 'playwright.config.ts', '.github/workflows/ci.yml', 'docs/RUNBOOK.md', 'src/components/nexora/app-shell.tsx']),
      },
    })
    console.log('evidence +', milestoneKey, e.title)
  }

  /* qa-e2e — browser-driven Playwright journeys shipped (D41) */
  await setMilestone('qa-e2e', 'COMPLETE_VERIFIED', 'D41: Playwright browser journeys live — tests/browser/ (6 specs, 8 tests): sign-in gate (single-language tagline, empty-submit inert, wrong-code inline error, success), 9-view navigation sweep with zero console errors, EN↔AR RTL toggle, Quick Capture → Inbox row (NEW/PROCESSING, self-cleaning), API-created data surfacing in Opportunities/Follow-ups + disappearing after cleanup, 390×844 mobile no-overflow. Suite green twice consecutively against the live dev server; zero PW- residue after runs; e2e-cleanup extended. CI browser-e2e lane authored (first remote run lands on repo push). The AI-dependent extract→verify→match→deal chain remains API-covered (D40) — browser journeys stop at deterministic boundaries by design.')
  await setTasks('qa-e2e', ['DONE', 'DONE'])
  await addEvidence('qa-e2e', { kind: 'TEST_RUN', title: 'Playwright browser journeys: 8/8 green ×2 consecutive runs', whatWasChecked: 'bun run test:browser against the live dev server — 2 full consecutive runs green (20.4s / 38.2s), retries:0, 1 worker. Residue check after: 0 PW- captures/opps/tasks/deals/contacts. bun run test:e2e:clean still green for E2E- records.', result: 'PASS', reference: 'tests/browser/' })
  await addEvidence('qa-e2e', { kind: 'DOC', title: 'CI browser-e2e lane authored', whatWasChecked: '.github/workflows/ci.yml job browser-e2e — checkout + bun install + prisma generate + playwright chromium install + provision/boot dev server + bun run test:browser, artifacts on failure. Same honest caveat as infra-ci (D40): first remote run lands on repo push.', result: 'PASS', reference: '.github/workflows/ci.yml' })

  /* feat-dashboard — currency per deal (shipped earlier via byCurrency) + reactive TopBar title (D41) */
  await setMilestone('feat-dashboard', 'COMPLETE_VERIFIED', 'D41 close-out: commission summary is currency-safe per deal (byCurrency grouping — never sums SAR+USD; hardcoded "SAR" no longer exists in the dashboard route) and the TopBar now carries the current view title, reactive to view + language (EN/AR, font-arabic, no uppercase/tracking per D24; hidden below md where the MobileNav pill already names the view).')
  await setTasks('feat-dashboard', ['DONE', 'DONE', 'DONE', 'DONE', 'DONE'])
  await addEvidence('feat-dashboard', { kind: 'CODE_INSPECTION', title: 'Currency audit re-run: per-deal currency everywhere', whatWasChecked: 'dashboard/route.ts returns byCurrency (grouped per currency, dominant gets hero display); command-center renders formatMoney with each entry\'s currency. Repo grep: no hardcoded currency string remains in the dashboard path (only form defaults + marketing copy).', result: 'PASS', reference: 'src/app/api/dashboard/route.ts' })
  await addEvidence('feat-dashboard', { kind: 'EXECUTION', title: 'Reactive TopBar view title — browser-verified', whatWasChecked: 'Agent-browser signed in: title follows view switches (Command Center → Inbox → Settings), renders Arabic with ibmPlexArabic under dir=rtl on language toggle, display:none at 390px (MobileNav owns context there), visible at rail widths; no topbar overflow; zero console/page errors. Also covered by tests/browser/navigation.spec.ts (9-view sweep).', result: 'PASS', reference: 'src/components/nexora/app-shell.tsx' })

  /* sec-scanning — audit lane shipped; critical backlog triaged + deferred (honest IN_PROGRESS) */
  await setMilestone('sec-scanning', 'IN_PROGRESS', 'D41: CI deps-audit lane shipped (advisory today) + full triage recorded in SECURITY.md §13. Open backlog blocks "no open critical": next 16.1.7 < 16.2.5 (37 advisories incl. 4 critical — upgrade is an owner decision with a restart window; no middleware/Server Actions/rewrites/use-cache in this codebase, QR images are unoptimized), sharp <0.35 (no optimized pipeline in use), shadcn CLI misfiled under dependencies (recommend devDependencies), prisma @prisma/config tree (build-time only), 7 dev-only eslint advisories (accepted). Promote the lane to a hard gate after the next/shadcn upgrades land.')
  await setTasks('sec-scanning', ['DONE'])
  await addEvidence('sec-scanning', { kind: 'DOC', title: 'Dependency audit executed + triaged (2026-11-21)', whatWasChecked: 'bun audit: full tree 90 vulns (4 critical/53 high/29 moderate/4 low), prod tree 83 (4/48/27/4); 7-advisory delta is dev-only eslint tooling. Every direct-dep finding triaged in docs/SECURITY.md §13 with code-level applicability notes; no blind upgrades applied mid-session.', result: 'PARTIAL', reference: 'docs/SECURITY.md' })

  /* docs-runbook — restore/incident + log rotation authored; rehearsal still open (honest IN_PROGRESS) */
  await setMilestone('docs-runbook', 'IN_PROGRESS', 'D41: docs/RUNBOOK.md authored — deploy path, backup (VERIFIED: drill executed 2026-11-21, VACUUM INTO 23ms, integrity ok, counts matched), restore/incident checklist (steps 1-2 verified; stop→swap→boot rehearsal marked UNVERIFIED — never executed against the platform-managed live server), log rotation (measured tee/truncate NUL-rebound behavior; copytruncate snippet + O_APPEND switch proposed, operator decision). Remaining: execute the full restore rehearsal; adopt a log-rotation mechanism.')
  await setTasks('docs-runbook', ['DONE', 'DONE', 'DONE'])
  await addEvidence('docs-runbook', { kind: 'DOC', title: 'RUNBOOK.md authored (deploy/backup/restore/incident/logs)', whatWasChecked: '85-line command-first runbook; every command verified against scripts/package.json by code inspection; backup drill executed live today (23ms, integrity ok, counts 2u/12o/2d/10l/29c matched); restore rehearsal + log-rotation switch honestly marked as not-yet-executed steps.', result: 'PASS', reference: 'docs/RUNBOOK.md' })

  /* Activity trail */
  await db.mcActivity.create({
    data: {
      productId: product.id,
      kind: 'STATUS_CHANGE',
      title: 'D41 delivery — browser E2E + dashboard title + dep scanning + runbook',
      actor: 'build-agent',
      detail: 'D41: qa-e2e COMPLETE_VERIFIED (Playwright 8/8 ×2, CI lane authored) · feat-dashboard COMPLETE_VERIFIED (per-deal currency + reactive TopBar title) · sec-scanning IN_PROGRESS (CI audit lane + triage; critical backlog deferred to owner) · docs-runbook IN_PROGRESS (RUNBOOK.md authored; restore rehearsal open)',
      createdAt: NOW,
    },
  })
  console.log('activity + D41 summary')

  console.log('D41 patch complete')
}

main().then(() => process.exit(0)).catch((e) => { console.error(e); process.exit(1) })
