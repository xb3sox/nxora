import { db } from '@/lib/db'
import { deleteCaptureFile } from '@/lib/capture-files'

/** Mirror DELETE /api/contacts/[id]: relationships and introductions (FK RESTRICT) go before the contact. */
async function deleteContacts(prefixes: string[]) {
  const ids = (await db.contact.findMany({ where: { OR: prefixes.map(p => ({ name: { startsWith: p } })) }, select: { id: true } })).map(c => c.id)
  await db.relationship.deleteMany({ where: { OR: [{ fromContactId: { in: ids } }, { toContactId: { in: ids } }] } })
  await db.introduction.deleteMany({ where: { OR: [{ targetContactId: { in: ids } }, { viaContactId: { in: ids } }] } })
  return db.contact.deleteMany({ where: { id: { in: ids } } })
}

async function main() {
  const deals = await db.deal.findMany({ where: { OR: [{ title: { startsWith: 'E2E-' } }, { title: { startsWith: 'e2e-' } }] }, select: { id: true, title: true } })
  console.log('E2E deals found:', deals.length)
  for (const d of deals) {
    await db.ledgerEntry.deleteMany({ where: { dealId: d.id } })
    await db.commissionAgreement.deleteMany({ where: { dealId: d.id } })
    await db.dealParticipant.deleteMany({ where: { dealId: d.id } })
    await db.deal.delete({ where: { id: d.id } })
    console.log('deleted', d.title)
  }
  const opps = await db.opportunity.deleteMany({ where: { OR: [{ title: { startsWith: 'E2E-' } }, { title: { startsWith: 'e2e-' } }] } })
  const contacts = await deleteContacts(['E2E-', 'e2e-'])
  console.log('opps deleted:', opps.count, 'contacts deleted:', contacts.count)
  const remaining = await db.deal.count()
  console.log('deals remaining:', remaining)

  // ---------------------------------------------------------------------
  // PW- sweep (browser E2E journeys, tests/browser — additive section).
  // Every record those journeys create is prefixed "PW-": manual captures
  // (sender name or content), opportunities, tasks, and (defensively) deals
  // and contacts. Cascades mirror the public DELETE routes so no orphans
  // are left behind (evidence rows, matches, deal children, task links).
  // ---------------------------------------------------------------------
  const pwTitle = [{ title: { startsWith: 'PW-' } }, { title: { startsWith: 'pw-' } }]

  const pwCaptures = await db.inboxItem.findMany({
    where: { OR: [{ senderName: { startsWith: 'PW-' } }, { content: { startsWith: 'PW-' } }] },
    select: { id: true, storagePath: true },
  })
  for (const c of pwCaptures) {
    await db.evidence.deleteMany({ where: { subjectType: 'INBOX', subjectId: c.id } })
    await db.inboxItem.delete({ where: { id: c.id } })
    // Mirror the DELETE /api/inbox/[id] route: remove the stored original
    // so direct-row cleanup never strands a file on disk.
    await deleteCaptureFile(c.storagePath)
  }
  console.log('PW- captures deleted:', pwCaptures.length)

  const pwDeals = await db.deal.findMany({ where: { OR: pwTitle }, select: { id: true, title: true } })
  for (const d of pwDeals) {
    await db.ledgerEntry.deleteMany({ where: { dealId: d.id } })
    await db.commissionAgreement.deleteMany({ where: { dealId: d.id } })
    await db.dealParticipant.deleteMany({ where: { dealId: d.id } })
    await db.deal.delete({ where: { id: d.id } })
  }
  console.log('PW- deals deleted:', pwDeals.length)

  const pwOpps = await db.opportunity.findMany({ where: { OR: pwTitle }, select: { id: true, title: true } })
  for (const o of pwOpps) {
    // Same cascade as DELETE /api/opportunities/[id]: collaborators, matches,
    // evidence and task links go before the parent.
    await db.opportunityCollaborator.deleteMany({ where: { opportunityId: o.id } })
    await db.match.deleteMany({ where: { OR: [{ opportunityAId: o.id }, { opportunityBId: o.id }] } })
    await db.evidence.deleteMany({ where: { subjectType: 'OPPORTUNITY', subjectId: o.id } })
    await db.task.updateMany({ where: { relatedType: 'OPPORTUNITY', relatedId: o.id }, data: { relatedType: null, relatedId: null } })
    await db.opportunity.delete({ where: { id: o.id } })
  }
  console.log('PW- opportunities deleted:', pwOpps.length)

  const pwTasks = await db.task.deleteMany({ where: { OR: [{ title: { startsWith: 'PW-' } }, { title: { startsWith: 'pw-' } }] } })
  console.log('PW- tasks deleted:', pwTasks.count)

  const pwContacts = await deleteContacts(['PW-', 'pw-'])
  console.log('PW- contacts deleted:', pwContacts.count)
}
main().then(() => process.exit(0)).catch(e => { console.error(e); process.exit(1) })
