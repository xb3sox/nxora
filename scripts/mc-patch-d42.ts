/**
 * One-off D42 baseline patch — restore drill, binary file storage,
 * performance baseline + ceilings.
 * Mirrors the same changes into prisma/seed-mission-control.ts (kept in sync).
 *
 * Run: bun scripts/mc-patch-d42.ts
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
        result: e.result, environment: 'dev', reference: e.reference ?? 'docs/', recordedAt: NOW,
        scopeKeys: JSON.stringify(['docs/RUNBOOK.md', 'src/lib/capture-files.ts', 'src/app/api/inbox/', 'docs/PERFORMANCE.md', 'scripts/perf-baseline.ts']),
      },
    })
    console.log('evidence +', milestoneKey, e.title)
  }

  /* docs-runbook — full stop→swap→boot drill executed (D42) */
  await setMilestone('docs-runbook', 'COMPLETE_VERIFIED', 'D42: the full restore-to-live rehearsal was EXECUTED against the platform-managed server — fresh snapshot (20ms VACUUM INTO, integrity ok), server stopped, db swapped from the snapshot, booted; /api/health ok in ~22s and restored counts matched the manifest exactly (users=2, opps=12, deals=3, ledger=18, contacts=29); rollback copy kept. All runbook criteria met; adopting a log-rotation mechanism (tee→append switch or logrotate) remains an owner convenience action, documented in RUNBOOK.md §4.')
  await setTasks('docs-runbook', ['DONE', 'DONE', 'DONE'])
  await addEvidence('docs-runbook', { kind: 'EXECUTION', title: 'Restore-to-live drill executed end-to-end (D42)', whatWasChecked: 'backup → stop server → cp snapshot over db/custom.db (wal/shm absent) → bun run dev → /api/health status:ok → counts matched manifest exactly; RUNBOOK.md §3 updated from UNVERIFIED-REHEARSAL to ALL STEPS VERIFIED with the drill record.', result: 'PASS', reference: 'docs/RUNBOOK.md' })

  /* ops-restore-drill — the full rehearsal (was snapshot-side only) */
  await addEvidence('ops-restore-drill', { kind: 'EXECUTION', title: 'Full stop→swap→boot rehearsal executed (D42)', whatWasChecked: 'The previously-open full restore-to-live rehearsal (stop server, swap file, boot, verify) executed against the live sandbox server: health ok, counts exact, rollback copy retained. Milestone criteria fully exercised.', result: 'PASS', reference: 'docs/RUNBOOK.md' })

  /* int-file-storage — shipped + verified */
  await setMilestone('int-file-storage', 'COMPLETE_VERIFIED', 'D42: DOCUMENT/VOICE captures persist their original binaries — additive schema (fileName/fileMime/fileSizeBytes/storagePath on InboxItem), upload/captures/<id><sanitized-ext> storage with traversal-safe paths (realpath containment, id-validated), best-effort-after-row failure policy (no orphans: failed metadata update unlinks the file), dedupe replays never re-store, storagePath never serialized to clients. GET /api/inbox/[id]/file: owner-only, indistinguishable 404s, RFC5987 filename*, nosniff, private/no-store. DELETE unlinks. Quiet download row in the draft panel (bilingual, Arabic-Indic sizes, 44px target, cookie-or-header session). Voice route stores decoded audio (magic-byte mime sniffing).')
  await setTasks('int-file-storage', ['DONE', 'DONE'])
  await addEvidence('int-file-storage', { kind: 'TEST_RUN', title: 'Capture files E2E: 10/10 green (D42)', whatWasChecked: 'tests/e2e/capture-files.test.ts against the live server after restart — txt/PDF/Arabic-filename upload→download round-trips with exact bytes + headers, cross-partner 404, non-existent 404, no-file 404, dedupe no-re-store, DELETE removes row AND disk file, 413 size cap. Full API E2E suite 36/36 green (26 prior + 10 new).', result: 'PASS', reference: 'tests/e2e/capture-files.test.ts' })
  await addEvidence('int-file-storage', { kind: 'EXECUTION', title: 'Browser E2E: upload → download round-trip (D42)', whatWasChecked: 'Agent-browser signed in: Inbox → Document upload (pw-upload-doc.txt) → NEW row appeared + file landed in upload/captures/ → draft panel shows quiet download row (name + human size) → download click saved the file with EXACT original content; zero console errors; cleanup removed row + file. Standalone validation (35/35): traversal guards (../../db/custom.db, /etc/passwd, symlink escape → all null), ext/name sanitization, delete hygiene, audio sniffing, minimal-PDF parse.', result: 'PASS', reference: 'src/lib/capture-files.ts' })

  /* perf-baseline — measured + recorded + repeatable */
  await setMilestone('perf-baseline', 'COMPLETE_VERIFIED', 'D42: baseline measured + recorded in docs/PERFORMANCE.md (2026-11-21T22:30Z, bun 1.3.14, warm dev server, N=40 paced): API p50/p95 — dashboard 19.8/34.7ms, inbox 12.5/15.5, opportunities 11.3/16.0, contacts 13.4/16.4, search 14.7/17.0, audit 12.6/16.4, health 8.3/16.2; page TTFB / 49.6/60.0ms, /app 26.0/40.1ms; dev.log render times cross-checked within 1-3ms. Matching engine: 11 opps → 0.3-0.5ms warm; in-memory probes 110 opps=29.9ms, 550=493ms. Repeatable via `bun scripts/perf-baseline.ts` (paced, respects 300/min rate budget, no AI endpoints, no mutations).')
  await setTasks('perf-baseline', ['DONE', 'DONE'])
  await addEvidence('perf-baseline', { kind: 'EXECUTION', title: 'Performance baseline recorded (D42)', whatWasChecked: 'scripts/perf-baseline.ts run twice (warm-up + recorded) — all key GET endpoints p50/p95/max, page TTFB, matching computation over live dataset, in-memory scaling probes ×10/×50; numbers + methodology + environment + re-measure command in docs/PERFORMANCE.md.', result: 'PASS', reference: 'docs/PERFORMANCE.md' })

  /* perf-ceilings — written + code-evidenced; owner agreement open (honest) */
  await setMilestone('perf-ceilings', 'IN_PROGRESS', 'D42: ceilings written with code evidence (docs/PERFORMANCE.md §5): matching O(n²) in opportunities (uncapped compute — MAX_PERSISTED=40 caps upserts only) runs synchronously in mutations; extrapolated 500 opps ≈ 0.4-0.6s, 1000 ≈ 1.7-2.5s, 2000 ≈ 7-10s; search filters fixed take-windows in JS (50/30/20 caps — silent completeness cliff); SQLite single-writer + write-on-every-read rate-limit counter; SSE bus single-instance by design (D34 — Redis swap is the boundary); uploads on local disk not covered by the DB backup drill. Trigger table recorded (>500 opps matching, >5k rows SQL filtering, p95>200ms → WAL/Postgres, 2nd instance → Redis, >10GB uploads → object storage). REMAINING: acceptance threshold sign-off by product owners.')
  await setTasks('perf-ceilings', ['DONE'])
  await addEvidence('perf-ceilings', { kind: 'DOC', title: 'Scale ceilings documented with code evidence (D42)', whatWasChecked: 'docs/PERFORMANCE.md §5 + ARCHITECTURE.md §14 pointer — every ceiling cites file + function (match-service.ts L32-45, opportunities/route.ts L69, events-bus.ts D34, capture-files.ts); acceptable ceiling stated (two-partner scale, today\'s dataset sizes) with a re-architecture trigger table. Owner sign-off on the acceptance threshold remains open.', result: 'PARTIAL', reference: 'docs/PERFORMANCE.md' })

  /* Activity trail */
  await db.mcActivity.create({
    data: {
      productId: product.id,
      kind: 'STATUS_CHANGE',
      title: 'D42 delivery — restore drill + file storage + performance baseline',
      actor: 'build-agent',
      detail: 'D42: docs-runbook COMPLETE_VERIFIED (full stop→swap→boot restore drill executed; counts exact) · int-file-storage COMPLETE_VERIFIED (DOCUMENT/VOICE binaries persisted + permission-checked retrieval; 36/36 API E2E; browser upload→download verified) · perf-baseline COMPLETE_VERIFIED (docs/PERFORMANCE.md + repeatable script) · perf-ceilings IN_PROGRESS (code-evidenced ceilings + trigger table; owner sign-off open)',
      createdAt: NOW,
    },
  })
  console.log('activity + D42 summary')

  console.log('D42 patch complete')
}

main().then(() => process.exit(0)).catch((e) => { console.error(e); process.exit(1) })
