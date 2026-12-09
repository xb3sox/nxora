import { NextRequest, NextResponse } from 'next/server'
import { db } from '@/lib/db'
import { requireUser, handleError, HttpError } from '@/lib/session'
import { visibleOpportunities } from '@/lib/list-queries'
import { assertLinkable } from '@/lib/related'
import { audit } from '@/lib/audit'
import { publishRefresh } from '@/lib/events-bus'
import { recomputeMatchesForPartners } from '@/lib/match-service'
import { z } from 'zod'
import { parseBody, requiredText, optionalText, optionalId, optionalAmount, optionalCurrency, optionalEnum, minorUnits } from '@/lib/body'
import { OPPORTUNITY_CATEGORIES, PRIORITIES, VISIBILITIES } from '@/lib/enums'

const CreateOpportunity = z.object({
  title: requiredText('Title is required'),
  category: optionalEnum(OPPORTUNITY_CATEGORIES, 'Invalid category'),
  description: optionalText,
  requirements: optionalText,
  offer: optionalText,
  budget: optionalAmount('Invalid budget'),
  currency: optionalCurrency,
  location: optionalText,
  timeline: optionalText,
  priority: optionalEnum(PRIORITIES, 'Invalid priority'),
  source: optionalText,
  contactId: optionalId(),
  visibility: optionalEnum(VISIBILITIES, 'Invalid visibility'),
})

/** GET /api/opportunities?q=&status=&category= — permission-aware list.
 * Scoping + filters live in the shared helper (also the CSV export's source
 * of truth, B2) so the two surfaces can never diverge. */
export async function GET(req: NextRequest) {
  try {
    const user = await requireUser(req)
    const sp = req.nextUrl.searchParams
    const visible = await visibleOpportunities(user.id, {
      q: sp.get('q'),
      status: sp.get('status'),
      category: sp.get('category'),
    })
    return NextResponse.json({ opportunities: visible })
  } catch (e) { return handleError(e, req) }
}

/** POST /api/opportunities */
export async function POST(req: NextRequest) {
  try {
    const user = await requireUser(req)
    const body = await parseBody(req, CreateOpportunity)
    // '' / null = no budget; otherwise integer minor units within the Int column (D51).
    const cents = body.budget == null || body.budget === '' ? null : minorUnits(body.budget, 'Invalid budget')
    if (cents !== null && cents < 0) throw new HttpError(400, 'Invalid budget')

    await assertLinkable('CONTACT', body.contactId, user.id)

    const opportunity = await db.opportunity.create({
      data: {
        title: body.title,
        category: body.category ?? 'OTHER',
        description: body.description?.trim() || null,
        requirements: body.requirements?.trim() || null,
        offer: body.offer?.trim() || null,
        budgetCents: cents,
        currency: body.currency ?? 'SAR',
        location: body.location?.trim() || null,
        timeline: body.timeline?.trim() || null,
        priority: body.priority ?? 'MEDIUM',
        source: body.source?.trim() || null,
        contactId: body.contactId || null,
        ownerId: user.id,
        visibility: body.visibility === 'SHARED' ? 'SHARED' : 'PRIVATE',
        status: 'OPEN',
      },
    })
    await audit(user.id, 'opportunity.create', 'Opportunity', opportunity.id, { title: opportunity.title, visibility: opportunity.visibility })
    publishRefresh('*', ['opportunities'])
    // Live matching: recompute suggestions as soon as the inputs change so
    // the match queue reflects the current pipeline, never stale rows.
    await recomputeMatchesForPartners()
    return NextResponse.json({ opportunity }, { status: 201 })
  } catch (e) { return handleError(e, req) }
}
