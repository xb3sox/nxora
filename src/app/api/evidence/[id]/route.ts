import { NextRequest, NextResponse } from 'next/server'
import { db } from '@/lib/db'
import { requireUser, handleError, HttpError } from '@/lib/session'
import { audit } from '@/lib/audit'

/**
 * PATCH /api/evidence/[id] — verification workflow.
 * Verification is a human decision; AI confidence is informational only.
 * Original evidence is preserved — status transitions are recorded with reviewer + date.
 */
export async function PATCH(req: NextRequest, ctx: { params: Promise<{ id: string }> }) {
  try {
    const user = await requireUser(req)
    const { id } = await ctx.params
    const evidence = await db.evidence.findUnique({ where: { id } })
    if (!evidence) throw new HttpError(404, 'Not found')
    const body = await req.json()
    if (!['UNVERIFIED', 'VERIFIED', 'DISPUTED', 'OUTDATED'].includes(body.status)) {
      throw new HttpError(400, 'Invalid status')
    }
    const updated = await db.evidence.update({
      where: { id },
      data: {
        status: body.status,
        reviewerId: user.id,
        verifiedAt: new Date(),
      },
    })
    await audit(user.id, 'evidence.verify', 'Evidence', id, { status: body.status, prior: evidence.status })
    return NextResponse.json({ evidence: updated })
  } catch (e) { return handleError(e) }
}

export async function DELETE(req: NextRequest, ctx: { params: Promise<{ id: string }> }) {
  try {
    const user = await requireUser(req)
    const { id } = await ctx.params
    const evidence = await db.evidence.findUnique({ where: { id } })
    if (!evidence) throw new HttpError(404, 'Not found')
    if (evidence.createdBy !== user.id) throw new HttpError(403, 'Only the author can remove an evidence note')
    await db.evidence.delete({ where: { id } })
    await audit(user.id, 'evidence.delete', 'Evidence', id, {})
    return NextResponse.json({ ok: true })
  } catch (e) { return handleError(e) }
}
