import { NextRequest, NextResponse } from 'next/server'
import { db } from '@/lib/db'
import { requireUser, canSee, orgPartnerIds, handleError, HttpError } from '@/lib/session'
import { audit } from '@/lib/audit'
import { scrubLinked, visibleRefs, visibleRelatedId } from '@/lib/related'

/**
 * POST /api/introductions — request an introduction to a target person via a
 * mutual contact. The engine verifies the requester can actually see the
 * connecting relationship — no indirect discovery of private contacts — and,
 * when an opportunity is named, that the requester can see it too (D59).
 */
export async function GET(req: NextRequest) {
  try {
    const user = await requireUser(req)
    const rows = await db.introduction.findMany({
      where: { fromUserId: user.id },
      orderBy: { createdAt: 'desc' },
      include: {
        target: { select: { id: true, name: true, nameAr: true, title: true, titleAr: true, company: { select: { id: true, name: true, nameAr: true } } } },
        via: { select: { id: true, name: true, nameAr: true, title: true, titleAr: true, company: { select: { id: true, name: true, nameAr: true } } } },
      },
    })
    // A contact can be un-shared after the introduction was requested: such
    // rows are hidden, and a private company behind a visible contact is dropped.
    const refs = await visibleRefs(user.id)
    const introductions = rows
      .filter(r => refs.contacts.has(r.target.id) && refs.contacts.has(r.via.id))
      .map(r => ({ ...r, target: scrubLinked(r.target, refs), via: scrubLinked(r.via, refs) }))
    return NextResponse.json({ introductions })
  } catch (e) { return handleError(e, req) }
}

export async function POST(req: NextRequest) {
  try {
    const user = await requireUser(req)
    const partners = await orgPartnerIds()
    const body = await req.json()
    if (!body?.targetContactId || !body?.viaContactId) throw new HttpError(400, 'targetContactId and viaContactId are required')

    // Both contacts must be visible to the requester.
    const [target, via] = await Promise.all([
      db.contact.findUnique({ where: { id: body.targetContactId } }),
      db.contact.findUnique({ where: { id: body.viaContactId } }),
    ])
    if (!target || !canSee(target, user.id, partners)) throw new HttpError(404, 'Target contact not found')
    if (!via || !canSee(via, user.id, partners)) throw new HttpError(404, 'Connecting contact not found')

    // There must be a real relationship path: via ↔ target.
    const edge = await db.relationship.findFirst({
      where: { OR: [{ fromContactId: via.id, toContactId: target.id }, { fromContactId: target.id, toContactId: via.id }] },
    })
    if (!edge) throw new HttpError(422, 'No relationship found between these contacts')

    // The linked opportunity must be one the requester can see (D59). A
    // hidden id and a missing one get the same answer, so neither is confirmed.
    const opportunityId = body.opportunityId || null
    if (opportunityId && (typeof opportunityId !== 'string' || !(await visibleRelatedId('OPPORTUNITY', opportunityId, user.id)))) {
      throw new HttpError(400, 'Invalid related record')
    }

    const intro = await db.introduction.create({
      data: {
        fromUserId: user.id,
        targetContactId: target.id,
        viaContactId: via.id,
        opportunityId,
        message: body.message?.trim() || null,
        status: 'REQUESTED',
      },
    })
    await audit(user.id, 'introduction.request', 'Introduction', intro.id, { target: target.name, via: via.name })
    return NextResponse.json({ introduction: intro }, { status: 201 })
  } catch (e) { return handleError(e, req) }
}

/** PATCH — update intro status (REQUESTED → MADE → ACCEPTED / DECLINED). */
export async function PATCH(req: NextRequest) {
  try {
    const user = await requireUser(req)
    const body = await req.json()
    if (!body?.id) throw new HttpError(400, 'id required')
    if (!['REQUESTED', 'MADE', 'ACCEPTED', 'DECLINED'].includes(body.status)) throw new HttpError(400, 'Invalid status')
    const intro = await db.introduction.findUnique({ where: { id: body.id } })
    if (!intro || intro.fromUserId !== user.id) throw new HttpError(404, 'Not found')
    const updated = await db.introduction.update({ where: { id: body.id }, data: { status: body.status } })
    await audit(user.id, 'introduction.update', 'Introduction', body.id, { status: body.status })
    return NextResponse.json({ introduction: updated })
  } catch (e) { return handleError(e, req) }
}
