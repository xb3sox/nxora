import { NextRequest, NextResponse } from 'next/server'
import { db } from '@/lib/db'
import { requireUser, handleError, HttpError } from '@/lib/session'
import { visibleRelatedId } from '@/lib/related'
import { audit } from '@/lib/audit'
import { publishRefresh } from '@/lib/events-bus'
import { z } from 'zod'
import { parseBody, requiredText, optionalId, optionalDate, optionalEnum, strictEnum } from '@/lib/body'
import { PRIORITIES, TASK_RELATED_TYPES, TASK_STATUSES } from '@/lib/enums'

const UpdateTask = z.object({
  status: strictEnum(TASK_STATUSES, 'Invalid status'),
  title: requiredText('Title is required').optional(),
  priority: strictEnum(PRIORITIES, 'Invalid priority'),
  dueAt: optionalDate('Invalid due date'),
  // '' and null both clear the link.
  relatedType: optionalEnum([...TASK_RELATED_TYPES, ''], 'Invalid related record'),
  relatedId: optionalId(),
})

async function visibleTask(id: string, userId: string) {
  const task = await db.task.findUnique({ where: { id } })
  if (!task || (task.assigneeId !== userId && task.createdById !== userId)) throw new HttpError(404, 'Not found')
  return task
}

export async function PATCH(req: NextRequest, ctx: { params: Promise<{ id: string }> }) {
  try {
    const user = await requireUser(req)
    const { id } = await ctx.params
    const task = await visibleTask(id, user.id)
    const body = await parseBody(req, UpdateTask)
    const data: Record<string, unknown> = {}
    if (body.status === 'DONE') {
      data.status = 'DONE'
      data.completedAt = new Date()
    } else if (body.status === 'OPEN') {
      data.status = 'OPEN'
      data.completedAt = null
    }
    if (body.title !== undefined) data.title = body.title
    if (body.priority !== undefined) data.priority = body.priority
    if (body.dueAt !== undefined) data.dueAt = body.dueAt ? new Date(body.dueAt) : null
    // Optional entity link (schema: OPPORTUNITY | CONTACT | DEAL | INBOX).
    if (body.relatedType !== undefined) {
      if (body.relatedType == null || body.relatedType === '') {
        data.relatedType = null
        data.relatedId = null
      } else {
        if (body.relatedId && !(await visibleRelatedId(body.relatedType, body.relatedId, user.id))) {
          throw new HttpError(400, 'Invalid related record')
        }
        data.relatedType = body.relatedType
        data.relatedId = body.relatedId || null
      }
    } else if (body.relatedId !== undefined) {
      if (body.relatedId && task.relatedType && !(await visibleRelatedId(task.relatedType, body.relatedId, user.id))) {
        throw new HttpError(400, 'Invalid related record')
      }
      data.relatedId = body.relatedId || null
    }
    if (Object.keys(data).length === 0) throw new HttpError(400, 'Nothing to update')
    // Only the assignee can complete/reopen a task.
    if ('status' in data && task.assigneeId !== user.id) throw new HttpError(403, 'Only the assignee can change completion')
    const updated = await db.task.update({ where: { id }, data })
    await audit(user.id, 'task.update', 'Task', id, { changed: Object.keys(data) })
    publishRefresh(user.id, ['tasks', 'notifications'])
    return NextResponse.json({ task: updated })
  } catch (e) { return handleError(e, req) }
}

export async function DELETE(req: NextRequest, ctx: { params: Promise<{ id: string }> }) {
  try {
    const user = await requireUser(req)
    const { id } = await ctx.params
    const task = await visibleTask(id, user.id)
    if (task.createdById !== user.id && task.assigneeId !== user.id) throw new HttpError(403, 'Forbidden')
    await db.task.delete({ where: { id } })
    await audit(user.id, 'task.delete', 'Task', id, {})
    publishRefresh(user.id, ['tasks', 'notifications'])
    return NextResponse.json({ ok: true })
  } catch (e) { return handleError(e, req) }
}
