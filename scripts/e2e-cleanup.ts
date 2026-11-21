import { db } from '@/lib/db'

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
  const contacts = await db.contact.deleteMany({ where: { OR: [{ name: { startsWith: 'E2E-' } }, { name: { startsWith: 'e2e-' } }] } })
  console.log('opps deleted:', opps.count, 'contacts deleted:', contacts.count)
  const remaining = await db.deal.count()
  console.log('deals remaining:', remaining)
}
main().then(() => process.exit(0)).catch(e => { console.error(e); process.exit(1) })
