// B3 merge probe — one-off E2E fixture + merge + orphan verification (manual run, not a test suite).
// Throwaway verification script; lives outside the repo tree on purpose.
import { PrismaClient } from '@prisma/client'

const BASE = 'http://localhost:3000'
const db = new PrismaClient()
let cookie = ''
let csrf = ''

async function api(path: string, init: RequestInit & { json?: unknown } = {}) {
  const { json, ...rest } = init
  const res = await fetch(`${BASE}${path}`, {
    ...rest,
    headers: {
      ...(json !== undefined ? { 'content-type': 'application/json' } : {}),
      ...(cookie ? { cookie } : {}),
      ...(csrf && rest.method && rest.method !== 'GET' ? { 'x-csrf-token': csrf } : {}),
      ...(rest.headers ?? {}),
    },
    body: json !== undefined ? JSON.stringify(json) : rest.body,
  })
  const data = await res.json().catch(() => ({}))
  return { status: res.status, data }
}

function check(label: string, ok: boolean, detail: unknown = '') {
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${label}${ok ? '' : ' — ' + JSON.stringify(detail)}`)
  if (!ok) process.exitCode = 1
}

async function main() {
  // 0. Idempotent start: sweep any leftovers from a previous aborted probe run.
  await db.evidence.deleteMany({ where: { content: { startsWith: 'Probe evidence' } } })
  await db.introduction.deleteMany({ where: { opportunityId: null, message: { contains: 'Probe' } } })
  const staleContacts = await db.contact.findMany({ where: { name: { contains: 'Probe' } } })
  for (const sc of staleContacts) {
    await db.relationship.deleteMany({ where: { OR: [{ fromContactId: sc.id }, { toContactId: sc.id }] } })
    await db.opportunity.deleteMany({ where: { contactId: sc.id } })
    await db.task.deleteMany({ where: { relatedType: 'CONTACT', relatedId: sc.id } })
    await db.inboxItem.deleteMany({ where: { contactId: sc.id } })
    await db.contact.delete({ where: { id: sc.id } })
  }

  // 1. Sign in as the first seeded partner.
  const roster = await api('/api/session')
  const me = roster.data.partners?.[0]?.id
  check('roster + first partner', Boolean(me), roster.data)
  const signin = await fetch(`${BASE}/api/session`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ code: 'nexora', userId: me }),
  })
  const setCookie = signin.headers.getSetCookie?.().find((c) => c.startsWith('nexora_uid=')) ?? ''
  cookie = setCookie.split(';')[0]
  csrf = ((await signin.json()) as { csrfToken?: string }).csrfToken ?? ''
  check('sign-in issued cookie + csrf', Boolean(cookie && csrf))

  // 2. Fixture: two contacts via API.
  const a = await api('/api/contacts', { method: 'POST', json: { name: 'Salman Al-Otaibi Probe', title: 'Primary record', city: 'Riyadh', tags: ['probe'] } })
  const b = await api('/api/contacts', { method: 'POST', json: { name: 'Salman O. Probe', title: 'Duplicate record', email: 'salman-o@probe.test', phone: '+966 50 000 1122', tags: ['probe', 'dup'] } })
  check('fixture contacts created', a.status === 201 && b.status === 201, [a, b])
  const A: string = a.data.contact.id
  const B: string = b.data.contact.id

  // 3. Linked records via API: opportunity, task, manual capture, introduction.
  const opp = await api('/api/opportunities', { method: 'POST', json: { title: 'Probe opp on B', category: 'OTHER', contactId: B } })
  check('opportunity on B', opp.status === 201, opp)
  const task = await api('/api/tasks', { method: 'POST', json: { title: 'Probe task on B', relatedType: 'CONTACT', relatedId: B, priority: 'MEDIUM' } })
  check('task on B', task.status === 201, task)
  const cap = await api('/api/inbox', { method: 'POST', json: { content: 'Probe capture from B', senderName: 'Salman O. Probe', contactId: B } })
  check('capture on B', cap.status === 201, cap)
  const otherContact = await db.contact.findFirst({ where: { ownerId: me, id: { notIn: [A, B] } } })
  check('seeded contact for edges exists', Boolean(otherContact))

  // 4. Direct-DB fixtures FIRST (introductions require a pre-existing edge):
  // evidence rows + relationship edges (dedupe + self-loop cases).
  await db.evidence.createMany({ data: [
    { subjectType: 'CONTACT', subjectId: B, kind: 'note', content: 'Probe evidence 1', createdBy: me },
    { subjectType: 'CONTACT', subjectId: B, kind: 'note', content: 'Probe evidence 2', createdBy: me },
  ] })
  await db.relationship.createMany({ data: [
    { fromContactId: A, toContactId: B, kind: 'colleague', strength: 2, ownerUserId: me },          // self-loop case
    { fromContactId: B, toContactId: otherContact!.id, kind: 'client', strength: 4, ownerUserId: me }, // retarget case
    { fromContactId: otherContact!.id, toContactId: A, kind: 'client', strength: 2, ownerUserId: me }, // weaker duplicate — should lose to strength 4
  ] })
  const intro = await api('/api/introductions', { method: 'POST', json: { targetContactId: B, viaContactId: otherContact!.id } })
  check('introduction targeting B', intro.status === 201, intro)

  // 5. Guards: self-merge → 400; non-owned secondary → 403.
  const selfMerge = await api('/api/contacts/merge', { method: 'POST', json: { primaryId: A, secondaryId: A } })
  check('self-merge rejected 400', selfMerge.status === 400, selfMerge)
  const foreign = await db.contact.findFirst({ where: { ownerId: { not: me } } })
  const foreignMerge = await api('/api/contacts/merge', { method: 'POST', json: { primaryId: A, secondaryId: foreign!.id } })
  check('non-owned merge rejected 403', foreignMerge.status === 403, foreignMerge)

  // 6. The merge itself.
  const merge = await api('/api/contacts/merge', { method: 'POST', json: { primaryId: A, secondaryId: B } })
  check('merge 200', merge.status === 200, merge)
  const counts = merge.data.counts ?? {}
  check('counts add up', counts.opportunities === 1 && counts.captures === 1 && counts.tasks === 1 && counts.evidence === 2, counts)

  // 7. Post-state verification.
  const list = await api('/api/contacts')
  const rows: Array<{ id: string; aliases?: string | null; email?: string | null; tags?: string; captureCount?: number | null; opportunityCount?: number | null; taskCount?: number | null }> = list.data.contacts ?? []
  const mergedRow = rows.find((r) => r.id === A)
  const secondaryGone = !rows.some((r) => r.id === B)
  check('secondary removed from list', secondaryGone)
  const aliases: string[] = JSON.parse(mergedRow?.aliases ?? '[]')
  check('alias kept (EN name)', aliases.includes('Salman O. Probe'), aliases)
  check('gap-filled email from secondary', mergedRow?.email === 'salman-o@probe.test', mergedRow?.email)
  check('tags unioned', (JSON.parse(mergedRow?.tags ?? '[]') as string[]).includes('dup'), mergedRow?.tags)
  check('counts exposed on list row', mergedRow?.captureCount === 1 && mergedRow?.opportunityCount === 1 && mergedRow?.taskCount === 1, mergedRow)
  const byAlias = await api(`/api/contacts?q=${encodeURIComponent('salman o.')}`)
  check('server search finds primary by old name', (byAlias.data.contacts ?? []).some((r: { id: string }) => r.id === A), byAlias.data)

  const oppRow = await db.opportunity.findUnique({ where: { id: opp.data.opportunity.id } })
  check('opportunity reassigned to A', oppRow?.contactId === A)
  const taskRow = await db.task.findUnique({ where: { id: task.data.task.id } })
  check('task reassigned to A', taskRow?.relatedId === A)
  const capRow = await db.inboxItem.findUnique({ where: { id: cap.data.item.id } })
  check('capture reassigned to A', capRow?.contactId === A)
  const evidenceOnA = await db.evidence.count({ where: { subjectType: 'CONTACT', subjectId: A } })
  check('evidence reassigned to A (2)', evidenceOnA === 2, evidenceOnA)

  const edges = await db.relationship.findMany({ where: { OR: [{ fromContactId: A }, { toContactId: A }], kind: { in: ['colleague', 'client'] } } })
  const selfLoop = edges.some((e) => e.fromContactId === e.toContactId)
  const retargeted = edges.some((e) => (e.fromContactId === A && e.toContactId === otherContact!.id) || (e.toContactId === A && e.fromContactId === otherContact!.id))
  check('no self-loop edge remains', !selfLoop, edges)
  check('edge retargeted + strongest kept (exactly 1 edge to C)', retargeted && edges.length === 1, edges)
  const introRow = await db.introduction.findUnique({ where: { id: intro.data.introduction.id } })
  check('introduction retargeted to A', introRow?.targetContactId === A, introRow)

  // 8. Orphan sweep — nothing may still point at B.
  const orphans = {
    contact: await db.contact.count({ where: { id: B } }),
    opportunity: await db.opportunity.count({ where: { contactId: B } }),
    inboxItem: await db.inboxItem.count({ where: { contactId: B } }),
    task: await db.task.count({ where: { relatedType: 'CONTACT', relatedId: B } }),
    evidence: await db.evidence.count({ where: { subjectType: 'CONTACT', subjectId: B } }),
    relationship: await db.relationship.count({ where: { OR: [{ fromContactId: B }, { toContactId: B }] } }),
    introduction: await db.introduction.count({ where: { OR: [{ targetContactId: B }, { viaContactId: B }] } }),
  }
  check('zero orphans across 7 tables', Object.values(orphans).every((v) => v === 0), orphans)

  const auditRow = await db.auditLog.findFirst({ where: { action: 'contact.merge', entityId: A }, orderBy: { createdAt: 'desc' } })
  check('audit row contact.merge with counts meta', Boolean(auditRow && (JSON.parse(auditRow.meta) as { counts?: unknown }).counts), auditRow?.meta)

  // 9. Cleanup probe fixtures (delete dependents first — FK restrict).
  await db.evidence.deleteMany({ where: { subjectType: 'CONTACT', subjectId: A, content: { startsWith: 'Probe evidence' } } })
  await db.relationship.deleteMany({ where: { OR: [{ fromContactId: A }, { toContactId: A }], kind: 'client' } })
  await db.introduction.deleteMany({ where: { targetContactId: A, opportunityId: null } })
  await db.opportunity.delete({ where: { id: opp.data.opportunity.id } })
  await db.task.delete({ where: { id: task.data.task.id } })
  await db.inboxItem.delete({ where: { id: cap.data.item.id } })
  await db.contact.delete({ where: { id: A } })
  const leftover = await db.contact.count({ where: { name: { contains: 'Probe' } } })
  check('fixtures cleaned up', leftover === 0, leftover)

  await db.$disconnect()
}

main().catch((e) => { console.error('PROBE ERROR', e); process.exitCode = 1 })
