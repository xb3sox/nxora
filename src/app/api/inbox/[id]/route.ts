import { NextRequest, NextResponse } from 'next/server'
import { db } from '@/lib/db'
import { requireUser, handleError, HttpError } from '@/lib/session'
import { audit } from '@/lib/audit'
import { publishRefresh } from '@/lib/events-bus'

async function ownedItem(id: string, userId: string) {
  const item = await db.inboxItem.findUnique({ where: { id } })
  if (!item || item.ownerId !== userId) throw new HttpError(404, 'Not found')
  return item
}

/** PATCH /api/inbox/[id] — status transitions (owner only). */
export async function PATCH(req: NextRequest, ctx: { params: Promise<{ id: string }> }) {
  try {
    const user = await requireUser(req)
    const { id } = await ctx.params
    await ownedItem(id, user.id)
    const body = await req.json()
    if (!['NEW', 'PROCESSED', 'ARCHIVED'].includes(body.status)) throw new HttpError(400, 'Invalid status')
    const item = await db.inboxItem.update({ where: { id }, data: { status: body.status } })
    await audit(user.id, 'inbox.status', 'InboxItem', id, { status: body.status })
    publishRefresh(user.id, ['inbox', 'notifications'])
    return NextResponse.json({ item })
  } catch (e) { return handleError(e, req) }
}

/** DELETE /api/inbox/[id] */
export async function DELETE(req: NextRequest, ctx: { params: Promise<{ id: string }> }) {
  try {
    const user = await requireUser(req)
    const { id } = await ctx.params
    const item = await ownedItem(id, user.id)
    // Cascade like the opportunities DELETE: evidence rows carry no FK to
    // InboxItem, so orphans are removed explicitly before the parent goes.
    await db.evidence.deleteMany({ where: { subjectType: 'INBOX', subjectId: id } })
    await db.inboxItem.delete({ where: { id } })
    await audit(user.id, 'inbox.delete', 'InboxItem', id, { channel: item.channel })
    publishRefresh(user.id, ['inbox', 'notifications'])
    return NextResponse.json({ ok: true })
  } catch (e) { return handleError(e, req) }
}
