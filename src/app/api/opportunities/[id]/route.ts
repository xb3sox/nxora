import { NextRequest, NextResponse } from 'next/server'
import { db } from '@/lib/db'
import { requireUser, canSee, orgPartnerIds, handleError, HttpError } from '@/lib/session'
import { audit } from '@/lib/audit'
import { recomputeMatches } from '@/lib/match-service'

async function loadVisible(id: string, userId: string) {
  const partners = await orgPartnerIds()
  const opp = await db.opportunity.findUnique({
    where: { id },
    include: {
      contact: { select: { id: true, name: true } },
      owner: { select: { id: true, name: true, hue: true } },
      collaborators: { include: { user: { select: { id: true, name: true, hue: true } } } },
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
    return NextResponse.json({ opportunity: opp, evidence, tasks })
  } catch (e) { return handleError(e) }
}

export async function PATCH(req: NextRequest, ctx: { params: Promise<{ id: string }> }) {
  try {
    const user = await requireUser(req)
    const { id } = await ctx.params
    const opp = await loadVisible(id, user.id)
    if (opp.ownerId !== user.id) throw new HttpError(403, 'Only the owner can edit this opportunity')
    const body = await req.json()
    const data: Record<string, unknown> = {}
    for (const k of ['title', 'description', 'requirements', 'offer', 'location', 'timeline', 'source']) {
      if (k in body) data[k] = body[k]?.trim?.() ?? body[k] ?? null
    }
    for (const k of ['category', 'status', 'priority', 'currency']) {
      if (k in body) data[k] = body[k]
    }
    if ('contactId' in body) data.contactId = body.contactId || null
    if ('visibility' in body) {
      if (!['PRIVATE', 'SHARED'].includes(body.visibility)) throw new HttpError(400, 'Invalid visibility')
      data.visibility = body.visibility
    }
    if ('budget' in body) {
      const cents = body.budget === null || body.budget === '' ? null : Math.round(parseFloat(body.budget) * 100)
      if (cents !== null && (!Number.isFinite(cents) || cents < 0)) throw new HttpError(400, 'Invalid budget')
      data.budgetCents = cents
    }
    const updated = await db.opportunity.update({ where: { id }, data })
    await audit(user.id, 'opportunity.update', 'Opportunity', id, { changed: Object.keys(data) })
    // Structured fields feed the matching engine — refresh suggestions on change.
    await recomputeMatches(user.id)
    return NextResponse.json({ opportunity: updated })
  } catch (e) { return handleError(e) }
}

export async function DELETE(req: NextRequest, ctx: { params: Promise<{ id: string }> }) {
  try {
    const user = await requireUser(req)
    const { id } = await ctx.params
    const opp = await loadVisible(id, user.id)
    if (opp.ownerId !== user.id) throw new HttpError(403, 'Only the owner can delete this opportunity')
    await db.opportunityCollaborator.deleteMany({ where: { opportunityId: id } })
    await db.match.deleteMany({ where: { OR: [{ opportunityAId: id }, { opportunityBId: id }] } })
    await db.opportunity.delete({ where: { id } })
    await audit(user.id, 'opportunity.delete', 'Opportunity', id, { title: opp.title })
    return NextResponse.json({ ok: true })
  } catch (e) { return handleError(e) }
}
