import { NextRequest, NextResponse } from 'next/server'
import { db } from '@/lib/db'
import { requireUser, canSee, orgPartnerIds, handleError, HttpError } from '@/lib/session'
import { audit } from '@/lib/audit'
import { publishRefresh } from '@/lib/events-bus'

/** GET /api/deals — deal room list with computed commission state. */
export async function GET(req: NextRequest) {
  try {
    const user = await requireUser(req)
    const partners = await orgPartnerIds()
    // A deal is visible to any partner that participates in it or owns it.
    const deals = await db.deal.findMany({
      where: {
        OR: [
          { ownerId: user.id },
          { participants: { some: { userId: user.id } } },
        ],
      },
      include: {
        participants: { include: { user: { select: { id: true, name: true, nameAr: true, hue: true } } } },
        agreements: { include: { user: { select: { id: true, name: true, nameAr: true, hue: true } } } },
        opportunity: { select: { id: true, title: true, titleAr: true } },
        owner: { select: { id: true, name: true, nameAr: true, hue: true } },
        ledger: { orderBy: { createdAt: 'asc' } },
      },
      orderBy: { createdAt: 'desc' },
    })
    void partners
    return NextResponse.json({ deals })
  } catch (e) { return handleError(e, req) }
}

/** POST /api/deals — create deal. Human approval handled in-product (audited). */
export async function POST(req: NextRequest) {
  try {
    const user = await requireUser(req)
    const body = await req.json()
    if (!body?.title?.trim()) throw new HttpError(400, 'Title is required')
    const valueCents = body.value != null ? Math.round(parseFloat(body.value) * 100) : 0
    if (!Number.isFinite(valueCents) || valueCents < 0) throw new HttpError(400, 'Invalid value')

    // A linked opportunity must exist and be visible to the creator.
    let opportunityId: string | null = null
    if (body.opportunityId) {
      const partners = await orgPartnerIds()
      const opp = await db.opportunity.findUnique({
        where: { id: body.opportunityId },
        select: { id: true, ownerId: true, visibility: true },
      })
      if (!opp || !canSee(opp, user.id, partners)) throw new HttpError(400, 'Invalid opportunity reference')
      opportunityId = opp.id
    }

    const deal = await db.deal.create({
      data: {
        title: body.title.trim(),
        titleAr: body.titleAr?.trim() || null,
        opportunityId,
        ownerId: user.id,
        counterparty: body.counterparty?.trim() || null,
        // AR mirror (D23) — same trim/normalize contract as counterparty/titleAr.
        counterpartyAr: body.counterpartyAr?.trim() || null,
        valueCents,
        currency: body.currency ?? 'SAR',
        status: 'ACTIVE',
      },
    })
    await db.dealParticipant.create({
      data: { dealId: deal.id, userId: user.id, role: 'LEAD', sharePercent: 100 },
    })
    if (valueCents > 0) {
      await db.ledgerEntry.create({
        data: { dealId: deal.id, type: 'EXPECTED', amountCents: valueCents, currency: deal.currency, note: 'Deal created', actorId: user.id },
      })
    }
    await audit(user.id, 'deal.create', 'Deal', deal.id, { title: deal.title, valueCents })
    publishRefresh('*', ['deals', 'opportunities'])
    return NextResponse.json({ deal }, { status: 201 })
  } catch (e) { return handleError(e, req) }
}
