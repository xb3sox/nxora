import { NextRequest, NextResponse } from 'next/server'
import { db } from '@/lib/db'
import { requireUser, canSee, orgPartnerIds, handleError } from '@/lib/session'
import { audit } from '@/lib/audit'
import { scoreOpposites, nextAction, type Criterion } from '@/lib/matching'

/**
 * NEXORA deterministic matching engine.
 * Rules operate on structured fields only. Every match is explainable:
 * score, matched criteria, missing information and a recommended next action.
 * Never presented as a confirmed business fact — status stays SUGGESTED.
 * Engine implementation lives in src/lib/matching.ts (shared with /api/dashboard).
 */

/** GET /api/matches — compute (and persist) explainable matches across visible OPEN opportunities. */
export async function GET(req: NextRequest) {
  try {
    const user = await requireUser(req)
    const partners = await orgPartnerIds()

    const opps = (await db.opportunity.findMany({
      where: { OR: [{ ownerId: user.id }, { visibility: 'SHARED' }] },
      include: { owner: { select: { id: true, name: true, hue: true } }, contact: { select: { id: true, name: true } } },
    })).filter(o => canSee(o, user.id, partners))

    const results: Array<{
      a: typeof opps[number]
      b: typeof opps[number]
      score: number
      reasons: Criterion[]
      missing: string[]
      action: string
    }> = []

    for (let i = 0; i < opps.length; i++) {
      for (let j = i + 1; j < opps.length; j++) {
        const a = opps[i]
        const b = opps[j]
        const { score, reasons, missing } = scoreOpposites(a, b)
        if (score >= 40) {
          results.push({ a, b, score, reasons, missing, action: nextAction(score, missing) })
        }
      }
    }
    results.sort((x, y) => y.score - x.score)

    // Persist suggestions (upsert, never overwrite user decisions)
    for (const r of results.slice(0, 12)) {
      const [aId, bId] = [r.a.id, r.b.id].sort()
      const existing = await db.match.findUnique({
        where: { opportunityAId_opportunityBId: { opportunityAId: aId, opportunityBId: bId } },
      })
      if (!existing || existing.status === 'SUGGESTED') {
        await db.match.upsert({
          where: { opportunityAId_opportunityBId: { opportunityAId: aId, opportunityBId: bId } },
          create: { opportunityAId: aId, opportunityBId: bId, score: r.score, reasons: JSON.stringify(r.reasons), missing: JSON.stringify(r.missing) },
          update: { score: r.score, reasons: JSON.stringify(r.reasons), missing: JSON.stringify(r.missing), computedAt: new Date() },
        })
      }
    }

    return NextResponse.json({ matches: results, engine: 'deterministic-rules-v1' })
  } catch (e) { return handleError(e) }
}

/** POST /api/matches — record user decision on a suggested pair. */
export async function POST(req: NextRequest) {
  try {
    const user = await requireUser(req)
    const { opportunityAId, opportunityBId, status } = await req.json()
    if (!['ACCEPTED', 'DISMISSED', 'SUGGESTED'].includes(status)) {
      return NextResponse.json({ error: 'Invalid status' }, { status: 400 })
    }
    const [aId, bId] = [opportunityAId, opportunityBId].sort()
    const match = await db.match.upsert({
      where: { opportunityAId_opportunityBId: { opportunityAId: aId, opportunityBId: bId } },
      create: { opportunityAId: aId, opportunityBId: bId, score: 0, reasons: '[]', missing: '[]', status },
      update: { status },
    })
    if (status === 'ACCEPTED') {
      await db.opportunity.updateMany({ where: { id: { in: [aId, bId] } }, data: { status: 'MATCHED' } })
    }
    await audit(user.id, `match.${status.toLowerCase()}`, 'Match', match.id, { a: aId, b: bId })
    return NextResponse.json({ match })
  } catch (e) { return handleError(e) }
}
