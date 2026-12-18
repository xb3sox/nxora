import { NextRequest, NextResponse } from 'next/server'
import { db } from '@/lib/db'
import { requireUser, canSee, orgPartnerIds, handleError, HttpError } from '@/lib/session'
import { audit } from '@/lib/audit'
import { publishRefresh } from '@/lib/events-bus'
import { refreshMatchesAfterWrite } from '@/lib/match-refresh'
import { z } from 'zod'
import { parseBody, optionalEnum } from '@/lib/body'

/** Absent fields keep their defaults (SHARED / COLLABORATOR); a body that is
 *  not an object, or an unknown value, is refused — it must never share. */
const ShareOpportunity = z.object({
  visibility: optionalEnum(['SHARED', 'PRIVATE'], 'Invalid visibility'),
  role: optionalEnum(['COLLABORATOR', 'OBSERVER'], 'Invalid role'),
})

/**
 * POST /api/opportunities/[id]/share — share with the partner (keeps owner attribution).
 * Body: { visibility: "SHARED" | "PRIVATE", role?: "COLLABORATOR" | "OBSERVER" }
 */
export async function POST(req: NextRequest, ctx: { params: Promise<{ id: string }> }) {
  try {
    const user = await requireUser(req)
    const { id } = await ctx.params
    const partners = await orgPartnerIds()
    const opp = await db.opportunity.findUnique({ where: { id } })
    if (!opp || !canSee(opp, user.id, partners)) throw new HttpError(404, 'Not found')
    if (opp.ownerId !== user.id) throw new HttpError(403, 'Only the owner can change sharing')

    const body = await parseBody(req, ShareOpportunity)
    const visibility = body.visibility === 'PRIVATE' ? 'PRIVATE' : 'SHARED'
    const role = body.role === 'OBSERVER' ? 'OBSERVER' : 'COLLABORATOR'

    const updated = await db.opportunity.update({ where: { id }, data: { visibility } })

    if (visibility === 'SHARED') {
      const others = partners.filter(p => p !== user.id)
      for (const p of others) {
        await db.opportunityCollaborator.upsert({
          where: { opportunityId_userId: { opportunityId: id, userId: p } },
          create: { opportunityId: id, userId: p, role },
          update: { role },
        })
      }
    } else {
      await db.opportunityCollaborator.deleteMany({ where: { opportunityId: id } })
    }

    await audit(user.id, visibility === 'SHARED' ? 'opportunity.share' : 'opportunity.unshare', 'Opportunity', id, { visibility, role })
    publishRefresh('*', ['opportunities'])
    // Visibility is a match input: what each partner can pair this with just changed.
    await refreshMatchesAfterWrite(req)
    return NextResponse.json({ opportunity: updated })
  } catch (e) { return handleError(e, req) }
}
