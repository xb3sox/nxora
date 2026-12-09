import { NextRequest, NextResponse } from 'next/server'
import { db } from '@/lib/db'
import { requireUser, canSee, orgPartnerIds, handleError, HttpError } from '@/lib/session'
import { audit } from '@/lib/audit'
import { publishRefresh } from '@/lib/events-bus'
import { recomputeMatches } from '@/lib/match-service'
import { scoreOpposites, nextAction, type Criterion, type LocalizedKey } from '@/lib/matching'
import { scrubLinked, visibleRefs } from '@/lib/related'

/**
 * NEXORA deterministic matching engine.
 * Rules operate on structured fields only. Every match is explainable:
 * score, matched criteria, missing information and a recommended next action.
 * Never presented as a confirmed business fact — status stays SUGGESTED.
 * Engine implementation lives in src/lib/matching.ts (shared with /api/dashboard);
 * persistence + refresh logic in src/lib/match-service.ts.
 */

/** GET /api/matches — compute (and persist) explainable matches across visible OPEN opportunities.
 *  `?opportunityId=` scopes the response to that opportunity's PERSISTED
 *  matches (SUGGESTED + ACCEPTED decisions) — the detail-sheet source of truth. */
export async function GET(req: NextRequest) {
  try {
    const user = await requireUser(req)
    const partners = await orgPartnerIds()
    const refs = await visibleRefs(user.id)
    const scopedId = req.nextUrl.searchParams.get('opportunityId')

    await recomputeMatches(user.id)

    if (scopedId) {
      const rows = await db.match.findMany({
        where: { OR: [{ opportunityAId: scopedId }, { opportunityBId: scopedId }], status: { in: ['SUGGESTED', 'ACCEPTED'] } },
        orderBy: [{ status: 'asc' }, { score: 'desc' }], // ACCEPTED (A) before SUGGESTED (S), best first
      })
      // Hydrate both sides; drop any pair the user cannot see (privacy boundary).
      const ids = [...new Set(rows.flatMap(r => [r.opportunityAId, r.opportunityBId]))]
      const opps = (await db.opportunity.findMany({
        where: { id: { in: ids } },
        include: { owner: { select: { id: true, name: true, nameAr: true, hue: true } }, contact: { select: { id: true, name: true, nameAr: true } } },
      })).filter(o => canSee(o, user.id, partners)).map(o => scrubLinked(o, refs))
      const byId = new Map(opps.map(o => [o.id, o]))
      const matches = rows
        .filter(r => byId.has(r.opportunityAId) && byId.has(r.opportunityBId))
        .map(r => ({
          a: byId.get(r.opportunityAId),
          b: byId.get(r.opportunityBId),
          score: r.score,
          status: r.status,
          reasons: JSON.parse(r.reasons || '[]'),
          missing: JSON.parse(r.missing || '[]'),
        }))
      return NextResponse.json({ matches })
    }

    const opps = (await db.opportunity.findMany({
      where: { OR: [{ ownerId: user.id }, { visibility: 'SHARED' }] },
      include: { owner: { select: { id: true, name: true, nameAr: true, hue: true } }, contact: { select: { id: true, name: true, nameAr: true } } },
    })).filter(o => canSee(o, user.id, partners)).map(o => scrubLinked(o, refs))

    const results: Array<{
      a: typeof opps[number]
      b: typeof opps[number]
      score: number
      reasons: Criterion[]
      missing: LocalizedKey[]
      action: LocalizedKey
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

    return NextResponse.json({ matches: results.slice(0, 24), engine: 'deterministic-rules-v2' })
  } catch (e) { return handleError(e, req) }
}

/** POST /api/matches — record user decision on a suggested pair (both opportunities must be visible). */
export async function POST(req: NextRequest) {
  try {
    const user = await requireUser(req)
    const partners = await orgPartnerIds()
    const { opportunityAId, opportunityBId, status } = await req.json()
    if (!['ACCEPTED', 'DISMISSED', 'SUGGESTED'].includes(status)) {
      return NextResponse.json({ error: 'Invalid status' }, { status: 400 })
    }
    // Ownership boundary: a decision may only be recorded for pairs the user
    // can actually see. Prevents blind state corruption on arbitrary ids.
    const pair = await db.opportunity.findMany({
      where: { id: { in: [opportunityAId, opportunityBId] } },
    })
    const visible = pair.filter(o => canSee(o, user.id, partners))
    if (pair.length !== 2 || visible.length !== 2) throw new HttpError(404, 'Matched opportunities not found')
    // Pair ownership: you decide on matches that involve your own opportunity,
    // not on a pair that belongs entirely to the other partner.
    if (!pair.some(o => o.ownerId === user.id)) throw new HttpError(404, 'Matched opportunities not found')

    const [aId, bId] = [opportunityAId, opportunityBId].sort()
    const match = await db.match.upsert({
      where: { opportunityAId_opportunityBId: { opportunityAId: aId, opportunityBId: bId } },
      create: { opportunityAId: aId, opportunityBId: bId, score: 0, reasons: '[]', missing: '[]', status },
      update: { status },
    })
    if (status === 'ACCEPTED') {
      // Only promote untouched opportunities: a WON/LOST/NEGOTIATION status is never overwritten.
      await db.opportunity.updateMany({ where: { id: { in: [aId, bId] }, status: 'OPEN' }, data: { status: 'MATCHED' } })
    }
    await audit(user.id, `match.${status.toLowerCase()}`, 'Match', match.id, { a: aId, b: bId })
    publishRefresh('*', ['opportunities'])
    return NextResponse.json({ match })
  } catch (e) { return handleError(e, req) }
}
