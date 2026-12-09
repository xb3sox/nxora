import { NextRequest, NextResponse } from 'next/server'
import { z } from 'zod'
import { db } from '@/lib/db'
import { requireUser, orgPartnerIds, handleError, HttpError } from '@/lib/session'
import { evidenceSubjectVisible } from '@/lib/evidence-access'
import { audit } from '@/lib/audit'
import { parseBody } from '@/lib/body'
import { EVIDENCE_STATUSES } from '@/lib/enums'

const ReviewEvidence = z.object({ status: z.enum(EVIDENCE_STATUSES, { error: 'Invalid status' }) })

/**
 * PATCH /api/evidence/[id] — verification workflow.
 * Verification is a human decision; AI confidence is informational only.
 * Original evidence is preserved — status transitions are recorded with reviewer + date.
 * Subject-visibility enforced: evidence attached to a record the reviewer
 * cannot see cannot be flipped by them.
 */

async function subjectVisible(evidence: { subjectType: string; subjectId: string }, userId: string): Promise<boolean> {
  return evidenceSubjectVisible(evidence.subjectType, evidence.subjectId, userId, await orgPartnerIds())
}

export async function PATCH(req: NextRequest, ctx: { params: Promise<{ id: string }> }) {
  try {
    const user = await requireUser(req)
    const { id } = await ctx.params
    const evidence = await db.evidence.findUnique({ where: { id } })
    if (!evidence) throw new HttpError(404, 'Not found')
    if (!(await subjectVisible(evidence, user.id))) throw new HttpError(404, 'Not found')
    const body = await parseBody(req, ReviewEvidence)
    const updated = await db.evidence.update({
      where: { id },
      data: {
        status: body.status,
        // A review stamp only exists while the note is in a reviewed state.
        reviewerId: body.status === 'UNVERIFIED' ? null : user.id,
        verifiedAt: body.status === 'UNVERIFIED' ? null : new Date(),
      },
    })
    await audit(user.id, 'evidence.verify', 'Evidence', id, { status: body.status, prior: evidence.status })
    return NextResponse.json({ evidence: updated })
  } catch (e) { return handleError(e, req) }
}

export async function DELETE(req: NextRequest, ctx: { params: Promise<{ id: string }> }) {
  try {
    const user = await requireUser(req)
    const { id } = await ctx.params
    const evidence = await db.evidence.findUnique({ where: { id } })
    // Same answer for "does not exist" and "not yours to see".
    if (!evidence || !(await subjectVisible(evidence, user.id))) throw new HttpError(404, 'Not found')
    if (evidence.createdBy !== user.id) throw new HttpError(403, 'Only the author can remove an evidence note')
    await db.evidence.delete({ where: { id } })
    await audit(user.id, 'evidence.delete', 'Evidence', id, {})
    return NextResponse.json({ ok: true })
  } catch (e) { return handleError(e, req) }
}
