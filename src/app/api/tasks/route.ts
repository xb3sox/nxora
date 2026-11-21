import { NextRequest, NextResponse } from 'next/server'
import { db } from '@/lib/db'
import { requireUser, canSee, orgPartnerIds, handleError, HttpError } from '@/lib/session'
import { audit } from '@/lib/audit'
import { publishRefresh } from '@/lib/events-bus'

/** GET /api/tasks — assignee-scoped action center. */
export async function GET(req: NextRequest) {
  try {
    const user = await requireUser(req)
    const status = req.nextUrl.searchParams.get('status')
    const rows = await db.task.findMany({
      where: {
        OR: [{ assigneeId: user.id }, { createdById: user.id }],
      },
      orderBy: [{ status: 'asc' }, { dueAt: 'asc' }],
    })
    const visible = status && status !== 'ALL' ? rows.filter(t => t.status === status) : rows
    // Resolve linked-opportunity titles so chips can name the record (not just its type).
    const oppIds = [...new Set(visible.filter(t => t.relatedType === 'OPPORTUNITY' && t.relatedId).map(t => t.relatedId as string))]
    const opps = oppIds.length ? await db.opportunity.findMany({ where: { id: { in: oppIds } }, select: { id: true, title: true, titleAr: true, ownerId: true, visibility: true } }) : []
    const partners = await orgPartnerIds()
    const titleById = new Map(opps.filter(o => canSee(o, user.id, partners)).map(o => [o.id, o.title]))
    const titleArById = new Map(opps.filter(o => canSee(o, user.id, partners)).map(o => [o.id, o.titleAr]))
    const tasks = visible.map(t => ({
      ...t,
      relatedTitle: t.relatedType === 'OPPORTUNITY' && t.relatedId ? titleById.get(t.relatedId) ?? null : null,
      relatedTitleAr: t.relatedType === 'OPPORTUNITY' && t.relatedId ? titleArById.get(t.relatedId) ?? null : null,
    }))
    return NextResponse.json({ tasks })
  } catch (e) { return handleError(e, req) }
}

export async function POST(req: NextRequest) {
  try {
    const user = await requireUser(req)
    const body = await req.json()
    if (!body?.title?.trim()) throw new HttpError(400, 'Title is required')
    const task = await db.task.create({
      data: {
        title: body.title.trim(),
        titleAr: body.titleAr?.trim() || null,
        notes: body.notes?.trim() || null,
        dueAt: body.dueAt ? new Date(body.dueAt) : null,
        priority: ['LOW', 'MEDIUM', 'HIGH', 'URGENT'].includes(body.priority) ? body.priority : 'MEDIUM',
        assigneeId: body.assigneeId || user.id,
        createdById: user.id,
        relatedType: body.relatedType || null,
        relatedId: body.relatedId || null,
      },
    })
    await audit(user.id, 'task.create', 'Task', task.id, { title: task.title })
    publishRefresh(user.id, ['tasks', 'notifications'])
    return NextResponse.json({ task }, { status: 201 })
  } catch (e) { return handleError(e, req) }
}
