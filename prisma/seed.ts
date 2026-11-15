/**
 * NEXORA seed — realistic two-partner Gulf business dataset.
 * Run: bunx prisma db push && bun prisma/seed.ts
 */
import { PrismaClient } from '@prisma/client'

const db = new PrismaClient()

const daysAgo = (n: number) => new Date(Date.now() - n * 24 * 60 * 60 * 1000)
const daysAhead = (n: number) => new Date(Date.now() + n * 24 * 60 * 60 * 1000)

async function main() {
  await db.auditLog.deleteMany()
  await db.ledgerEntry.deleteMany()
  await db.commissionAgreement.deleteMany()
  await db.dealParticipant.deleteMany()
  await db.deal.deleteMany()
  await db.introduction.deleteMany()
  await db.match.deleteMany()
  await db.task.deleteMany()
  await db.evidence.deleteMany()
  await db.inboxItem.deleteMany()
  await db.opportunityCollaborator.deleteMany()
  await db.opportunity.deleteMany()
  await db.relationship.deleteMany()
  await db.contact.deleteMany()
  await db.company.deleteMany()
  await db.user.deleteMany()

  // ---------- Users (two partners) ----------
  const khalid = await db.user.create({
    data: { email: 'khalid@nexora.sa', name: 'Khalid Al-Rashid', title: 'Managing Partner', hue: 215 },
  })
  const sarah = await db.user.create({
    data: { email: 'sarah@nexora.sa', name: 'Sarah Al-Otaibi', title: 'Partner, Investments', hue: 165 },
  })
  const partners = [khalid.id, sarah.id]

  // ---------- Companies ----------
  const acme = await db.company.create({ data: { name: 'Horizon Logistics Group', industry: 'Logistics & Supply Chain', location: 'Riyadh', website: 'horizonlogistics.sa', ownerId: khalid.id } })
  const nova = await db.company.create({ data: { name: 'Nova Foods Industries', industry: 'Food Manufacturing', location: 'Jeddah', website: 'novafoods.com', ownerId: sarah.id } })
  const rayd = await db.company.create({ data: { name: 'Rayd Capital', industry: 'Venture Capital', location: 'Riyadh', website: 'raydcapital.sa', ownerId: khalid.id } })
  const tam = await db.company.create({ data: { name: 'Tamkeen Metals', industry: 'Metals Trading', location: 'Dammam', ownerId: sarah.id, visibility: 'SHARED' } })
  const orient = await db.company.create({ data: { name: 'Orient Trading Est.', industry: 'General Trading', location: 'Riyadh', ownerId: khalid.id } })

  // ---------- Contacts (mixed private/shared, EN + AR) ----------
  const c = async (data: any) => await db.contact.create({ data })

  const fahad = await c({ name: 'Fahad Al-Ghamdi', title: 'Chief Supply Chain Officer', email: 'fahad@horizonlogistics.sa', phone: '+966 50 111 2233', city: 'Riyadh', companyId: acme.id, ownerId: khalid.id, visibility: 'SHARED', tags: JSON.stringify(['logistics', 'key-account']), notes: 'Prefers WhatsApp. Decides with CFO.' })
  const maha = await c({ name: 'Maha Al-Sudairi', title: 'Investment Director', email: 'maha@raydcapital.sa', phone: '+966 55 444 8890', city: 'Riyadh', companyId: rayd.id, ownerId: khalid.id, visibility: 'PRIVATE', tags: JSON.stringify(['investor']), notes: 'Only contact through Khalid. Sensitive: evaluating competitor fund.' })
  const yousef = await c({ name: 'Yousef Barakat', title: 'Export Manager', email: 'yousef@novafoods.com', phone: '+966 54 909 1200', city: 'Jeddah', companyId: nova.id, ownerId: sarah.id, visibility: 'SHARED', tags: JSON.stringify(['food-export']), language: 'AR' })
  const layla = await c({ name: 'ليلى الحربي', title: 'مديرة المشتريات', phone: '+966 56 331 7788', city: 'الدمام', companyId: tam.id, ownerId: sarah.id, visibility: 'PRIVATE', tags: JSON.stringify(['metals', 'buyer']), language: 'AR' })
  const tariq = await c({ name: 'Tariq bin Salem', title: 'Managing Director', email: 'tariq@orienttrading.sa', phone: '+966 50 777 6612', city: 'Riyadh', companyId: orient.id, ownerId: khalid.id, visibility: 'SHARED', tags: JSON.stringify(['distributor']) })
  const noor = await c({ name: 'Noor Al-Qahtani', title: 'Head of Procurement', email: 'noor@tamkeen.sa', phone: '+966 53 202 4455', city: 'Dammam', companyId: tam.id, ownerId: sarah.id, visibility: 'SHARED', tags: JSON.stringify(['procurement']) })
  const omar = await c({ name: 'Omar Haddad', title: 'Freight Forwarder', phone: '+966 59 818 3322', city: 'Jeddah', ownerId: khalid.id, visibility: 'PRIVATE', tags: JSON.stringify(['freight']), notes: 'Personal relationship — met at Riyadh Maritime 2024.' })
  const reem = await c({ name: 'Reem Al-Dossary', title: 'Partner', email: 'reem@alsalem-law.sa', city: 'Riyadh', ownerId: sarah.id, visibility: 'SHARED', tags: JSON.stringify(['legal', 'advisor']) })

  // ---------- Relationships (who-knows-who graph) ----------
  await db.relationship.createMany({
    data: [
      { fromContactId: fahad.id, toContactId: tariq.id, kind: 'client', strength: 4, ownerUserId: khalid.id, note: 'Fahad introduced Tariq to Horizon in 2023.' },
      { fromContactId: fahad.id, toContactId: omar.id, kind: 'colleague', strength: 3, ownerUserId: khalid.id },
      { fromContactId: maha.id, toContactId: fahad.id, kind: 'colleague', strength: 2, ownerUserId: khalid.id, note: 'Rayd Capital co-invested with Horizon.' },
      { fromContactId: tariq.id, toContactId: layla.id, kind: 'supplier', strength: 4, ownerUserId: sarah.id, note: 'Orient supplies Tamkeen Metals quarterly.' },
      { fromContactId: noor.id, toContactId: reem.id, kind: 'friend', strength: 5, ownerUserId: sarah.id },
      { fromContactId: yousef.id, toContactId: tariq.id, kind: 'partner', strength: 3, ownerUserId: sarah.id },
    ],
  })

  // ---------- Opportunities ----------
  const o = (data: any) => db.opportunity.create({ data })
  const oppBuyerHorizon = await o({
    title: 'Horizon seeks cold-chain 3PL partner in KSA',
    category: 'BUYER',
    description: 'Horizon Logistics is procuring a long-term cold-chain distribution partner for Central Province expansion.',
    requirements: '3PL license, 12k pallet capacity, Riyadh base, food-safety certified',
    offer: '5-year distribution contract',
    budgetCents: 850000000, // SAR 8,500,000
    currency: 'SAR',
    location: 'Riyadh',
    timeline: 'Q3 2025',
    status: 'OPEN', priority: 'HIGH',
    source: 'WhatsApp call with Fahad',
    ownerId: khalid.id, visibility: 'SHARED', contactId: fahad.id,
  })
  const oppSellerNova = await o({
    title: 'Nova Foods offers GCC-wide distribution capacity',
    category: 'SELLER',
    description: 'Nova Foods has surplus chilled production capacity and seeks regional 3PL distribution partners.',
    requirements: null,
    offer: 'Chilled & frozen FMCG volume, exclusive territory rights',
    budgetCents: 600000000, // SAR 6,000,000 expected annual contract value
    currency: 'SAR',
    location: 'Jeddah / GCC',
    timeline: 'H2 2025',
    status: 'OPEN', priority: 'HIGH',
    source: 'Nova Foods investor deck',
    ownerId: sarah.id, visibility: 'SHARED', contactId: yousef.id,
  })
  const oppInvestor = await o({
    title: 'Rayd Capital looking at logistics-tech seed deals',
    category: 'INVESTOR',
    description: 'Maha is deploying a logistics technology seed allocation, tickets SAR 2-4M.',
    requirements: 'KSA-registered, MVP live, logistics vertical',
    offer: 'Seed ticket SAR 2-4M + network access',
    budgetCents: 400000000,
    currency: 'SAR',
    location: 'Riyadh',
    timeline: 'Rolling',
    status: 'OPEN', priority: 'URGENT',
    source: 'Private meeting',
    ownerId: khalid.id, visibility: 'PRIVATE', contactId: maha.id,
  })
  const oppMetals = await o({
    title: 'Tamkeen Metals buying aluminum scrap monthly',
    category: 'BUYER',
    description: 'Tamkeen procures 300-500t of aluminum scrap per month for Dammam facility.',
    requirements: 'Purity 99.7%+, delivered Dammam',
    offer: 'Monthly supply contract',
    budgetCents: 180000000,
    currency: 'SAR',
    location: 'Dammam',
    timeline: 'Immediate',
    status: 'OPEN', priority: 'MEDIUM',
    source: 'Layla call',
    ownerId: sarah.id, visibility: 'PRIVATE', contactId: layla.id,
  })
  const oppPartnership = await o({
    title: 'Orient Trading wants customs-brokerage partnership',
    category: 'PARTNERSHIP',
    description: 'Tariq proposes a joint customs-brokerage offering for importing clients.',
    requirements: null,
    offer: 'Brokerage licenses in 4 ports + client base',
    budgetCents: null, currency: 'SAR',
    location: 'Riyadh / Jeddah',
    timeline: '2025',
    status: 'NEGOTIATION', priority: 'MEDIUM',
    source: 'Coffee meeting',
    ownerId: khalid.id, visibility: 'SHARED', contactId: tariq.id,
  })

  await db.opportunityCollaborator.create({
    data: { opportunityId: oppBuyerHorizon.id, userId: sarah.id, role: 'COLLABORATOR' },
  })

  // ---------- Inbox (capture sources preserved) ----------
  await db.inboxItem.createMany({
    data: [
      {
        channel: 'WHATSAPP', senderName: 'Fahad Al-Ghamdi', senderInfo: '+966 50 111 2233',
        subject: null,
        content: 'Khalid, board approved the cold-chain budget today. We can sign a 5-year term if the partner covers Riyadh + Qassim. Send me candidates this week.',
        originalRef: 'wa:msg:ABCD-9931',
        status: 'NEW', ownerId: khalid.id, contactId: fahad.id, receivedAt: daysAgo(1),
      },
      {
        channel: 'VOICE', senderName: 'Sarah Al-Otaibi', senderInfo: 'voice-note-2025-06-04.m4a',
        subject: 'Voice note after Layla meeting',
        content: 'Meeting note: Layla confirms Tamkeen needs 300 to 500 tons of aluminum scrap monthly, purity above 99.7 percent, delivered to Dammam. Payment terms 30 days. She wants supplier references.',
        originalRef: 'voice:2025-06-04:layla',
        status: 'PROCESSED', ownerId: sarah.id, contactId: layla.id, receivedAt: daysAgo(4),
      },
      {
        channel: 'MANUAL', senderName: 'Tariq bin Salem', senderInfo: 'coffee meeting note',
        subject: 'Customs brokerage partnership idea',
        content: 'Tariq proposes merging Orient brokerage licenses with our client base for a joint customs offering across Jeddah Islamic Port and King Abdulaziz Port.',
        status: 'NEW', ownerId: khalid.id, contactId: tariq.id, receivedAt: daysAgo(2),
      },
      {
        channel: 'DOCUMENT', senderName: 'Nova Foods Industries', senderInfo: 'nova-capacity-deck.pdf',
        subject: 'Nova Foods GCC distribution deck',
        content: 'Deck summary: 40,000 sqm chilled capacity in Jeddah, seeking 3PL partners across GCC, exclusive territory rights available, target contract value SAR 4-6M annually.',
        originalRef: 'doc:nova-deck-v3',
        status: 'PROCESSED', ownerId: sarah.id, contactId: yousef.id, receivedAt: daysAgo(6),
      },
    ],
  })

  // ---------- Evidence ----------
  await db.evidence.createMany({
    data: [
      { subjectType: 'OPPORTUNITY', subjectId: oppBuyerHorizon.id, kind: 'message', content: 'Board approved cold-chain budget; 5-year term; Riyadh + Qassim coverage required.', sourceRef: 'Inbox wa:msg:ABCD-9931', origin: 'AI_EXTRACTED', status: 'UNVERIFIED', confidence: 88, createdBy: khalid.id },
      { subjectType: 'OPPORTUNITY', subjectId: oppMetals.id, kind: 'transcription', content: '300-500t monthly aluminum scrap, purity 99.7%+, Dammam delivery, 30-day payment terms.', sourceRef: 'Voice note 2025-06-04', origin: 'AI_EXTRACTED', status: 'VERIFIED', confidence: 92, createdBy: sarah.id, reviewerId: sarah.id, verifiedAt: daysAgo(3) },
      { subjectType: 'CONTACT', subjectId: maha.id, kind: 'note', content: 'Rayd deploying SAR 15M logistics seed allocation this year.', sourceRef: 'Private meeting notes', origin: 'USER_PROVIDED', status: 'VERIFIED', createdBy: khalid.id, reviewerId: khalid.id, verifiedAt: daysAgo(10) },
      { subjectType: 'OPPORTUNITY', subjectId: oppSellerNova.id, kind: 'document', content: 'Nova chilled capacity 40,000 sqm Jeddah; exclusive territory rights offered.', sourceRef: 'nova-capacity-deck.pdf', origin: 'AI_EXTRACTED', status: 'DISPUTED', confidence: 74, createdBy: sarah.id },
    ],
  })

  // ---------- Tasks ----------
  await db.task.createMany({
    data: [
      { title: 'Send Fahad three cold-chain partner candidates', dueAt: daysAhead(2), priority: 'URGENT', assigneeId: khalid.id, createdById: khalid.id, relatedType: 'OPPORTUNITY', relatedId: oppBuyerHorizon.id },
      { title: 'Follow up: Layla supplier references', dueAt: daysAhead(1), priority: 'HIGH', assigneeId: sarah.id, createdById: sarah.id, relatedType: 'OPPORTUNITY', relatedId: oppMetals.id },
      { title: 'Review Rayd logistics-tech pipeline with Maha', dueAt: daysAhead(5), priority: 'MEDIUM', assigneeId: khalid.id, createdById: khalid.id, relatedType: 'OPPORTUNITY', relatedId: oppInvestor.id },
      { title: 'Share Nova capacity deck with Horizon ops', dueAt: daysAgo(1), priority: 'HIGH', assigneeId: sarah.id, createdById: sarah.id, relatedType: 'OPPORTUNITY', relatedId: oppSellerNova.id },
      { title: 'Draft customs partnership term sheet', dueAt: daysAhead(7), priority: 'MEDIUM', assigneeId: khalid.id, createdById: sarah.id, relatedType: 'OPPORTUNITY', relatedId: oppPartnership.id, status: 'OPEN' },
    ],
  })

  // ---------- Deal Room: settled commission example ----------
  const deal1 = await db.deal.create({
    data: {
      title: 'Tamkeen × Orient aluminum supply agreement',
      opportunityId: oppMetals.id, ownerId: sarah.id, counterparty: 'Tamkeen Metals',
      valueCents: 120000000, currency: 'SAR', status: 'WON', closedAt: daysAgo(5),
    },
  })
  await db.dealParticipant.createMany({
    data: [
      { dealId: deal1.id, userId: sarah.id, role: 'LEAD', sharePercent: 70 },
      { dealId: deal1.id, userId: khalid.id, role: 'INTRODUCER', sharePercent: 30 },
    ],
  })
  await db.commissionAgreement.createMany({
    data: [
      { dealId: deal1.id, userId: sarah.id, percent: 40, basis: 'collected' },
      { dealId: deal1.id, userId: khalid.id, percent: 20, basis: 'collected' },
    ],
  })
  await db.ledgerEntry.createMany({
    data: [
      { dealId: deal1.id, type: 'EXPECTED', amountCents: 120000000, currency: 'SAR', note: 'Contract value SAR 1,200,000 — first year', actorId: sarah.id, createdAt: daysAgo(14) },
      { dealId: deal1.id, type: 'AGREEMENT', amountCents: 0, currency: 'SAR', note: 'Commission split: Sarah 40%, Khalid 20% of collected', actorId: sarah.id, createdAt: daysAgo(13) },
      { dealId: deal1.id, type: 'EARNED', amountCents: 6000000, currency: 'SAR', note: 'Commission pool earned on signed contract (5%)', actorId: sarah.id, createdAt: daysAgo(5) },
      { dealId: deal1.id, type: 'PAYMENT', amountCents: 3000000, currency: 'SAR', note: 'First client payment received (50%)', actorId: sarah.id, createdAt: daysAgo(4) },
    ],
  })

  const deal2 = await db.deal.create({
    data: {
      title: 'Horizon cold-chain 3PL mandate',
      opportunityId: oppBuyerHorizon.id, ownerId: khalid.id, counterparty: 'Horizon Logistics Group',
      valueCents: 425000000, currency: 'SAR', status: 'ACTIVE',
    },
  })
  await db.dealParticipant.create({ data: { dealId: deal2.id, userId: khalid.id, role: 'LEAD', sharePercent: 100 } })

  // ---------- Introduction example ----------
  await db.introduction.create({
    data: { fromUserId: sarah.id, targetContactId: layla.id, viaContactId: tariq.id, opportunityId: oppMetals.id, message: 'Ask Tariq to arrange a direct call with Layla about scrap volumes.', status: 'REQUESTED' },
  })

  // ---------- Audit trail ----------
  await db.auditLog.createMany({
    data: [
      { userId: khalid.id, action: 'opportunity.create', entity: 'Opportunity', entityId: oppBuyerHorizon.id, meta: JSON.stringify({ title: oppBuyerHorizon.title }), createdAt: daysAgo(2) },
      { userId: khalid.id, action: 'opportunity.share', entity: 'Opportunity', entityId: oppBuyerHorizon.id, meta: JSON.stringify({ with: sarah.email }), createdAt: daysAgo(2) },
      { userId: sarah.id, action: 'ledger.append', entity: 'LedgerEntry', entityId: deal1.id, meta: JSON.stringify({ type: 'PAYMENT', amountCents: 3000000 }), createdAt: daysAgo(4) },
    ],
  })

  console.log('Seed complete:', { khalid: khalid.id, sarah: sarah.id })
}

main()
  .catch((e) => { console.error(e); process.exit(1) })
  .finally(() => db.$disconnect())
