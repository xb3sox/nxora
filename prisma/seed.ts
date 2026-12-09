/**
 * NEXORA seed — realistic two-partner Gulf business dataset (rich).
 *
 * Conventions preserved from the original seed:
 *   - money stored as integer minor units (SAR cents/halalas) for decimal-safe math
 *   - helpers daysAgo/daysAhead, section-per-domain, mixed EN + AR content
 *   - the two partners are UPSERTED by email (stable ids → session cookies survive)
 *   - every other product table is wiped and rebuilt on each run
 *
 * Run: bun prisma/seed.ts   (refuses a non-empty DB or production unless NEXORA_SEED_FORCE=1)
 * Then: bun prisma/seed-mission-control.ts
 */
import { PrismaClient } from '@prisma/client'
import { seedForced, seedPrincipalsOnly, seedRefusal } from './seed-guard'

const db = new PrismaClient()

const daysAgo = (n: number) => new Date(Date.now() - n * 24 * 60 * 60 * 1000)
const daysAhead = (n: number) => new Date(Date.now() + n * 24 * 60 * 60 * 1000)
const J = (v: unknown) => JSON.stringify(v)

async function main() {
  // ---------- guard: this seed is destructive (see prisma/seed-guard.ts) ----------
  const counts = await Promise.all([
    db.contact.count(), db.company.count(), db.opportunity.count(), db.deal.count(),
    db.ledgerEntry.count(), db.auditLog.count(), db.inboxItem.count(), db.evidence.count(),
  ])
  const refusal = seedRefusal({
    nodeEnv: process.env.NODE_ENV,
    force: seedForced(process.argv.slice(2), process.env),
    productRows: counts.reduce((a, b) => a + b, 0),
  })
  if (refusal) {
    console.error(`[seed] ${refusal}`)
    process.exit(1)
  }

  // ---------- wipe product tables (users are upserted, never deleted) ----------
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

  // ---------- Users (the two real principals — synced in place, ids pinned) ----------
  // Identity per founder statement: Ibrahem Darmosh (the connector, WhatsApp-native
  // network) and Basem Sufan (technology). Fixed ids keep sessions and ownership
  // stable across reseeds; this replaces the former demo identities.
  // Reconciliation order: by pinned id → rename in place (sessions survive);
  // then by email → adopt; otherwise create fresh.
  const principal = async (id: string, email: string, name: string, nameAr: string, title: string, titleAr: string, hue: number) => {
    const byId = await db.user.findUnique({ where: { id } })
    if (byId) return db.user.update({ where: { id }, data: { email, name, nameAr, title, titleAr, hue } })
    const byEmail = await db.user.findUnique({ where: { email } })
    if (byEmail) return db.user.update({ where: { id: byEmail.id }, data: { name, nameAr, title, titleAr, hue } })
    return db.user.create({ data: { id, email, name, nameAr, title, titleAr, hue } })
  }
  const ibrahem = await principal('cmwicuxgy0000smf997595q6l', 'ibrahem@nexora.sa', 'Ibrahem Darmosh', 'إبراهيم دارموش', 'Managing Partner', 'شريك إداري', 215)
  const basem = await principal('cmwicuxh00001smf9elrgbblr', 'basem@nexora.sa', 'Basem Sufan', 'باسم صُفّان', 'Founder & Technology', 'المؤسس والمسؤول عن التقنية', 165)

  // Production template (D63): the partners exist, nothing else is created.
  if (seedPrincipalsOnly(process.env)) {
    console.log('Seed complete (principals only, no demo data):', { ibrahem: ibrahem.id, basem: basem.id })
    return
  }

  // ---------- Companies (14, Gulf-wide: Riyadh/Jeddah/Dammam/Khobar/Dubai) ----------
  const horizon = await db.company.create({ data: { name: 'Horizon Logistics Group', nameAr: 'مجموعة هورايزن للخدمات اللوجستية', industry: 'Logistics & Supply Chain', location: 'Riyadh', website: 'horizonlogistics.sa', ownerId: ibrahem.id, visibility: 'SHARED' } })
  const nova = await db.company.create({ data: { name: 'Nova Foods Industries', nameAr: 'صناعات نوفا الغذائية', industry: 'Food Manufacturing', location: 'Jeddah', website: 'novafoods.com', ownerId: basem.id, visibility: 'SHARED' } })
  const rayd = await db.company.create({ data: { name: 'Rayd Capital', nameAr: 'رائد كابيتال', industry: 'Venture Capital', location: 'Riyadh', website: 'raydcapital.sa', ownerId: ibrahem.id, visibility: 'PRIVATE' } })
  const tamkeen = await db.company.create({ data: { name: 'Tamkeen Metals', nameAr: 'تمكين للمعادن', industry: 'Metals Trading', location: 'Dammam', website: 'tamkeen.sa', ownerId: basem.id, visibility: 'SHARED' } })
  const orient = await db.company.create({ data: { name: 'Orient Trading Est.', nameAr: 'مؤسسة الشرق التجارية', industry: 'General Trading', location: 'Riyadh', website: 'orienttrading.sa', ownerId: ibrahem.id, visibility: 'SHARED' } })
  const alsalem = await db.company.create({ data: { name: 'AlSalem & Partners Law Firm', nameAr: 'مكتب السالم وشركاه للمحاماة', industry: 'Legal Services', location: 'Riyadh', website: 'alsalem-law.sa', ownerId: basem.id, visibility: 'SHARED' } })
  const binaa = await db.company.create({ data: { name: 'Binaa Construction Co.', nameAr: 'شركة بناء للإنشاءات', industry: 'Construction', location: 'Riyadh', website: 'binaaconstruction.sa', ownerId: ibrahem.id, visibility: 'PRIVATE' } })
  const wathaq = await db.company.create({ data: { name: 'Wathaq Fintech', nameAr: 'وثاق للتقنية المالية', industry: 'Financial Technology', location: 'Riyadh', website: 'wathaq.sa', ownerId: basem.id, visibility: 'SHARED' } })
  const shifa = await db.company.create({ data: { name: 'Shifa Medical Group', nameAr: 'مجموعة الشفاء الطبية', industry: 'Healthcare', location: 'Jeddah', website: 'shifamed.sa', ownerId: ibrahem.id, visibility: 'SHARED' } })
  const emaargulf = await db.company.create({ data: { name: 'Emaar Gulf Real Estate', nameAr: 'إعمار الخليج العقارية', industry: 'Real Estate', location: 'Dubai', website: 'emaargulf.ae', ownerId: basem.id, visibility: 'SHARED' } })
  const alrayan = await db.company.create({ data: { name: 'Souq Al-Rayan Retail', nameAr: 'أسواق الريان التجارية', industry: 'Retail', location: 'Khobar', website: 'alrayanretail.sa', ownerId: ibrahem.id, visibility: 'PRIVATE' } })
  const sadara = await db.company.create({ data: { name: 'Sadara IT Services', nameAr: 'سدارة لخدمات تقنية المعلومات', industry: 'IT Services & Consulting', location: 'Riyadh', website: 'sadara-it.sa', ownerId: basem.id, visibility: 'SHARED' } })
  const mawred = await db.company.create({ data: { name: 'Mawred Business Intermediaries', nameAr: 'موارد لوساطة الأعمال', industry: 'Business Intermediation', location: 'Riyadh', website: 'mawred.sa', ownerId: ibrahem.id, visibility: 'SHARED' } })
  const iceline = await db.company.create({ data: { name: 'Iceline Cold Chain Logistics', nameAr: 'آيسلاين للخدمات اللوجستية المبردة', industry: 'Cold Chain Logistics', location: 'Riyadh / Dammam', website: 'iceline.sa', ownerId: basem.id, visibility: 'SHARED' } })

  // ---------- Contacts (29, mixed EN/AR, private/shared) ----------
  const c = async (data: any) => await db.contact.create({ data })

  // Horizon Logistics (Ibrahem)
  const fahad = await c({ name: 'Fahad Al-Ghamdi', nameAr: 'فهد الغامدي', title: 'Chief Supply Chain Officer', titleAr: 'الرئيس التنفيذي لسلسلة الإمداد', email: 'fahad@horizonlogistics.sa', phone: '+966 50 111 2233', city: 'Riyadh', companyId: horizon.id, ownerId: ibrahem.id, visibility: 'SHARED', tags: JSON.stringify(['logistics', 'key-account']), notes: 'Prefers WhatsApp. Decides with CFO on anything above SAR 2M.' })
  const sunil = await c({ name: 'Sunil Nair', nameAr: 'سونيل ناير', title: 'Fleet Operations Manager', titleAr: 'مدير عمليات الأسطول', email: 'sunil@horizonlogistics.sa', phone: '+966 55 672 1100', city: 'Riyadh', companyId: horizon.id, ownerId: ibrahem.id, visibility: 'PRIVATE', tags: JSON.stringify(['logistics', 'operations']) })

  // Nova Foods (Basem)
  const yousef = await c({ name: 'Yousef Barakat', nameAr: 'يوسف بركات', title: 'Export Manager', titleAr: 'مدير التصدير', email: 'yousef@novafoods.com', phone: '+966 54 909 1200', city: 'Jeddah', companyId: nova.id, ownerId: basem.id, visibility: 'SHARED', tags: JSON.stringify(['food-export']) })
  const hind = await c({ name: 'Hind Al-Zahrani', nameAr: 'هند الزهراني', title: 'Key Account Manager', titleAr: 'مديرة الحسابات الرئيسية', email: 'hind@novafoods.com', phone: '+966 56 118 4022', city: 'Jeddah', companyId: nova.id, ownerId: basem.id, visibility: 'SHARED', tags: JSON.stringify(['fmcg', 'retail']) })
  const salem = await c({ name: 'Salem Al-Qahtani', nameAr: 'سالم القحطاني', title: 'Regional Sales Manager', titleAr: 'مدير المبيعات الإقليمي', email: 'salem@novafoods.com', phone: '+966 55 937 6610', city: 'جدة', companyId: nova.id, ownerId: basem.id, visibility: 'PRIVATE', tags: JSON.stringify(['food', 'gcc']), language: 'AR' })

  // Rayd Capital (Ibrahem)
  const maha = await c({ name: 'Maha Al-Sudairi', nameAr: 'مها السديري', title: 'Investment Director', titleAr: 'مديرة الاستثمار', email: 'maha@raydcapital.sa', phone: '+966 55 444 8890', city: 'Riyadh', companyId: rayd.id, ownerId: ibrahem.id, visibility: 'PRIVATE', tags: JSON.stringify(['investor']), notes: 'Only contact through Ibrahem. Sensitive: evaluating a competitor fund.' })
  const faisal = await c({ name: 'Faisal Al-Ibrahim', nameAr: 'فيصل الإبراهيم', title: 'General Partner', titleAr: 'شريك عام', email: 'faisal@raydcapital.sa', phone: '+966 50 342 7788', city: 'Riyadh', companyId: rayd.id, ownerId: ibrahem.id, visibility: 'SHARED', tags: JSON.stringify(['investor', 'vc']) })

  // Tamkeen Metals (Basem)
  const layla = await c({ name: 'Layla Al-Harbi', nameAr: 'ليلى الحربي', title: 'Purchasing Manager', titleAr: 'مديرة المشتريات', phone: '+966 56 331 7788', city: 'الدمام', companyId: tamkeen.id, ownerId: basem.id, visibility: 'PRIVATE', tags: JSON.stringify(['metals', 'buyer']), language: 'AR', notes: 'Prefers WhatsApp contact — mornings only.', notesAr: 'تفضّل التواصل عبر واتساب صباحاً فقط.' })
  const noor = await c({ name: 'Noor Al-Qahtani', nameAr: 'نور القحطاني', title: 'Head of Procurement', titleAr: 'رئيسة قسم المشتريات', email: 'noor@tamkeen.sa', phone: '+966 53 202 4455', city: 'Dammam', companyId: tamkeen.id, ownerId: basem.id, visibility: 'SHARED', tags: JSON.stringify(['procurement']) })
  const mansour = await c({ name: 'Mansour Al-Amri', nameAr: 'منصور العمري', title: 'Warehouse Operations Manager', titleAr: 'مدير عمليات المستودعات', email: 'mansour@tamkeen.sa', phone: '+966 59 224 8811', city: 'Dammam', companyId: tamkeen.id, ownerId: basem.id, visibility: 'PRIVATE', tags: JSON.stringify(['metals', 'warehouse']) })

  // Orient Trading (Ibrahem)
  const tariq = await c({ name: 'Tariq bin Salem', nameAr: 'طارق بن سالم', title: 'Managing Director', titleAr: 'العضو المنتدب', email: 'tariq@orienttrading.sa', phone: '+966 50 777 6612', city: 'Riyadh', companyId: orient.id, ownerId: ibrahem.id, visibility: 'SHARED', tags: JSON.stringify(['distributor']) })
  const waleed = await c({ name: 'Waleed Nasser', nameAr: 'وليد ناصر', title: 'Customs Brokerage Manager', titleAr: 'مدير التخليص الجمركي', email: 'waleed@orienttrading.sa', phone: '+966 55 613 9944', city: 'Riyadh', companyId: orient.id, ownerId: ibrahem.id, visibility: 'PRIVATE', tags: JSON.stringify(['customs']) })

  // AlSalem Law (Basem)
  const reem = await c({ name: 'Reem Al-Dossary', nameAr: 'ريم الدوسري', title: 'Partner', titleAr: 'شريكة', email: 'reem@alsalem-law.sa', phone: '+966 50 921 3345', city: 'Riyadh', companyId: alsalem.id, ownerId: basem.id, visibility: 'SHARED', tags: JSON.stringify(['legal', 'advisor']) })
  const abdulaziz = await c({ name: 'Abdulaziz Al-Salem', nameAr: 'عبدالعزيز السالم', title: 'Senior Associate', titleAr: 'محامٍ أول', email: 'a.salem@alsalem-law.sa', phone: '+966 53 770 1212', city: 'Riyadh', companyId: alsalem.id, ownerId: basem.id, visibility: 'PRIVATE', tags: JSON.stringify(['legal']) })

  // Binaa Construction (Ibrahem)
  const saud = await c({ name: 'Eng. Saud Al-Mutlaq', nameAr: 'المهندس سعود المطلك', title: 'Chief Executive Officer', titleAr: 'الرئيس التنفيذي', email: 'saud@binaaconstruction.sa', phone: '+966 55 208 6600', city: 'Riyadh', companyId: binaa.id, ownerId: ibrahem.id, visibility: 'SHARED', tags: JSON.stringify(['construction', 'decision-maker']) })
  const mashal = await c({ name: 'Mashal Al-Otaibi', nameAr: 'مشعل العتيبي', title: 'Procurement Manager', titleAr: 'مدير المشتريات', email: 'mashal@binaaconstruction.sa', phone: '+966 59 401 5522', city: 'الرياض', companyId: binaa.id, ownerId: ibrahem.id, visibility: 'PRIVATE', tags: JSON.stringify(['construction', 'procurement']), language: 'AR' })

  // Wathaq Fintech (Basem)
  const lama = await c({ name: 'Lama Al-Sherif', nameAr: 'لمى الشريف', title: 'Chief Compliance Officer', titleAr: 'رئيسة الامتثال', email: 'lama@wathaq.sa', phone: '+966 56 604 7790', city: 'Riyadh', companyId: wathaq.id, ownerId: basem.id, visibility: 'SHARED', tags: JSON.stringify(['fintech', 'compliance']) })
  const karim = await c({ name: 'Karim Halabi', nameAr: 'كريم حلبي', title: 'Head of Partnerships', titleAr: 'رئيس الشراكات', email: 'karim@wathaq.sa', phone: '+966 50 389 4401', city: 'Riyadh', companyId: wathaq.id, ownerId: basem.id, visibility: 'PRIVATE', tags: JSON.stringify(['fintech', 'payments']) })

  // Shifa Medical (Ibrahem)
  const bassem = await c({ name: 'Dr. Bassem Qureshi', nameAr: 'د. باسم قريشي', title: 'Medical Director', titleAr: 'المدير الطبي', email: 'b.qureshi@shifamed.sa', phone: '+966 55 118 2299', city: 'Jeddah', companyId: shifa.id, ownerId: ibrahem.id, visibility: 'SHARED', tags: JSON.stringify(['healthcare']) })
  const rania = await c({ name: 'Rania Fadel', nameAr: 'رانيا فاضل', title: 'Procurement Lead', titleAr: 'مسؤولة المشتريات', email: 'rania@shifamed.sa', phone: '+966 56 915 3310', city: 'Jeddah', companyId: shifa.id, ownerId: ibrahem.id, visibility: 'PRIVATE', tags: JSON.stringify(['healthcare', 'procurement']) })

  // Emaar Gulf Real Estate (Basem, Dubai)
  const hassan = await c({ name: 'Hassan Al-Marzouqi', nameAr: 'حسن المرزوقي', title: 'Director of Investments', titleAr: 'مدير الاستثمارات', email: 'hassan@emaargulf.ae', phone: '+971 50 622 8813', city: 'Dubai', companyId: emaargulf.id, ownerId: basem.id, visibility: 'SHARED', tags: JSON.stringify(['realestate', 'uae']) })
  const mariam = await c({ name: 'Mariam Al-Balushi', nameAr: 'مريم البلوشي', title: 'Business Development Manager', titleAr: 'مديرة تطوير الأعمال', email: 'mariam@emaargulf.ae', phone: '+971 55 340 7719', city: 'دبي', companyId: emaargulf.id, ownerId: basem.id, visibility: 'PRIVATE', tags: JSON.stringify(['realestate']), language: 'AR' })

  // Souq Al-Rayan Retail (Ibrahem, Khobar)
  const nawaf = await c({ name: 'Nawaf Al-Dossari', nameAr: 'نواف الدوسري', title: 'General Manager', titleAr: 'المدير العام', email: 'nawaf@alrayanretail.sa', phone: '+966 53 800 4477', city: 'الخبر', companyId: alrayan.id, ownerId: ibrahem.id, visibility: 'SHARED', tags: JSON.stringify(['retail', 'fmcg']), language: 'AR' })
  const ghada = await c({ name: 'Ghada Al-Anazi', nameAr: 'غادة العنزي', title: 'Marketing Manager', titleAr: 'مديرة التسويق', email: 'ghada@alrayanretail.sa', phone: '+966 55 207 9933', city: 'الخبر', companyId: alrayan.id, ownerId: ibrahem.id, visibility: 'PRIVATE', tags: JSON.stringify(['retail', 'marketing']), language: 'AR' })

  // Sadara IT (Basem)
  const ziyad = await c({ name: 'Ziyad Al-Suwailem', nameAr: 'زياد السويلم', title: 'Head of Digital Solutions', titleAr: 'رئيس الحلول الرقمية', email: 'ziyad@sadara-it.sa', phone: '+966 54 330 8890', city: 'Riyadh', companyId: sadara.id, ownerId: basem.id, visibility: 'SHARED', tags: JSON.stringify(['itservices', 'saas']) })

  // Mawred Intermediaries (Ibrahem)
  const badr = await c({ name: 'Badr Al-Shammari', nameAr: 'بدر الشمري', title: 'Senior Business Intermediary', titleAr: 'وسيط أعمال أول', email: 'badr@mawred.sa', phone: '+966 50 644 3311', city: 'الرياض', companyId: mawred.id, ownerId: ibrahem.id, visibility: 'SHARED', tags: JSON.stringify(['intermediary', 'gcc']), language: 'AR' })

  // Iceline Cold Chain (Basem)
  const nasser = await c({ name: 'Nasser Al-Qahtani', nameAr: 'ناصر القحطاني', title: 'Chief Executive Officer', titleAr: 'الرئيس التنفيذي', email: 'nasser@iceline.sa', phone: '+966 55 771 2244', city: 'Riyadh', companyId: iceline.id, ownerId: basem.id, visibility: 'SHARED', tags: JSON.stringify(['logistics', 'cold-chain']) })

  // Gulf Recycling Partners (Ibrahem) + Wasl (Basem) — prospect companies, no company record yet
  const mohsen = await c({ name: 'Mohsen Al-Anzi', nameAr: 'محسن العنزي', title: 'Sourcing Manager', titleAr: 'مدير التوريد', email: 'mohsen@gulfrecycling.sa', phone: '+966 59 118 6633', city: 'Dammam', ownerId: ibrahem.id, visibility: 'SHARED', tags: JSON.stringify(['recycling', 'metals']) })
  const walid = await c({ name: 'Waleed Al-Omari', nameAr: 'وليد العمري', title: 'Business Development Manager', titleAr: 'مدير تطوير الأعمال', email: 'walid@wasl-cold.sa', phone: '+966 56 224 7710', city: 'جدة', ownerId: basem.id, visibility: 'SHARED', tags: JSON.stringify(['cold-chain', 'warehousing']), language: 'AR' })

  // ---------- Relationships (who-knows-who graph, 45 edges) ----------
  const r = (fromContactId: string, toContactId: string, kind: string, strength: number, ownerUserId: string, note?: string) => ({ fromContactId, toContactId, kind, strength, ownerUserId, note })
  await db.relationship.createMany({
    data: [
      // Ibrahem's graph
      r(fahad.id, tariq.id, 'client', 4, ibrahem.id, 'Fahad introduced Tariq to Horizon in 2023.'),
      r(fahad.id, sunil.id, 'colleague', 5, ibrahem.id),
      r(maha.id, fahad.id, 'colleague', 2, ibrahem.id, 'Rayd Capital co-invested with Horizon.'),
      r(maha.id, faisal.id, 'colleague', 4, ibrahem.id, 'Long-standing partners at Rayd.'),
      r(fahad.id, mohsen.id, 'supplier', 3, ibrahem.id, 'Gulf Recycling supplies Horizon scrap cages.'),
      r(tariq.id, waleed.id, 'colleague', 5, ibrahem.id),
      r(tariq.id, mohsen.id, 'supplier', 4, ibrahem.id, 'Orient brokerage moves Gulf Recycling scrap shipments.'),
      r(saud.id, fahad.id, 'client', 3, ibrahem.id, 'Binaa leases Horizon warehouse space in Riyadh.'),
      r(saud.id, mashal.id, 'colleague', 5, ibrahem.id),
      r(saud.id, badr.id, 'client', 4, ibrahem.id, 'Mawred intermediates Binaa materials mandates.'),
      r(badr.id, tariq.id, 'other', 3, ibrahem.id, 'Met at a Riyadh Chamber trade mission.'),
      r(badr.id, maha.id, 'other', 1, ibrahem.id, 'One exchange at an investment forum; weak tie.'),
      r(bassem.id, rania.id, 'colleague', 4, ibrahem.id),
      r(bassem.id, fahad.id, 'friend', 2, ibrahem.id, 'Golf partners; occasional logistics favors.'),
      r(rania.id, noor.id, 'other', 2, ibrahem.id, 'Compared procurement notes at a supply-chain expo.'),
      r(nawaf.id, ghada.id, 'colleague', 5, ibrahem.id),
      r(nawaf.id, yousef.id, 'client', 3, ibrahem.id, 'Al-Rayan sampled Nova chilled lines in 2025.'),
      r(nawaf.id, badr.id, 'client', 3, ibrahem.id),
      r(mohsen.id, noor.id, 'supplier', 4, ibrahem.id, 'Gulf Recycling sells graded scrap to Tamkeen.'),
      r(sunil.id, nasser.id, 'colleague', 3, ibrahem.id, 'Crossed paths at the GCC cold-chain expo.'),
      r(faisal.id, ziyad.id, 'investor', 4, ibrahem.id, 'Rayd seed-funded the Sadara product early.'),
      r(maha.id, bassem.id, 'other', 2, ibrahem.id, 'Shifa provides medical checks for Rayd health-tech diligence.'),
      // Basem's graph
      r(yousef.id, hind.id, 'colleague', 4, basem.id),
      r(yousef.id, salem.id, 'colleague', 5, basem.id),
      r(yousef.id, tariq.id, 'partner', 3, basem.id, 'Orient distributes Nova lines in Riyadh.'),
      r(yousef.id, nawaf.id, 'supplier', 3, basem.id, 'Nova supplies chilled SKUs to Al-Rayan stores.'),
      r(hind.id, nawaf.id, 'client', 3, basem.id),
      r(layla.id, noor.id, 'colleague', 5, basem.id, 'Cousins; share procurement intel.'),
      r(layla.id, mansour.id, 'colleague', 4, basem.id),
      r(noor.id, mansour.id, 'colleague', 4, basem.id),
      r(noor.id, reem.id, 'friend', 5, basem.id, 'Childhood friends in Dhahran.'),
      r(layla.id, mohsen.id, 'supplier', 4, basem.id, 'Tamkeen sources from Gulf Recycling quarterly.'),
      r(reem.id, abdulaziz.id, 'colleague', 5, basem.id),
      r(reem.id, faisal.id, 'client', 3, basem.id, 'AlSalem advises Rayd on fund formation.'),
      r(lama.id, karim.id, 'colleague', 5, basem.id),
      r(karim.id, ziyad.id, 'friend', 3, basem.id, 'Same executive MBA cohort.'),
      r(lama.id, nasser.id, 'client', 2, basem.id, 'Wathaq escrow pilots use Iceline cold storage.'),
      r(nasser.id, hind.id, 'supplier', 3, basem.id, 'Iceline stores Nova chilled overflow in Jeddah.'),
      r(nasser.id, fahad.id, 'partner', 4, basem.id, 'Iceline and Horizon exploring joint bids.'),
      r(hassan.id, mariam.id, 'colleague', 5, basem.id),
      r(hassan.id, reem.id, 'other', 3, basem.id, 'The AlSalem Dubai office handles Emaar Gulf contracts.'),
      r(mariam.id, abdulaziz.id, 'friend', 2, basem.id),
      r(salem.id, hassan.id, 'other', 2, basem.id, 'Met at Gulfood Dubai.'),
      r(ziyad.id, lama.id, 'colleague', 3, basem.id, 'Joint fintech-logistics workshop in 2026.'),
      r(salem.id, walid.id, 'colleague', 4, basem.id, 'Both on the Jeddah cold-chain exporters WhatsApp group.'),
    ],
  })

  // ---------- Opportunities (12, all categories, deterministic-matchable pairs) ----------
  const o = (data: any) => db.opportunity.create({ data })

  const oppBuyerHorizon = await o({
    title: 'Horizon seeks cold-chain 3PL partner in KSA',
    titleAr: 'هورايزن تبحث عن شريك لوجستي مبرد (3PL) في السعودية',
    category: 'BUYER',
    description: 'Horizon Logistics is procuring a long-term cold-chain distribution partner for Central Province expansion.',
    descriptionAr: 'تتعاقد مجموعة هورايزن للخدمات اللوجستية مع شريك توزيع مبرد طويل الأمد لدعم توسعها في المنطقة الوسطى.',
    requirements: 'Cold chain 3PL warehousing in Riyadh, refrigerated fleet, food-safety certified, 12k pallet capacity',
    offer: '5-year distribution contract with guaranteed volume',
    budgetCents: 850000000, // SAR 8,500,000
    currency: 'SAR',
    location: 'Riyadh',
    timeline: 'Q1_2027',
    status: 'MATCHED', priority: 'HIGH',
    source: 'whatsapp',
    ownerId: ibrahem.id, visibility: 'SHARED', contactId: fahad.id,
    createdAt: daysAgo(9),
  })
  const oppIceline = await o({
    title: 'Iceline offers refrigerated 3PL warehousing across Riyadh and Dammam',
    titleAr: 'آيسلاين توفّر مستودعات تخزين مبرد (3PL) في الرياض والدمام',
    category: 'SELLER',
    description: 'Iceline Cold Chain has 15,000 pallet positions of food-grade refrigerated capacity and seeks anchor distribution clients.',
    descriptionAr: 'تمتلك آيسلاين للخدمات اللوجستية المبردة سعة مبردة معتمدة للأغذية تتسع لـ ١٥ ألف منصة (باليت)، وتسعى للتعاقد مع عملاء توزيع رئيسيين.',
    requirements: null,
    offer: 'Refrigerated 3PL warehousing across Riyadh and Dammam, food-safety certified cold chain fleet, 15k pallet positions',
    budgetCents: 600000000, // SAR 6,000,000 expected annual contract value
    currency: 'SAR',
    location: 'Riyadh / Dammam',
    timeline: 'Q1_2027',
    status: 'MATCHED', priority: 'HIGH',
    source: 'referral',
    ownerId: basem.id, visibility: 'SHARED', contactId: nasser.id,
    createdAt: daysAgo(7),
  })
  const oppSellerNova = await o({
    title: 'Nova Foods offers GCC-wide distribution capacity',
    titleAr: 'نوفا الغذائية توفّر طاقة توزيع على مستوى دول الخليج',
    category: 'SELLER',
    description: 'Nova Foods has surplus chilled production capacity and seeks regional 3PL distribution partners.',
    descriptionAr: 'تملك نوفا الغذائية فائض طاقة إنتاج مبرد وتبحث عن شركاء توزيع إقليميين (3PL).',
    requirements: null,
    offer: 'Chilled & frozen FMCG volume, exclusive territory rights, GCC-wide retail coverage',
    budgetCents: 600000000, // SAR 6,000,000
    currency: 'SAR',
    location: 'Jeddah / GCC',
    timeline: 'H1_2027',
    status: 'OPEN', priority: 'HIGH',
    source: 'email',
    ownerId: basem.id, visibility: 'SHARED', contactId: yousef.id,
    createdAt: daysAgo(11),
  })
  const oppRetailFMCG = await o({
    title: 'Souq Al-Rayan seeks chilled FMCG distribution for 24 stores',
    titleAr: 'أسواق الريان تبحث عن توزيع مبرد للمنتجات الاستهلاكية (FMCG) في ٢٤ فرعًا',
    category: 'BUYER',
    description: 'Al-Rayan retail chain (24 stores across Eastern Province and Bahrain) needs a chilled FMCG distribution partner.',
    descriptionAr: 'سلسلة أسواق الريان (٢٤ فرعًا في المنطقة الشرقية والبحرين) تحتاج إلى شريك توزيع للمنتجات الاستهلاكية المبردة (FMCG).',
    requirements: 'Chilled FMCG distribution for 24 retail stores, GCC-wide coverage, 30-day payment terms',
    offer: '2-year retail supply agreement across all stores',
    budgetCents: 300000000, // SAR 3,000,000
    currency: 'SAR',
    location: 'GCC',
    timeline: 'H1_2027',
    status: 'OPEN', priority: 'HIGH',
    source: 'manual',
    ownerId: ibrahem.id, visibility: 'SHARED', contactId: nawaf.id,
    createdAt: daysAgo(6),
  })
  const oppInvestor = await o({
    title: 'Rayd Capital looking at logistics-tech seed deals',
    titleAr: 'رائد كابيتال تستعرض صفقات تمويل أولي في تقنية اللوجستيات',
    category: 'INVESTOR',
    description: 'Maha is deploying a logistics technology seed allocation, tickets SAR 2-4M.',
    descriptionAr: 'تستثمر مها حصة تمويل أولي في تقنيات اللوجستيات بأحجام تتراوح بين ٢ و٤ ملايين ريال.',
    requirements: 'KSA-registered, MVP live, logistics vertical',
    offer: 'Seed ticket SAR 2-4M + network access',
    budgetCents: 400000000, // SAR 4,000,000
    currency: 'SAR',
    location: 'Riyadh',
    timeline: 'ROLLING',
    status: 'OPEN', priority: 'URGENT',
    source: 'manual',
    ownerId: ibrahem.id, visibility: 'PRIVATE', contactId: maha.id,
    createdAt: daysAgo(8),
  })
  const oppSadaraJV = await o({
    title: 'Sadara IT seeks seed partner for logistics-tech JV',
    titleAr: 'سدارة تقنية المعلومات تبحث عن شريك تمويل أولي لمشروع مشترك في تقنية اللوجستيات',
    category: 'PARTNERSHIP',
    description: 'Sadara proposes a joint logistics-tech venture with an anchor investor; platform MVP already live with 12 pilot clients.',
    descriptionAr: 'تقترح سدارة مشروعًا مشتركًا في تقنية اللوجستيات مع مستثمر رئيسي؛ والنسخة الأولية من المنصة (MVP) تعمل فعليًا مع ١٢ عميلًا تجريبيًا.',
    requirements: 'Seed investor for logistics-tech platform, KSA-registered entity, ticket SAR 3-4M',
    offer: 'JV with 300 enterprise clients, integration delivery teams, logistics vertical expertise',
    budgetCents: 400000000, // SAR 4,000,000
    currency: 'SAR',
    location: 'Riyadh',
    timeline: 'ROLLING',
    status: 'OPEN', priority: 'HIGH',
    source: 'referral',
    ownerId: basem.id, visibility: 'SHARED', contactId: ziyad.id,
    createdAt: daysAgo(5),
  })
  const oppMetals = await o({
    title: 'Tamkeen Metals buying aluminum scrap monthly',
    titleAr: 'تمكين للمعادن تشتري خردة الألمنيوم بتوريد شهري',
    category: 'BUYER',
    description: 'Tamkeen procures 300-500t of aluminum scrap per month for the Dammam facility.',
    descriptionAr: 'تشتري تمكين للمعادن ٣٠٠–٥٠٠ طن من خردة الألمنيوم شهريًا لمصنعها في الدمام.',
    requirements: 'Purity 99.7%+, delivered Dammam, monthly 300-500t.',
    requirementsAr: 'المواصفات: نقاء عالي، والتسليم للدمام',
    offer: 'Monthly supply contract, 30-day payment terms',
    budgetCents: 180000000, // SAR 1,800,000
    currency: 'SAR',
    location: 'Dammam',
    timeline: 'IMMEDIATE',
    status: 'OPEN', priority: 'MEDIUM',
    source: 'whatsapp',
    ownerId: basem.id, visibility: 'PRIVATE', contactId: layla.id,
    createdAt: daysAgo(8),
  })
  const oppScrapSeller = await o({
    title: 'Gulf Recycling offers graded aluminum scrap monthly',
    titleAr: 'مجموعة إعادة التدوير الخليجية تورّد خردة ألمنيوم مصنّفة شهريًا',
    category: 'SELLER',
    description: 'Gulf Recycling Partners can commit 400t/month of graded aluminum scrap with site collection in the Eastern Province.',
    descriptionAr: 'تستطيع مجموعة إعادة التدوير الخليجية الالتزام بتوريد ٤٠٠ طن شهريًا من خردة الألمنيوم المصنّفة مع الجمع من المواقع في المنطقة الشرقية.',
    requirements: null,
    offer: 'Graded aluminum scrap, purity 99.7%+, monthly 400t, delivered Dammam.',
    offerAr: 'نقاء 99.7٪ والتسليم للدمام',
    budgetCents: 150000000, // SAR 1,500,000
    currency: 'SAR',
    location: 'Dammam / Jubail',
    timeline: 'IMMEDIATE',
    status: 'OPEN', priority: 'MEDIUM',
    source: 'email',
    ownerId: ibrahem.id, visibility: 'SHARED', contactId: mohsen.id,
    createdAt: daysAgo(4),
  })
  const oppShifaAR = await o({
    title: 'Shifa Medical Group seeks refrigerated pharmaceutical warehouse',
    titleAr: 'مجموعة الشفاء الطبية تبحث عن مستودع مبرد للأدوية',
    category: 'BUYER',
    description: 'Shifa Medical is looking for a pharmaceutical cold-storage partner in Jeddah, with later expansion to Riyadh.',
    descriptionAr: 'مجموعة الشفاء تبحث عن شريك تخزين مبرد للأدوية في جدة مع توسع لاحق إلى الرياض.',
    requirements: 'Refrigerated pharmaceutical warehouse in Jeddah, unbroken cold chain, SFDA license.',
    requirementsAr: 'مستودع مبرد للأدوية في جدة، سلسلة تبريد كاملة، ترخيص هيئة الغذاء والدواء',
    offer: 'Three-year logistics services supply contract.',
    offerAr: 'عقد توريد خدمات لوجستية لثلاث سنوات',
    budgetCents: 220000000, // SAR 2,200,000
    currency: 'SAR',
    location: 'جدة',
    timeline: 'Q1_2027',
    status: 'OPEN', priority: 'MEDIUM',
    source: 'referral',
    ownerId: ibrahem.id, visibility: 'PRIVATE', contactId: bassem.id,
    createdAt: daysAgo(5),
  })
  const oppWaslAR = await o({
    title: 'Wasl Cold Storage offers refrigerated warehouses in Jeddah and Riyadh',
    titleAr: 'شركة وصل للتخزين المبرد توفّر مستودعات مبردة في جدة والرياض',
    category: 'SELLER',
    description: 'Wasl Cold Storage operates licensed refrigerated warehouses with daily temperature-tracking reports.',
    descriptionAr: 'وصل للتخزين تدير مستودعات مبردة مرخصة مع تقارير تتبع حروري يومية.',
    requirements: null,
    offer: 'Refrigerated warehouses in Jeddah and Riyadh with an SFDA-licensed cold chain and daily temperature tracking.',
    offerAr: 'مستودعات مبردة في جدة والرياض مع سلسلة تبريد مرخصة من هيئة الغذاء والدواء وتتبع حروري',
    budgetCents: 260000000, // SAR 2,600,000
    currency: 'SAR',
    location: 'جدة / الرياض',
    timeline: 'Q1_2027',
    status: 'OPEN', priority: 'MEDIUM',
    source: 'whatsapp',
    ownerId: basem.id, visibility: 'SHARED', contactId: walid.id,
    createdAt: daysAgo(3),
  })
  const oppPartnership = await o({
    title: 'Orient Trading wants customs-brokerage partnership',
    titleAr: 'مؤسسة الشرق التجارية تسعى إلى شراكة في التخليص الجمركي',
    category: 'PARTNERSHIP',
    description: 'Tariq proposes a joint customs-brokerage offering for importing clients.',
    descriptionAr: 'يقترح طارق طرح خدمة تخليص جمركي مشتركة لعملاء الاستيراد.',
    requirements: null,
    offer: 'Brokerage licenses in 4 ports + client base',
    budgetCents: null,
    currency: 'SAR',
    location: 'Riyadh / Jeddah',
    timeline: 'FY_2027',
    status: 'NEGOTIATION', priority: 'MEDIUM',
    source: 'manual',
    ownerId: ibrahem.id, visibility: 'SHARED', contactId: tariq.id,
    createdAt: daysAgo(10),
  })
  const oppMawred = await o({
    title: 'Mawred seeks offtake mandates in building materials',
    titleAr: 'موارد لوساطة الأعمال تبحث عن تفويضات شراء في مواد البناء',
    category: 'INTERMEDIARY',
    description: 'Mawred intermediates verified buyer-seller mandates across KSA and GCC construction materials.',
    descriptionAr: 'تتوسط موارد لوساطة الأعمال في تفويضات موثقة بين المشترين والبائعين في مواد البناء على مستوى السعودية ودول الخليج.',
    requirements: 'Offtake mandates, construction materials, KSA/GCC corridor',
    offer: 'Verified buyer-seller introductions with escrow support',
    budgetCents: 250000000, // SAR 2,500,000
    currency: 'SAR',
    location: 'Riyadh / GCC',
    timeline: 'FY_2027',
    status: 'OPEN', priority: 'LOW',
    source: 'referral',
    ownerId: ibrahem.id, visibility: 'SHARED', contactId: badr.id,
    createdAt: daysAgo(6),
  })

  // Collaborators: the partner who is not the owner can join specific opportunities
  await db.opportunityCollaborator.createMany({
    data: [
      { opportunityId: oppBuyerHorizon.id, userId: basem.id, role: 'COLLABORATOR' },
      { opportunityId: oppSadaraJV.id, userId: ibrahem.id, role: 'OBSERVER' },
      { opportunityId: oppRetailFMCG.id, userId: basem.id, role: 'COLLABORATOR' },
    ],
  })

  // ---------- Matches (3 hand-written; the engine recompute at the end of this file stores the rest) ----------
  // Reasons follow the deterministic engine's structured Criterion shape:
  // { key, weight, matched, detail: { key, params } } — localized at render
  // time (src/lib/matching-i18n.ts); never pre-rendered English.
  const criterion = (key: string, weight: number, detail: { key: string; params?: Record<string, string | number> }) => ({ key, weight, matched: true, detail })
  const [m1a, m1b] = [oppBuyerHorizon.id, oppIceline.id].sort()
  const matchAccepted = await db.match.create({
    data: {
      opportunityAId: m1a, opportunityBId: m1b, score: 100,
      reasons: J([
        criterion('categoryCompat', 25, { key: 'categoryComplements', params: { a: 'BUYER', b: 'SELLER' } }),
        criterion('budgetAlign', 15, { key: 'budgetCompatible', params: { a: 8500000, b: 6000000, currency: 'SAR' } }),
        criterion('currency', 10, { key: 'currencyShared', params: { currency: 'SAR' } }),
        criterion('location', 15, { key: 'locationOverlap', params: { a: 'Riyadh' } }),
        criterion('timeline', 10, { key: 'timelineAlign', params: { a: 'Q1_2027', b: 'Q1_2027' } }),
        criterion('bothActive', 15, { key: 'bothOpen' }),
        criterion('reqOfferFit', 10, { key: 'reqOfferSatisfies' }),
      ]),
      missing: J([]),
      status: 'ACCEPTED',
      computedAt: daysAgo(2),
    },
  })
  const [m2a, m2b] = [oppInvestor.id, oppSadaraJV.id].sort()
  await db.match.create({
    data: {
      opportunityAId: m2a, opportunityBId: m2b, score: 100,
      reasons: J([
        criterion('categoryCompat', 25, { key: 'categoryComplements', params: { a: 'INVESTOR', b: 'PARTNERSHIP' } }),
        criterion('budgetAlign', 15, { key: 'budgetCompatible', params: { a: 4000000, b: 4000000, currency: 'SAR' } }),
        criterion('currency', 10, { key: 'currencyShared', params: { currency: 'SAR' } }),
        criterion('location', 15, { key: 'locationOverlap', params: { a: 'Riyadh' } }),
        criterion('timeline', 10, { key: 'timelineAlign', params: { a: 'ROLLING', b: 'ROLLING' } }),
        criterion('bothActive', 15, { key: 'bothOpen' }),
        criterion('reqOfferFit', 10, { key: 'reqOfferSatisfies' }),
      ]),
      missing: J([]),
      status: 'SUGGESTED',
      computedAt: daysAgo(1),
    },
  })
  const [m3a, m3b] = [oppSellerNova.id, oppRetailFMCG.id].sort()
  await db.match.create({
    data: {
      opportunityAId: m3a, opportunityBId: m3b, score: 100,
      reasons: J([
        criterion('categoryCompat', 25, { key: 'categoryComplements', params: { a: 'SELLER', b: 'BUYER' } }),
        criterion('budgetAlign', 15, { key: 'budgetCompatible', params: { a: 6000000, b: 3000000, currency: 'SAR' } }),
        criterion('currency', 10, { key: 'currencyShared', params: { currency: 'SAR' } }),
        criterion('location', 15, { key: 'locationOverlap', params: { a: 'Jeddah / GCC' } }),
        criterion('timeline', 10, { key: 'timelineAlign', params: { a: 'H1 2027', b: 'H1 2027' } }),
        criterion('bothActive', 15, { key: 'bothOpen' }),
        criterion('reqOfferFit', 10, { key: 'reqOfferSatisfies' }),
      ]),
      missing: J([]),
      status: 'SUGGESTED',
      computedAt: daysAgo(1),
    },
  })

  // ---------- Inbox (capture sources preserved — created individually for ids) ----------
  const ib = (data: any) => db.inboxItem.create({ data })
  const ibFahad = await ib({
    channel: 'WHATSAPP', senderName: 'Fahad Al-Ghamdi', senderNameAr: 'فهد الغامدي', senderInfo: '+966 50 111 2233',
    subject: null,
    content: 'Ibrahem, board approved the cold-chain budget today. We can sign a 5-year term if the partner covers Riyadh + Qassim. Send me candidates this week.',
    originalRef: 'wa:msg:ABCD-9931',
    status: 'NEW', ownerId: ibrahem.id, contactId: fahad.id, receivedAt: daysAgo(1),
  })
  const ibMahaEmail = await ib({
    channel: 'EMAIL', senderName: 'Maha Al-Sudairi', senderNameAr: 'مها السديري', senderInfo: 'maha@raydcapital.sa',
    subject: 'Logistics-tech pipeline — shortlist for November', subjectAr: 'ملف تقنية اللوجستيات — القائمة المختصرة لشهر نوفمبر',
    content: 'Ibrahem,\n\nShortlist for this quarter: fleet telematics, warehouse robotics, cold-chain visibility. Two are KSA-registered with live MVPs. Can we meet Sunday 10am and split diligence?\n\n— Maha',
    originalRef: 'email:rayd-pipeline-2026-11',
    status: 'NEW', ownerId: ibrahem.id, contactId: maha.id, receivedAt: daysAgo(2),
  })
  const ibTariqWA = await ib({
    channel: 'WHATSAPP', senderName: 'Tariq bin Salem', senderNameAr: 'طارق بن سالم', senderInfo: '+966 50 777 6612',
    subject: null,
    content: 'Ibrahem, customs proposal looks good. Partners want the port-fee model by Sunday. Coffee Thursday?',
    originalRef: 'wa:msg:KZ-7720',
    status: 'PROCESSED', ownerId: ibrahem.id, contactId: tariq.id, receivedAt: daysAgo(3),
  })
  const ibVoiceIbrahem = await ib({
    channel: 'VOICE', senderName: 'Ibrahem Darmosh', senderNameAr: 'إبراهيم دارموش', senderInfo: 'voice-note-2026-11-10.m4a',
    subject: 'Voice note — Iceline follow-up', subjectAr: 'مذكرة صوتية — متابعة آيسلاين',
    content: 'Note to self: Nasser confirmed 15k pallets live in Riyadh and 9k in Dammam. Ask him for the SFDA food-safety certificate and the fleet telemetry report before the Friday ops meeting.',
    originalRef: 'voice:2026-11-10:iceline',
    status: 'PROCESSED', ownerId: ibrahem.id, contactId: nasser.id, receivedAt: daysAgo(6),
  })
  const ibPriceDoc = await ib({
    channel: 'DOCUMENT', senderName: 'Gulf Recycling Partners', senderNameAr: 'مجموعة إعادة التدوير الخليجية', senderInfo: 'grp-price-list-nov-2026.pdf',
    subject: 'Aluminum scrap price list — November', subjectAr: 'قائمة أسعار خردة الألمنيوم — نوفمبر',
    content: 'Price list: graded aluminum scrap 99.7% purity at SAR 6.10/kg ex-Dammam, 400t monthly allocation, 30-day terms. Valid until 15 December 2026.',
    originalRef: 'doc:grp-pricelist-nov26',
    status: 'PROCESSED', ownerId: ibrahem.id, contactId: mohsen.id, receivedAt: daysAgo(2),
  })
  const ibLaylaWA = await ib({
    channel: 'WHATSAPP', senderName: 'Layla Al-Harbi', senderNameAr: 'ليلى الحربي', senderInfo: '+966 56 331 7788',
    subject: null,
    content: 'Dear Sarah, the file has the required scrap specifications. We need samples before the end of the month and delivery to Dammam.',
    contentAr: 'الأخت سارة، الملف فيه مواصفات الخردة المطلوبة. نحتاج عينات قبل نهاية الشهر والتسليم للدمام.',
    originalRef: 'wa:msg:LH-4471',
    status: 'PROCESSED', ownerId: basem.id, contactId: layla.id, receivedAt: daysAgo(5),
  })
  const ibNasserWA = await ib({
    channel: 'WHATSAPP', senderName: 'Nasser Al-Qahtani', senderNameAr: 'ناصر القحطاني', senderInfo: '+966 55 771 2244',
    subject: null,
    content: 'Basem, the Iceline deck is ready. We can host the Horizon ops team at the Riyadh facility any morning this week.',
    originalRef: 'wa:msg:NC-8813',
    status: 'NEW', ownerId: basem.id, contactId: nasser.id, receivedAt: daysAgo(1),
  })
  const ibZiyadWA = await ib({
    channel: 'WHATSAPP', senderName: 'Ziyad Al-Suwailem', senderNameAr: 'زياد السويلم', senderInfo: '+966 54 330 8890',
    subject: null,
    content: 'Basem, pitched the logistics JV to three family offices. One asked for Rayd-style terms. Sending the one-pager now.',
    originalRef: 'wa:msg:ZS-2209',
    status: 'PROCESSED', ownerId: basem.id, contactId: ziyad.id, receivedAt: daysAgo(4),
  })
  const ibReemEmail = await ib({
    channel: 'EMAIL', senderName: 'Reem Al-Dossary', senderNameAr: 'ريم الدوسري', senderInfo: 'reem@alsalem-law.sa',
    subject: 'RE: Tamkeen supply contract — clauses 7 and 12', subjectAr: 'رد: عقد توريد تمكين — البندان ٧ و١٢',
    content: 'Basem,\n\nClauses 7 (liability cap) and 12 (set-off) are market-standard. I would only push a 2% monthly late-payment cap. Ready to issue the final opinion Thursday.\n\nBest,\nReem',
    originalRef: 'email:alsalem-opinion-0142',
    status: 'PROCESSED', ownerId: basem.id, contactId: reem.id, receivedAt: daysAgo(6),
  })
  const ibNoorEmail = await ib({
    channel: 'EMAIL', senderName: 'Noor Al-Qahtani', senderNameAr: 'نور القحطاني', senderInfo: 'noor@tamkeen.sa',
    subject: 'RFQ-2026-114: monthly aluminum scrap supply', subjectAr: 'RFQ-2026-114: توريد شهري لخردة الألمنيوم',
    content: 'Dear Basem,\n\nPlease find our RFQ for 300-500t monthly aluminum scrap, purity 99.7%+, delivered Dammam. Bid deadline 30 November. Payment terms 30 days from delivery note.\n\nRegards,\nNoor Al-Qahtani',
    originalRef: 'email:rfq-2026-114',
    status: 'PROCESSED', ownerId: basem.id, contactId: noor.id, receivedAt: daysAgo(8),
  })
  const ibVoiceBasem = await ib({
    channel: 'VOICE', senderName: 'Basem Sufan', senderNameAr: 'باسم صُفّان', senderInfo: 'voice-note-2026-11-08.m4a',
    subject: 'Voice note after Layla meeting', subjectAr: 'مذكرة صوتية بعد اجتماع ليلى',
    content: 'Meeting note: Layla confirms Tamkeen needs 300 to 500 tons of aluminum scrap monthly, purity above 99.7 percent, delivered to Dammam. Payment terms 30 days. She wants supplier references before the end of the month.',
    originalRef: 'voice:2026-11-08:layla',
    status: 'PROCESSED', ownerId: basem.id, contactId: layla.id, receivedAt: daysAgo(8),
  })
  const ibNovaDoc = await ib({
    channel: 'DOCUMENT', senderName: 'Nova Foods Industries', senderNameAr: 'صناعات نوفا الغذائية', senderInfo: 'nova-capacity-deck-v4.pdf',
    subject: 'Nova Foods GCC distribution deck', subjectAr: 'العرض التقديمي — توزيع نوفا الغذائية على مستوى الخليج',
    content: 'Deck summary: 40,000 sqm chilled capacity in Jeddah, seeking 3PL partners across GCC, exclusive territory rights available, target contract value SAR 4-6M annually.',
    originalRef: 'doc:nova-deck-v4',
    status: 'PROCESSED', ownerId: basem.id, contactId: yousef.id, receivedAt: daysAgo(11),
  })
  const ibManualTariq = await ib({
    channel: 'MANUAL', senderName: 'Tariq bin Salem', senderNameAr: 'طارق بن سالم', senderInfo: 'coffee meeting note',
    subject: 'Customs brokerage partnership idea', subjectAr: 'فكرة شراكة في التخليص الجمركي',
    content: 'Tariq proposes merging Orient brokerage licenses with our client base for a joint customs offering across Jeddah Islamic Port and King Abdulaziz Port.',
    status: 'NEW', ownerId: ibrahem.id, contactId: tariq.id, receivedAt: daysAgo(2),
  })
  const ibLamaManual = await ib({
    channel: 'MANUAL', senderName: 'Lama Al-Sherif', senderNameAr: 'لمى الشريف', senderInfo: 'intro call note',
    subject: 'Wathaq × NEXORA payments partnership', subjectAr: 'شراكة مدفوعات بين وثاق وNEXORA',
    content: 'Intro call with Lama: Wathaq wants an escrow-style settlement partner for B2B marketplaces. Suggested a joint pilot with two of our logistics clients. She will send the compliance pack.',
    originalRef: 'note:wathaq-intro',
    status: 'PROCESSED', ownerId: basem.id, contactId: lama.id, receivedAt: daysAgo(9),
  })

  // ---------- Evidence (AI extractions on inbox captures + verified human notes) ----------
  await db.evidence.createMany({
    data: [
      // AI_EXTRACTED → UNVERIFIED, linked to inbox items, confidence is informational only
      {
        subjectType: 'INBOX', subjectId: ibFahad.id, kind: 'message',
        content: J({
          summary: 'Horizon board approved cold-chain budget; 5-year term; Riyadh + Qassim coverage required.',
          person: { name: 'Fahad Al-Ghamdi', company: 'Horizon Logistics Group', role: 'Chief Supply Chain Officer' },
          opportunity: { title: 'Cold-chain 3PL partner mandate', category: 'BUYER', budgetSar: 8500000 },
          tasks: ['Send three partner candidates to Fahad', 'Confirm Qassim coverage scope with ops'],
          confidence: 88,
        }),
        contentAr: J({
          summary: 'اعتمد مجلس إدارة هورايزن ميزانية سلسلة التبريد؛ عقد لخمس سنوات؛ مطلوب تغطية الرياض والقصيم.',
          person: { name: 'فهد الغامدي', company: 'مجموعة هورايزن للخدمات اللوجستية', role: 'الرئيس التنفيذي لسلسلة الإمداد' },
          opportunity: { title: 'تفويض البحث عن شريك لوجستي مبرد (3PL)', category: 'BUYER', budgetSar: 8500000 },
          tasks: ['إرسال ثلاثة مرشحين من شركاء التبريد إلى فهد', 'تأكيد نطاق تغطية القصيم مع فريق العمليات'],
          confidence: 88,
        }),
        sourceRef: 'Inbox wa:msg:ABCD-9931', origin: 'AI_EXTRACTED', status: 'UNVERIFIED', confidence: 88,
        createdBy: ibrahem.id, createdAt: daysAgo(1),
      },
      {
        subjectType: 'INBOX', subjectId: ibVoiceBasem.id, kind: 'transcription',
        content: J({
          summary: 'Tamkeen monthly scrap requirement confirmed: 300-500t, purity 99.7%+, Dammam delivery, 30-day terms.',
          person: { name: 'Layla Al-Harbi', company: 'Tamkeen Metals', role: 'Purchasing Manager' },
          opportunity: { title: 'Monthly aluminum scrap supply', category: 'BUYER', budgetSar: 1800000 },
          tasks: ['Send supplier references to Layla', 'Confirm purity certificate format'],
          confidence: 92,
        }),
        contentAr: J({
          summary: 'تم تأكيد احتياج تمكين الشهري من الخردة: ٣٠٠–٥٠٠ طن، نقاء ٩٩٫٧٪ فأعلى، تسليم الدمام، مهلة سداد ٣٠ يومًا.',
          person: { name: 'ليلى الحربي', company: 'تمكين للمعادن', role: 'مديرة المشتريات' },
          opportunity: { title: 'توريد شهري لخردة الألمنيوم', category: 'BUYER', budgetSar: 1800000 },
          tasks: ['إرسال مراجع الموردين إلى ليلى', 'تأكيد صيغة شهادة النقاء'],
          confidence: 92,
        }),
        sourceRef: 'Voice note 2026-11-08', origin: 'AI_EXTRACTED', status: 'UNVERIFIED', confidence: 92,
        createdBy: basem.id, createdAt: daysAgo(8),
      },
      {
        subjectType: 'INBOX', subjectId: ibNovaDoc.id, kind: 'document',
        content: J({
          summary: 'Nova Foods offers 40,000 sqm chilled capacity in Jeddah with exclusive GCC territory rights; SAR 4-6M annual contract target.',
          person: { name: 'Yousef Barakat', company: 'Nova Foods Industries', role: 'Export Manager' },
          opportunity: { title: 'GCC-wide chilled distribution partnership', category: 'SELLER', budgetSar: 5000000 },
          tasks: ['Map Nova capacity against Al-Rayan store footprint'],
          confidence: 74,
        }),
        contentAr: J({
          summary: 'توفّر نوفا الغذائية سعة مبردة بمساحة ٤٠ ألف متر مربع في جدة مع حقوق توزيع حصرية في دول الخليج؛ مستهدف قيمة عقد سنوي بين ٤ و٦ ملايين ريال.',
          person: { name: 'يوسف بركات', company: 'صناعات نوفا الغذائية', role: 'مدير التصدير' },
          opportunity: { title: 'شراكة توزيع مبرد على مستوى الخليج', category: 'SELLER', budgetSar: 5000000 },
          tasks: ['مطابقة طاقة نوفا مع انتشار فروع أسواق الريان'],
          confidence: 74,
        }),
        sourceRef: 'nova-capacity-deck-v4.pdf', origin: 'AI_EXTRACTED', status: 'UNVERIFIED', confidence: 74,
        createdBy: basem.id, createdAt: daysAgo(10),
      },
      {
        subjectType: 'INBOX', subjectId: ibMahaEmail.id, kind: 'message',
        content: J({
          summary: 'Rayd shortlisted fleet telematics, warehouse robotics and cold-chain visibility startups; diligence meeting proposed Sunday.',
          person: { name: 'Maha Al-Sudairi', company: 'Rayd Capital', role: 'Investment Director' },
          opportunity: { title: 'Logistics-tech seed allocation', category: 'INVESTOR', budgetSar: 4000000 },
          tasks: ['Split diligence list with Maha', 'Prepare two IC one-pagers'],
          confidence: 85,
        }),
        contentAr: J({
          summary: 'قصّرت رائد كابيتال القائمة إلى شركات تتبع الأسطول وروبوتات المستودعات ورؤية سلسلة التبريد؛ ومع اقتراح اجتماع فحص نافي للجهالة يوم الأحد.',
          person: { name: 'مها السديري', company: 'رائد كابيتال', role: 'مديرة الاستثمار' },
          opportunity: { title: 'محفظة تمويل أولي في تقنية اللوجستيات', category: 'INVESTOR', budgetSar: 4000000 },
          tasks: ['تقسيم أعمال الفحص النافي للجهالة مع مها', 'إعداد ملخصين من صفحة واحدة للجنة الاستثمار'],
          confidence: 85,
        }),
        sourceRef: 'email:rayd-pipeline-2026-11', origin: 'AI_EXTRACTED', status: 'UNVERIFIED', confidence: 85,
        createdBy: ibrahem.id, createdAt: daysAgo(2),
      },
      {
        subjectType: 'INBOX', subjectId: ibPriceDoc.id, kind: 'document',
        content: J({
          summary: 'Gulf Recycling price list: 99.7% purity scrap at SAR 6.10/kg ex-Dammam, 400t monthly allocation, valid to 15 Dec 2026.',
          person: { name: 'Mohsen Al-Anzi', company: 'Gulf Recycling Partners', role: 'Sourcing Manager' },
          opportunity: { title: 'Monthly graded scrap supply', category: 'SELLER', budgetSar: 2440000 },
          tasks: ['Compare ex-Dammam price with Jubail suppliers'],
          confidence: 79,
        }),
        contentAr: J({
          summary: 'قائمة أسعار مجموعة إعادة التدوير الخليجية: خردة بنقاء ٩٩٫٧٪ بسعر ٦٫١٠ ريال/كجم تسليم الدمام، حصة شهرية ٤٠٠ طن، وسارية حتى ١٥ ديسمبر ٢٠٢٦.',
          person: { name: 'محسن العنزي', company: 'مجموعة إعادة التدوير الخليجية', role: 'مدير التوريد' },
          opportunity: { title: 'توريد شهري لخردة ألمنيوم مصنّفة', category: 'SELLER', budgetSar: 2440000 },
          tasks: ['مقارنة سعر تسليم الدمام مع موردي الجبيل'],
          confidence: 79,
        }),
        sourceRef: 'doc:grp-pricelist-nov26', origin: 'AI_EXTRACTED', status: 'UNVERIFIED', confidence: 79,
        createdBy: ibrahem.id, createdAt: daysAgo(2),
      },
      {
        subjectType: 'INBOX', subjectId: ibNasserWA.id, kind: 'message',
        content: J({
          summary: 'Iceline ready to host Horizon ops at Riyadh facility; 15k pallets Riyadh, 9k Dammam claimed.',
          person: { name: 'Nasser Al-Qahtani', company: 'Iceline Cold Chain Logistics', role: 'Chief Executive Officer' },
          opportunity: { title: 'Refrigerated 3PL warehousing offer', category: 'SELLER', budgetSar: 6000000 },
          tasks: ['Schedule Riyadh facility walkthrough', 'Request SFDA certificate'],
          confidence: 81,
        }),
        contentAr: J({
          summary: 'آيسلاين جاهزة لاستضافة فريق عمليات هورايزن في منشأة الرياض؛ سعة معلنة ١٥ ألف منصة في الرياض و٩ آلاف في الدمام.',
          person: { name: 'ناصر القحطاني', company: 'آيسلاين للخدمات اللوجستية المبردة', role: 'الرئيس التنفيذي' },
          opportunity: { title: 'عرض تخزين مبرد (3PL)', category: 'SELLER', budgetSar: 6000000 },
          tasks: ['جدولة جولة ميدانية في منشأة الرياض', 'طلب شهادة هيئة الغذاء والدواء (SFDA)'],
          confidence: 81,
        }),
        sourceRef: 'wa:msg:NC-8813', origin: 'AI_EXTRACTED', status: 'UNVERIFIED', confidence: 81,
        createdBy: basem.id, createdAt: daysAgo(1),
      },
      // USER_PROVIDED → VERIFIED (reviewer + verifiedAt set), linked to contacts/opportunities
      {
        subjectType: 'CONTACT', subjectId: maha.id, kind: 'note',
        content: 'Rayd deploying SAR 15M logistics seed allocation this year; Maha leads the vertical.',
        contentAr: 'رائد كابيتال تستثمر هذا العام محفظة تمويل أولي بقيمة ١٥ مليون ريال في تقنية اللوجستيات؛ وتقود مها هذا القطاع.',
        sourceRef: 'Private meeting notes', origin: 'USER_PROVIDED', status: 'VERIFIED',
        createdBy: ibrahem.id, reviewerId: ibrahem.id, verifiedAt: daysAgo(10), createdAt: daysAgo(12),
      },
      {
        subjectType: 'OPPORTUNITY', subjectId: oppMetals.id, kind: 'note',
        content: 'Volume and purity confirmed directly with Layla during the Dammam site visit; 30-day payment terms verified with finance.',
        contentAr: 'تم تأكيد الكميات والنقاء مباشرة مع ليلى أثناء زيارة موقع الدمام؛ وتحقق قسم المالية من مهلة السداد البالغة ٣٠ يومًا.',
        sourceRef: 'Dammam visit 2026-11-05', origin: 'USER_PROVIDED', status: 'VERIFIED',
        createdBy: basem.id, reviewerId: basem.id, verifiedAt: daysAgo(3), createdAt: daysAgo(5),
      },
      {
        subjectType: 'CONTACT', subjectId: reem.id, kind: 'document',
        content: 'AlSalem & Partners engagement letter signed; monthly retainer covers supply-contract reviews.',
        contentAr: 'تم توقيع خطاب التعاقد مع مكتب السالم وشركاه؛ ويتضمن الاتفاق الشهري مراجعة عقود التوريد.',
        sourceRef: 'alsalem-engagement-2026.pdf', origin: 'USER_PROVIDED', status: 'VERIFIED',
        createdBy: basem.id, reviewerId: basem.id, verifiedAt: daysAgo(14), createdAt: daysAgo(15),
      },
      {
        subjectType: 'OPPORTUNITY', subjectId: oppBuyerHorizon.id, kind: 'note',
        content: 'Budget envelope SAR 8.5M confirmed by Fahad after board approval; term sheet routed to AlSalem for review.',
        contentAr: 'أكّد فهد سقف الميزانية البالغ ٨٫٥ ملايين ريال بعد موافقة مجلس الإدارة؛ وأُحيلت وثيقة الشروط إلى مكتب السالم للمراجعة.',
        sourceRef: 'Inbox wa:msg:ABCD-9931', origin: 'USER_PROVIDED', status: 'VERIFIED',
        createdBy: ibrahem.id, reviewerId: ibrahem.id, verifiedAt: daysAgo(1), createdAt: daysAgo(1),
      },
    ],
  })

  // ---------- Tasks (overdue / due soon / upcoming / done) ----------
  await db.task.createMany({
    data: [
      { title: 'Share Nova capacity deck with Horizon ops', titleAr: 'شارك عرض قدرات نوفا مع فريق عمليات هورايزن', notes: 'Attach the AI deck summary from the inbox.', dueAt: daysAgo(1), priority: 'HIGH', assigneeId: basem.id, createdById: basem.id, relatedType: 'OPPORTUNITY', relatedId: oppSellerNova.id },
      { title: 'Follow up with Reem on Tamkeen liability clauses', titleAr: 'تابع مع ريم بخصوص بنود المسؤولية في عقد تمكين', dueAt: daysAgo(3), priority: 'URGENT', assigneeId: basem.id, createdById: basem.id, relatedType: 'OPPORTUNITY', relatedId: oppMetals.id },
      { title: 'Circulate Iceline walkthrough invite to Horizon ops', titleAr: 'وزّع دعوة الجولة الميدانية في آيسلاين على فريق عمليات هورايزن', dueAt: daysAhead(1), priority: 'URGENT', assigneeId: ibrahem.id, createdById: ibrahem.id, relatedType: 'OPPORTUNITY', relatedId: oppIceline.id },
      { title: 'Call Sunil about fleet telematics pilot scope', titleAr: 'اتصل بسونيل لمناقشة نطاق تجربة تتبع الأسطول', dueAt: daysAhead(2), priority: 'HIGH', assigneeId: ibrahem.id, createdById: ibrahem.id, relatedType: 'CONTACT', relatedId: sunil.id },
      { title: 'Request SFDA certificate from Walid (Wasl)', titleAr: 'اطلب شهادة هيئة الغذاء والدواء من وليد (وصل)', dueAt: daysAhead(3), priority: 'MEDIUM', assigneeId: basem.id, createdById: ibrahem.id, relatedType: 'OPPORTUNITY', relatedId: oppWaslAR.id },
      { title: 'Review Rayd logistics-tech pipeline with Maha', titleAr: 'راجع محفظة تقنية اللوجستيات لدى رائد كابيتال مع مها', dueAt: daysAhead(5), priority: 'MEDIUM', assigneeId: ibrahem.id, createdById: ibrahem.id, relatedType: 'OPPORTUNITY', relatedId: oppInvestor.id },
      { title: 'Draft customs partnership term sheet', titleAr: 'أعد مسودة وثيقة شروط الشراكة الجمركية', dueAt: daysAhead(7), priority: 'MEDIUM', assigneeId: ibrahem.id, createdById: basem.id, relatedType: 'OPPORTUNITY', relatedId: oppPartnership.id },
      { title: 'Send Fahad three cold-chain partner candidates', titleAr: 'أرسل إلى فهد ثلاثة مرشحين لشراكة سلسلة التبريد', dueAt: daysAgo(3), priority: 'URGENT', status: 'DONE', completedAt: daysAgo(2), assigneeId: ibrahem.id, createdById: ibrahem.id, relatedType: 'OPPORTUNITY', relatedId: oppBuyerHorizon.id },
      { title: 'Log Nova deck summary as evidence', titleAr: 'سجّل ملخص عرض نوفا كدليل موثّق', dueAt: daysAgo(6), priority: 'MEDIUM', status: 'DONE', completedAt: daysAgo(5), assigneeId: basem.id, createdById: basem.id, relatedType: 'INBOX', relatedId: ibNovaDoc.id },
      { title: 'Verify scrap price list against RFQ-2026-114', titleAr: 'دقّق قائمة أسعار الخردة مقابل طلب التسعير RFQ-2026-114', dueAt: daysAgo(4), priority: 'HIGH', status: 'DONE', completedAt: daysAgo(3), assigneeId: ibrahem.id, createdById: basem.id, relatedType: 'INBOX', relatedId: ibPriceDoc.id },
    ],
  })

  // ---------- Deal Room: one settled, one active (both partners participate) ----------
  const dealSettled = await db.deal.create({
    data: {
      title: 'Tamkeen × Orient aluminum supply agreement', titleAr: 'اتفاقية توريد الألمنيوم بين تمكين ومؤسسة الشرق',
      opportunityId: oppMetals.id, ownerId: basem.id, counterparty: 'Tamkeen Metals', counterpartyAr: 'تمكين للمعادن',
      valueCents: 120000000, currency: 'SAR', status: 'SETTLED',
      createdAt: daysAgo(21), closedAt: daysAgo(2),
    },
  })
  await db.dealParticipant.createMany({
    data: [
      { dealId: dealSettled.id, userId: basem.id, role: 'LEAD', sharePercent: 70 },
      { dealId: dealSettled.id, userId: ibrahem.id, role: 'INTRODUCER', sharePercent: 30 },
    ],
  })
  await db.commissionAgreement.createMany({
    data: [
      { dealId: dealSettled.id, userId: basem.id, percent: 40, basis: 'collected', status: 'SETTLED' },
      { dealId: dealSettled.id, userId: ibrahem.id, percent: 20, basis: 'collected', status: 'SETTLED' },
    ],
  })
  await db.ledgerEntry.createMany({
    data: [
      { dealId: dealSettled.id, type: 'EXPECTED', amountCents: 120000000, currency: 'SAR', note: 'Contract value SAR 1,200,000 — first year', noteAr: 'قيمة العقد ١٬٢٠٠٬٠٠٠ ريال — السنة الأولى', actorId: basem.id, createdAt: daysAgo(21) },
      { dealId: dealSettled.id, type: 'NOTE', amountCents: 0, currency: 'SAR', note: 'Commission split agreed: Basem 40%, Ibrahem 20% of collected', noteAr: 'تم الاتفاق على توزيع العمولة: باسم ٤٠٪ وإبراهيم ٢٠٪ من المحصّل', actorId: basem.id, createdAt: daysAgo(20) },
      { dealId: dealSettled.id, type: 'EARNED', amountCents: 6000000, currency: 'SAR', note: 'Commission pool earned on signed contract (5%)', noteAr: 'استُحقّت حصة العمولة عند توقيع العقد (٥٪)', actorId: basem.id, createdAt: daysAgo(5) },
      { dealId: dealSettled.id, type: 'PAYMENT', amountCents: 3000000, currency: 'SAR', note: 'First client payment received (50%)', noteAr: 'استلام الدفعة الأولى من العميل (٥٠٪)', actorId: basem.id, createdAt: daysAgo(4) },
      { dealId: dealSettled.id, type: 'PAYMENT', amountCents: 3000000, currency: 'SAR', note: 'Final client payment received — deal fully settled', noteAr: 'استلام الدفعة النهائية من العميل — تمت تسوية الصفقة بالكامل', actorId: basem.id, createdAt: daysAgo(2) },
      { dealId: dealSettled.id, type: 'PAYOUT', amountCents: 6000000, currency: 'SAR', note: 'Commission pool disbursed to partners (Basem 40% / Ibrahem 20% of collected)', noteAr: 'تم صرف حصة العمولة للشركاء (باسم ٤٠٪ / إبراهيم ٢٠٪ من المحصّل)', actorId: basem.id, createdAt: daysAgo(1) },
    ],
  })

  const dealActive = await db.deal.create({
    data: {
      title: 'Horizon cold-chain 3PL mandate', titleAr: 'تفويض هورايزن لخدمات التوزيع المبرد (3PL)',
      opportunityId: oppBuyerHorizon.id, ownerId: ibrahem.id, counterparty: 'Horizon Logistics Group', counterpartyAr: 'مجموعة هورايزن للخدمات اللوجستية',
      valueCents: 425000000, currency: 'SAR', status: 'ACTIVE',
      createdAt: daysAgo(3),
    },
  })
  await db.dealParticipant.createMany({
    data: [
      { dealId: dealActive.id, userId: ibrahem.id, role: 'LEAD', sharePercent: 60 },
      { dealId: dealActive.id, userId: basem.id, role: 'CONTRIBUTOR', sharePercent: 40 },
    ],
  })
  await db.commissionAgreement.createMany({
    data: [
      { dealId: dealActive.id, userId: ibrahem.id, percent: 40, basis: 'collected', status: 'ACTIVE' },
      { dealId: dealActive.id, userId: basem.id, percent: 25, basis: 'collected', status: 'ACTIVE' },
    ],
  })
  await db.ledgerEntry.createMany({
    data: [
      { dealId: dealActive.id, type: 'EXPECTED', amountCents: 425000000, currency: 'SAR', note: 'Mandate value SAR 4,250,000 — first 12 months', noteAr: 'قيمة التفويض ٤٬٢٥٠٬٠٠٠ ريال — أول ١٢ شهرًا', actorId: ibrahem.id, createdAt: daysAgo(3) },
      { dealId: dealActive.id, type: 'NOTE', amountCents: 0, currency: 'SAR', note: 'Success fee 5% of collected; Basem contributing on the Nova Foods alignment', noteAr: 'أتعاب نجاح بنسبة ٥٪ من المحصّل؛ ويساهم باسم في مواءمة نوفا الغذائية', actorId: ibrahem.id, createdAt: daysAgo(3) },
      { dealId: dealActive.id, type: 'EARNED', amountCents: 21250000, currency: 'SAR', note: 'Success fee earned on mandate activation', noteAr: 'استُحقّت أتعاب النجاح عند تفعيل التفويض', actorId: ibrahem.id, createdAt: daysAgo(1) },
      { dealId: dealActive.id, type: 'PAYMENT', amountCents: 10625000, currency: 'SAR', note: 'Onboarding payment received (50% of fee)', noteAr: 'استلام دفعة التفعيل (٥٠٪ من الأتعاب)', actorId: ibrahem.id, createdAt: daysAgo(1) },
    ],
  })

  // ---------- Introductions ----------
  const intro1 = await db.introduction.create({
    data: { fromUserId: basem.id, targetContactId: layla.id, viaContactId: tariq.id, opportunityId: oppMetals.id, message: 'Ask Tariq to arrange a direct call with Layla about scrap volumes.', messageAr: 'اطلب من طارق ترتيب اتصال مباشر مع ليلى بشأن كميات الخردة.', status: 'REQUESTED', createdAt: daysAgo(5) },
  })
  const intro2 = await db.introduction.create({
    data: { fromUserId: ibrahem.id, targetContactId: hassan.id, viaContactId: reem.id, opportunityId: oppMawred.id, message: 'Ask Reem to connect Badr with Hassan Al-Marzouqi — Emaar Gulf has recurring building-materials offtake fits for Mawred mandates.', messageAr: 'اطلب من ريم توصيل بدر بحسن المرزوقي — لدى إعمار الخليج العقارية احتياجات متكررة لشراء مواد البناء تناسب تفويضات موارد.', status: 'ACCEPTED', createdAt: daysAgo(7) },
  })

  // ---------- Audit trail (actions/entity ids follow src/lib audit conventions) ----------
  const novaEvidence = await db.evidence.findFirst({ where: { subjectId: ibNovaDoc.id, origin: 'AI_EXTRACTED' } })
  const firstPayment = await db.ledgerEntry.findFirst({ where: { dealId: dealSettled.id, type: 'PAYMENT' }, orderBy: { createdAt: 'asc' } })
  await db.auditLog.createMany({
    data: [
      { userId: ibrahem.id, action: 'contact.create', entity: 'Contact', entityId: mohsen.id, meta: J({ name: 'Mohsen Al-Anzi', visibility: 'SHARED' }), createdAt: daysAgo(12) },
      { userId: basem.id, action: 'inbox.capture', entity: 'InboxItem', entityId: ibNovaDoc.id, meta: J({ channel: 'DOCUMENT' }), createdAt: daysAgo(11) },
      { userId: basem.id, action: 'evidence.create', entity: 'Evidence', entityId: novaEvidence?.id, meta: J({ subjectType: 'INBOX', subjectId: ibNovaDoc.id }), createdAt: daysAgo(10) },
      { userId: ibrahem.id, action: 'opportunity.create', entity: 'Opportunity', entityId: oppBuyerHorizon.id, meta: J({ title: oppBuyerHorizon.title, visibility: 'SHARED' }), createdAt: daysAgo(9) },
      { userId: ibrahem.id, action: 'opportunity.share', entity: 'Opportunity', entityId: oppBuyerHorizon.id, meta: J({ visibility: 'SHARED', role: 'PARTNER' }), createdAt: daysAgo(9) },
      { userId: ibrahem.id, action: 'introduction.request', entity: 'Introduction', entityId: intro2.id, meta: J({ target: 'Hassan Al-Marzouqi', via: 'Reem Al-Dossary' }), createdAt: daysAgo(7) },
      { userId: basem.id, action: 'opportunity.create', entity: 'Opportunity', entityId: oppIceline.id, meta: J({ title: oppIceline.title, visibility: 'SHARED' }), createdAt: daysAgo(7) },
      { userId: basem.id, action: 'ledger.append', entity: 'LedgerEntry', entityId: firstPayment?.id, meta: J({ dealId: dealSettled.id, type: 'PAYMENT', amountCents: 3000000 }), createdAt: daysAgo(4) },
      { userId: ibrahem.id, action: 'deal.create', entity: 'Deal', entityId: dealActive.id, meta: J({ title: dealActive.title, valueCents: 425000000 }), createdAt: daysAgo(3) },
      { userId: ibrahem.id, action: 'match.accepted', entity: 'Match', entityId: matchAccepted.id, meta: J({ a: m1a, b: m1b, score: 100 }), createdAt: daysAgo(2) },
      { userId: ibrahem.id, action: 'inbox.capture', entity: 'InboxItem', entityId: ibFahad.id, meta: J({ channel: 'WHATSAPP' }), createdAt: daysAgo(1) },
    ],
  })

  // ---------- Suggestions: stored rows = what the engine computes (D60) ----------
  // The three rows above are a starting point only. The dashboard reads STORED
  // suggestions and nothing recomputes until the first opportunity write, so a
  // fresh database would show 2 hand-written pairs while GET /api/matches
  // computes the full set. Run the same recompute the write path uses; it
  // never touches a decision (the ACCEPTED pair above stays as seeded).
  // Imported here, not at the top: src/lib/db.ts must open the database only
  // after the guard above has passed.
  const { recomputeMatchesForPartners } = await import('../src/lib/match-service')
  await recomputeMatchesForPartners({ notify: false }) // seeded pairs are not news (D58)
  const [suggested, accepted] = await Promise.all([
    db.match.count({ where: { status: 'SUGGESTED' } }),
    db.match.count({ where: { status: 'ACCEPTED' } }),
  ])

  console.log('Seed complete (rich dataset):', {
    ibrahem: ibrahem.id, basem: basem.id,
    companies: 14, contacts: 29, opportunities: 12, inboxItems: 14,
    matches: { suggested, accepted }, deals: 2, acceptedMatchPair: [m1a, m1b],
  })
}

main()
  .catch((e) => { console.error(e); process.exit(1) })
  .finally(() => db.$disconnect())
