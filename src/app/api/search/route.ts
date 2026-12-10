import { NextRequest, NextResponse } from 'next/server'
import { db } from '@/lib/db'
import { requireUser, canSee, orgPartnerIds, handleError, maskForViewer } from '@/lib/session'
import { scrubLinked, visibleRefs } from '@/lib/related'

/**
 * GET /api/search?q= — global permission-aware search.
 * Applies identical visibility rules to every entity type.
 */
export async function GET(req: NextRequest) {
  try {
    const user = await requireUser(req)
    const partners = await orgPartnerIds()
    const q = req.nextUrl.searchParams.get('q')?.trim() ?? ''
    if (!q) return NextResponse.json({ contacts: [], companies: [], opportunities: [], deals: [], tasks: [], inbox: [] })

    // Match in the DB (SQLite LIKE: ASCII case-insensitive; Arabic has no case) so
    // results are never limited to the first N rows; scope is applied in the same query.
    const any = (...fields: string[]) => fields.map(f => ({ [f]: { contains: q } }))
    const visible = { OR: [{ ownerId: user.id }, { visibility: 'SHARED' }] }

    const [contacts, companies, opportunities, deals, tasks, inbox] = await Promise.all([
      db.contact.findMany({
        where: { AND: [visible, { OR: [...any('name', 'nameAr', 'title', 'titleAr', 'email', 'phone'), { company: { AND: [visible, { OR: any('name', 'nameAr') }] } }] }] },
        include: { company: { select: { id: true, name: true, nameAr: true } } },
        take: 8,
      }),
      db.company.findMany({ where: { AND: [visible, { OR: any('name', 'nameAr', 'industry', 'location') }] }, take: 5 }),
      db.opportunity.findMany({
        where: { AND: [visible, { OR: any('title', 'titleAr', 'description', 'descriptionAr', 'location') }] },
        include: { owner: { select: { name: true, nameAr: true } } },
        take: 8,
      }),
      db.deal.findMany({
        where: { AND: [{ OR: [{ ownerId: user.id }, { participants: { some: { userId: user.id } } }] }, { OR: any('title', 'titleAr', 'counterparty', 'counterpartyAr') }] },
        take: 5,
      }),
      db.task.findMany({
        where: { AND: [{ OR: [{ assigneeId: user.id }, { createdById: user.id }] }, { OR: any('title', 'titleAr') }] },
        take: 5,
      }),
      db.inboxItem.findMany({ where: { ownerId: user.id, OR: any('senderName', 'senderNameAr', 'content', 'contentAr', 'subject', 'subjectAr') }, take: 5 }),
    ])

    const refs = await visibleRefs(user.id)
    // canSee re-check is defense in depth (R1) on top of the query scope.
    return NextResponse.json({
      contacts: contacts.filter(c => canSee(c, user.id, partners)).map(c => scrubLinked(maskForViewer(c, user.id), refs)),
      companies,
      opportunities: opportunities.filter(o => canSee(o, user.id, partners)),
      deals,
      tasks,
      inbox,
    })
  } catch (e) { return handleError(e, req) }
}
