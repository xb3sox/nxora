import { NextRequest, NextResponse } from 'next/server'
import { db } from '@/lib/db'
import { requireUser, canSee, orgPartnerIds, handleError, HttpError } from '@/lib/session'
import { audit } from '@/lib/audit'
import { assertLinkable, scrubLinked, visibleRefs } from '@/lib/related'
import { publishRefresh } from '@/lib/events-bus'
import { releaseUnmatched } from '@/lib/match-service'
import { refreshMatchesAfterWrite } from '@/lib/match-refresh'
import { z } from 'zod'
import { parseBody, requiredText, optionalText, optionalId, optionalAmount, strictEnum, minorUnits } from '@/lib/body'
import { OPPORTUNITY_CATEGORIES, OPPORTUNITY_STATUSES, PRIORITIES, VISIBILITIES } from '@/lib/enums'

const TEXT_FIELDS = ['description', 'requirements', 'offer', 'location', 'timeline', 'source'] as const

const UpdateOpportunity = z.object({
  title: requiredText('Title is required').optional(),
  description: optionalText,
  requirements: optionalText,
  offer: optionalText,
  location: optionalText,
  timeline: optionalText,
  source: optionalText,
  category: strictEnum(OPPORTUNITY_CATEGORIES, 'Invalid category'),
  status: strictEnum(OPPORTUNITY_STATUSES, 'Invalid status'),
  priority: strictEnum(PRIORITIES, 'Invalid priority'),
  currency: z.string({ error: 'Invalid currency' }).regex(/^[A-Z]{3}$/, { error: 'Invalid currency' }).optional(),
  contactId: optionalId(),
  visibility: strictEnum(VISIBILITIES, 'Invalid visibility'),
  budget: optionalAmount('Invalid budget'),
})

async function loadVisible(id: string, userId: string) {
  const partners = await orgPartnerIds()
  const opp = await db.opportunity.findUnique({
    where: { id },
    include: {
      contact: { select: { id: true, name: true, nameAr: true } },
      owner: { select: { id: true, name: true, nameAr: true, hue: true } },
      collaborators: { include: { user: { select: { id: true, name: true, nameAr: true, hue: true } } } },
    },
  })
  if (!opp || !canSee(opp, userId, partners)) throw new HttpError(404, 'Not found')
  return opp
}

export async function GET(req: NextRequest, ctx: { params: Promise<{ id: string }> }) {
  try {
    const user = await requireUser(req)
    const { id } = await ctx.params
    const opp = await loadVisible(id, user.id)
    const evidence = await db.evidence.findMany({
      where: { subjectType: 'OPPORTUNITY', subjectId: id },
      orderBy: { createdAt: 'desc' },
    })
    const tasks = await db.task.findMany({
      where: { relatedType: 'OPPORTUNITY', relatedId: id, OR: [{ assigneeId: user.id }, { createdById: user.id }] },
    })
    return NextResponse.json({ opportunity: scrubLinked(opp, await visibleRefs(user.id)), evidence, tasks })
  } catch (e) { return handleError(e, req) }
}

export async function PATCH(req: NextRequest, ctx: { params: Promise<{ id: string }> }) {
  try {
    const user = await requireUser(req)
    const { id } = await ctx.params
    const opp = await loadVisible(id, user.id)
    if (opp.ownerId !== user.id) throw new HttpError(403, 'Only the owner can edit this opportunity')
    const body = await parseBody(req, UpdateOpportunity)
    const data: Record<string, unknown> = {}
    if (body.title !== undefined) data.title = body.title
    for (const k of TEXT_FIELDS) {
      if (k in body) data[k] = body[k]?.trim() ?? null
    }
    for (const k of ['category', 'status', 'priority', 'currency'] as const) {
      if (body[k] !== undefined) data[k] = body[k]
    }
    if ('contactId' in body) {
      await assertLinkable('CONTACT', body.contactId, user.id, opp.contactId)
      data.contactId = body.contactId || null
    }
    if (body.visibility !== undefined) data.visibility = body.visibility
    if (body.budget !== undefined) {
      const cents = body.budget === null || body.budget === '' ? null : minorUnits(body.budget, 'Invalid budget')
      if (cents !== null && cents < 0) throw new HttpError(400, 'Invalid budget')
      data.budgetCents = cents
    }
    const updated = await db.opportunity.update({ where: { id }, data })
    await audit(user.id, 'opportunity.update', 'Opportunity', id, { changed: Object.keys(data) })
    publishRefresh('*', ['opportunities'])
    // Structured fields feed the matching engine — refresh suggestions on change.
    await refreshMatchesAfterWrite(req)
    return NextResponse.json({ opportunity: updated })
  } catch (e) { return handleError(e, req) }
}

export async function DELETE(req: NextRequest, ctx: { params: Promise<{ id: string }> }) {
  try {
    const user = await requireUser(req)
    const { id } = await ctx.params
    const opp = await loadVisible(id, user.id)
    if (opp.ownerId !== user.id) throw new HttpError(403, 'Only the owner can delete this opportunity')
    // Counterparts of ACCEPTED matches pointing at this opportunity — their
    // MATCHED status may need re-evaluation once those matches disappear.
    const accepted = await db.match.findMany({
      where: { status: 'ACCEPTED', OR: [{ opportunityAId: id }, { opportunityBId: id }] },
      select: { opportunityAId: true, opportunityBId: true },
    })
    const counterpartIds = [...new Set(accepted.map((m) => (m.opportunityAId === id ? m.opportunityBId : m.opportunityAId)))]
    await db.opportunityCollaborator.deleteMany({ where: { opportunityId: id } })
    await db.match.deleteMany({ where: { OR: [{ opportunityAId: id }, { opportunityBId: id }] } })
    // Cascade the same class of rows the inbox delete cascades: evidence rows
    // belong to their subject (no orphans), and linked tasks keep existing but
    // drop the dead relation (tasks are user work items, never deleted here).
    await db.evidence.deleteMany({ where: { subjectType: 'OPPORTUNITY', subjectId: id } })
    await db.task.updateMany({ where: { relatedType: 'OPPORTUNITY', relatedId: id }, data: { relatedType: null, relatedId: null } })
    await db.opportunity.delete({ where: { id } })
    await audit(user.id, 'opportunity.delete', 'Opportunity', id, { title: opp.title })
    publishRefresh('*', ['opportunities'])
    // Counterpart re-evaluation: an opportunity whose ONLY accepted match was
    // the deleted one is no longer matched — revert MATCHED → OPEN. Later
    // pipeline stages (NEGOTIATION/WON/LOST/ARCHIVED) are never touched, and a
    // counterpart that keeps another accepted match stays MATCHED.
    for (const counterpartId of await releaseUnmatched(counterpartIds)) {
      await audit(user.id, 'opportunity.update', 'Opportunity', counterpartId, {
        status: 'OPEN',
        reason: 'accepted match counterpart deleted',
      })
    }
    return NextResponse.json({ ok: true })
  } catch (e) { return handleError(e, req) }
}
