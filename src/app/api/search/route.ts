import { NextRequest, NextResponse } from 'next/server'
import { db } from '@/lib/db'
import { requireUser, canSee, orgPartnerIds, handleError, maskForViewer } from '@/lib/session'

/**
 * GET /api/search?q= — global permission-aware search.
 * Applies identical visibility rules to every entity type.
 */
export async function GET(req: NextRequest) {
  try {
    const user = await requireUser(req)
    const partners = await orgPartnerIds()
    const q = req.nextUrl.searchParams.get('q')?.trim().toLowerCase() ?? ''
    if (!q) return NextResponse.json({ contacts: [], companies: [], opportunities: [], deals: [], tasks: [], inbox: [] })

    const like = (v: string | null | undefined) => v?.toLowerCase().includes(q)

    const [contacts, companies, opportunities, deals, tasks, inbox] = await Promise.all([
      db.contact.findMany({
        where: { OR: [{ ownerId: user.id }, { visibility: 'SHARED' }] },
        include: { company: { select: { name: true, nameAr: true } } },
        take: 50,
      }),
      db.company.findMany({ where: { OR: [{ ownerId: user.id }, { visibility: 'SHARED' }] }, take: 20 }),
      db.opportunity.findMany({
        where: { OR: [{ ownerId: user.id }, { visibility: 'SHARED' }] },
        include: { owner: { select: { name: true, nameAr: true } } },
        take: 30,
      }),
      db.deal.findMany({
        where: { OR: [{ ownerId: user.id }, { participants: { some: { userId: user.id } } }] },
        take: 20,
      }),
      db.task.findMany({
        where: { OR: [{ assigneeId: user.id }, { createdById: user.id }] },
        take: 20,
      }),
      db.inboxItem.findMany({ where: { ownerId: user.id }, take: 20 }),
    ])

    return NextResponse.json({
      contacts: contacts.filter(c => canSee(c, user.id, partners) && [c.name, c.title, c.email, c.phone, c.company?.name].some(like)).slice(0, 8).map(c => maskForViewer(c, user.id)),
      companies: companies.filter(c => [c.name, c.industry, c.location].some(like)).slice(0, 5),
      opportunities: opportunities.filter(o => canSee(o, user.id, partners) && [o.title, o.description, o.location].some(like)).slice(0, 8),
      deals: deals.filter(d => [d.title, d.counterparty].some(like)).slice(0, 5),
      tasks: tasks.filter(t => like(t.title)).slice(0, 5),
      inbox: inbox.filter(i => [i.senderName, i.content, i.subject].some(like)).slice(0, 5),
    })
  } catch (e) { return handleError(e, req) }
}
