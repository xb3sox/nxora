import { NextRequest, NextResponse } from 'next/server'
import { db } from '@/lib/db'
import { requireUser, canSee, orgPartnerIds, handleError, HttpError } from '@/lib/session'
import { visibleDeals } from '@/lib/list-queries'
import { audit } from '@/lib/audit'
import { publishRefresh } from '@/lib/events-bus'
import { z } from 'zod'
import { parseBody, requiredText, optionalText, optionalId, optionalAmount, optionalCurrency, minorUnits } from '@/lib/body'

const CreateDeal = z.object({
  title: requiredText('Title is required'),
  titleAr: optionalText,
  counterparty: optionalText,
  counterpartyAr: optionalText,
  value: optionalAmount('Invalid value'),
  currency: optionalCurrency,
  opportunityId: optionalId('Invalid opportunity reference'),
})

/** GET /api/deals — deal room list with computed commission state.
 * Visibility (owner or participant) lives in the shared helper, which is also
 * the CSV export's source of truth (B2). */
export async function GET(req: NextRequest) {
  try {
    const user = await requireUser(req)
    const deals = await visibleDeals(user.id)
    return NextResponse.json({ deals })
  } catch (e) { return handleError(e, req) }
}

/** POST /api/deals — create deal. Human approval handled in-product (audited). */
export async function POST(req: NextRequest) {
  try {
    const user = await requireUser(req)
    const body = await parseBody(req, CreateDeal)
    // '' / null = no value yet; otherwise integer minor units within the Int column (D51).
    const valueCents = body.value == null || body.value === '' ? 0 : minorUnits(body.value, 'Invalid value')
    if (valueCents < 0) throw new HttpError(400, 'Invalid value')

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
        title: body.title,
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
