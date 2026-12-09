import { NextRequest, NextResponse } from 'next/server'
import { db } from '@/lib/db'
import { requireUser, handleError, HttpError } from '@/lib/session'
import { visibleOpportunities } from '@/lib/list-queries'
import { assertLinkable } from '@/lib/related'
import { audit } from '@/lib/audit'
import { publishRefresh } from '@/lib/events-bus'
import { recomputeMatches } from '@/lib/match-service'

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
    const body = await req.json()
    if (!body?.title?.trim()) throw new HttpError(400, 'Title is required')
    const cents = body.budget != null ? Math.round(parseFloat(body.budget) * 100) : null
    if (cents !== null && (!Number.isFinite(cents) || cents < 0)) throw new HttpError(400, 'Invalid budget')

    await assertLinkable('CONTACT', body.contactId, user.id)

    const opportunity = await db.opportunity.create({
      data: {
        title: body.title.trim(),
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
    await recomputeMatches(user.id)
    return NextResponse.json({ opportunity }, { status: 201 })
  } catch (e) { return handleError(e, req) }
}
