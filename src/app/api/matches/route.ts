import { NextRequest, NextResponse } from 'next/server'
import { db } from '@/lib/db'
import { requireUser, canSee, orgPartnerIds, handleError, HttpError } from '@/lib/session'
import { audit } from '@/lib/audit'
import { publishRefresh } from '@/lib/events-bus'
import { releaseUnmatched } from '@/lib/match-service'
import { z } from 'zod'
import { parseBody } from '@/lib/body'
import { nextAction, type Criterion, type LocalizedKey } from '@/lib/matching'
import { scorePair } from '@/lib/listings/fit'
import { suggestPair } from '@/lib/match-rule'
import { OUTREACH_STATES } from '@/lib/match-outreach'
import { harajFit, orderHarajBestFirst, type HarajFit } from '@/lib/listings/rank'
import { scrubLinked, visibleRefs } from '@/lib/related'

/**
 * NEXORA deterministic matching engine.
 * Rules operate on structured fields only. Every match is explainable:
 * score, matched criteria, missing information and a recommended next action.
 * Never presented as a confirmed business fact — status stays SUGGESTED.
 * Engine implementation lives in src/lib/matching.ts (shared with /api/dashboard);
 * persistence + refresh logic in src/lib/match-service.ts.
 */

const Decision = z.object({
  opportunityAId: z.string({ error: 'Matched opportunities not found' }).min(1, { error: 'Matched opportunities not found' }),
  opportunityBId: z.string({ error: 'Matched opportunities not found' }).min(1, { error: 'Matched opportunities not found' }),
  status: z.enum(['ACCEPTED', 'DISMISSED', 'SUGGESTED'], { error: 'Invalid status' }),
})

const Outreach = z.object({
  opportunityAId: z.string({ error: 'Match not found' }).min(1, { error: 'Match not found' }),
  opportunityBId: z.string({ error: 'Match not found' }).min(1, { error: 'Match not found' }),
  outreach: z.enum(OUTREACH_STATES, { error: 'Invalid outreach status' }),
})

/** GET /api/matches — explainable matches across the caller's visible opportunities.
 *  Strictly read-only (D51): scores are computed in memory on every call and
 *  nothing is written; persisted rows are refreshed only when an opportunity
 *  is created or edited (src/lib/match-service.ts).
 *  `?opportunityId=` scopes the response to that opportunity: its ACCEPTED
 *  decisions plus its current suggestions (dismissed pairs are left out) —
 *  the detail-sheet source of truth. Each row carries `outreach` /
 *  `outreachAt` (D72) from the stored match, null when nothing was recorded.
 *  A pair with a Haraj-sourced side also carries `haraj` (D69): price against
 *  budget, same city, the ad's date — computed here from the two visible
 *  records, never stored. Those rows are put best first among themselves;
 *  every other row stays where its score put it. */
export async function GET(req: NextRequest) {
  try {
    const user = await requireUser(req)
    const partners = await orgPartnerIds()
    const refs = await visibleRefs(user.id)
    const scopedId = req.nextUrl.searchParams.get('opportunityId')

    const opps = (await db.opportunity.findMany({
      where: { OR: [{ ownerId: user.id }, { visibility: 'SHARED' }] },
      include: { owner: { select: { id: true, name: true, nameAr: true, hue: true } }, contact: { select: { id: true, name: true, nameAr: true, phone: true } } },
    })).filter(o => canSee(o, user.id, partners)).map(o => scrubLinked(o, refs))

    if (scopedId) {
      const self = opps.find(o => o.id === scopedId)
      // Not visible (or gone): nothing to show — same answer either way.
      if (!self) return NextResponse.json({ matches: [] })
      // Every stored row of this opportunity: the decisions, and what a
      // partner recorded about the outreach (D72) on any of them.
      const storedRows = await db.match.findMany({
        where: { OR: [{ opportunityAId: scopedId }, { opportunityBId: scopedId }] },
      })
      const storedBy = new Map(storedRows.map(m => [m.opportunityAId === scopedId ? m.opportunityBId : m.opportunityAId, m]))
      const matches: Array<{ a: typeof self; b: typeof self; score: number; status: string; reasons: unknown; missing: unknown; haraj: HarajFit | null; outreach: string | null; outreachAt: Date | null }> = []
      for (const other of opps) {
        if (other.id === scopedId) continue
        const row = storedBy.get(other.id)
        if (row?.status === 'DISMISSED') continue
        const decision = row?.status === 'ACCEPTED' ? row : undefined
        const [a, b] = self.id < other.id ? [self, other] : [other, self]
        const { score, reasons, missing, suggest } = suggestPair(a, b)
        const extra = { haraj: harajFit(a, b), outreach: row?.outreach ?? null, outreachAt: row?.outreachAt ?? null }
        if (decision) {
          // An accepted pair keeps the explanation it was accepted with.
          const stored = JSON.parse(decision.reasons || '[]') as unknown[]
          matches.push(stored.length
            ? { a, b, score: decision.score, status: 'ACCEPTED', reasons: stored, missing: JSON.parse(decision.missing || '[]'), ...extra }
            : { a, b, score, status: 'ACCEPTED', reasons, missing, ...extra })
          continue
        }
        if (suggest) matches.push({ a, b, score, status: 'SUGGESTED', reasons, missing, ...extra })
      }
      // ACCEPTED before SUGGESTED, best first.
      matches.sort((x, y) => x.status.localeCompare(y.status) || y.score - x.score)
      return NextResponse.json({ matches: orderHarajBestFirst(matches, m => m.haraj, m => m.status) })
    }

    const results: Array<{
      a: typeof opps[number]
      b: typeof opps[number]
      score: number
      reasons: Criterion[]
      missing: LocalizedKey[]
      action: LocalizedKey
      haraj: HarajFit | null
    }> = []

    for (let i = 0; i < opps.length; i++) {
      for (let j = i + 1; j < opps.length; j++) {
        const a = opps[i]
        const b = opps[j]
        const { score, reasons, missing, suggest } = suggestPair(a, b)
        if (suggest) {
          results.push({ a, b, score, reasons, missing, action: nextAction(score, missing), haraj: harajFit(a, b) })
        }
      }
    }
    results.sort((x, y) => y.score - x.score)

    return NextResponse.json({ matches: orderHarajBestFirst(results.slice(0, 24), m => m.haraj), engine: 'deterministic-rules-v2' })
  } catch (e) { return handleError(e, req) }
}

/** POST /api/matches — record user decision on a suggested pair (both opportunities must be visible). */
export async function POST(req: NextRequest) {
  try {
    const user = await requireUser(req)
    const partners = await orgPartnerIds()
    const { opportunityAId, opportunityBId, status } = await parseBody(req, Decision)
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
    const previous = await db.match.findUnique({
      where: { opportunityAId_opportunityBId: { opportunityAId: aId, opportunityBId: bId } },
      select: { status: true },
    })
    // Suggestions are computed on read, so a first decision may have no row
    // yet: it is created with the pair's real score and explanation (R7).
    const scored = scorePair(pair[0], pair[1])
    const match = await db.match.upsert({
      where: { opportunityAId_opportunityBId: { opportunityAId: aId, opportunityBId: bId } },
      create: { opportunityAId: aId, opportunityBId: bId, score: scored.score, reasons: JSON.stringify(scored.reasons), missing: JSON.stringify(scored.missing), status },
      update: { status },
    })
    if (status === 'ACCEPTED') {
      // Only promote untouched opportunities: a WON/LOST/NEGOTIATION status is never overwritten.
      await db.opportunity.updateMany({ where: { id: { in: [aId, bId] }, status: 'OPEN' }, data: { status: 'MATCHED' } })
    } else if (previous?.status === 'ACCEPTED') {
      // The decision left ACCEPTED: a side with no other accepted match goes
      // back to OPEN (same rule as deleting an accepted counterpart).
      for (const id of await releaseUnmatched([aId, bId])) {
        await audit(user.id, 'opportunity.update', 'Opportunity', id, { status: 'OPEN', reason: 'accepted match withdrawn' })
      }
    }
    await audit(user.id, `match.${status.toLowerCase()}`, 'Match', match.id, { a: aId, b: bId })
    publishRefresh('*', ['opportunities'])
    return NextResponse.json({ match })
  } catch (e) { return handleError(e, req) }
}

/**
 * PATCH /api/matches — record the outreach status of a match (D72): the
 * message was SENT to the linked contact, they are INTERESTED or
 * NOT_INTERESTED. Same boundary as a decision (R1): both opportunities must be
 * visible to the caller and one of them must be the caller's own — anything
 * else is 404. A dismissed pair is not a match any more (404). A suggestion
 * that is computed but not stored yet gets its row here, with the pair's real
 * score, exactly as a first decision does. The decision status is not touched.
 */
export async function PATCH(req: NextRequest) {
  try {
    const user = await requireUser(req)
    const partners = await orgPartnerIds()
    const { opportunityAId, opportunityBId, outreach } = await parseBody(req, Outreach)
    const pair = await db.opportunity.findMany({ where: { id: { in: [opportunityAId, opportunityBId] } } })
    const visible = pair.filter(o => canSee(o, user.id, partners))
    if (pair.length !== 2 || visible.length !== 2) throw new HttpError(404, 'Match not found')
    if (!pair.some(o => o.ownerId === user.id)) throw new HttpError(404, 'Match not found')

    const [aId, bId] = [opportunityAId, opportunityBId].sort()
    const where = { opportunityAId_opportunityBId: { opportunityAId: aId, opportunityBId: bId } }
    const stored = await db.match.findUnique({ where, select: { status: true } })
    if (stored?.status === 'DISMISSED') throw new HttpError(404, 'Match not found')
    const scored = suggestPair(pair[0], pair[1])
    // No row and not a current suggestion: there is no match to record anything on.
    if (!stored && !scored.suggest) throw new HttpError(404, 'Match not found')
    const outreachAt = new Date()
    // SENT is recorded by a tap on a card that may be stale (a second tab): it
    // never replaces an answer or an earlier SENT and its date. The condition
    // is part of the write itself, so two requests cannot both pass it.
    // INTERESTED / NOT_INTERESTED are explicit answers and may change.
    let match = await db.match.upsert({
      where,
      create: { opportunityAId: aId, opportunityBId: bId, score: scored.score, reasons: JSON.stringify(scored.reasons), missing: JSON.stringify(scored.missing), status: 'SUGGESTED', outreach, outreachAt },
      update: outreach === 'SENT' ? {} : { outreach, outreachAt },
    })
    if (outreach === 'SENT' && match.outreach !== 'SENT') {
      await db.match.updateMany({ where: { id: match.id, outreach: null }, data: { outreach, outreachAt } })
      match = await db.match.findUniqueOrThrow({ where })
    }
    if (match.outreach !== outreach) return NextResponse.json({ match })
    await audit(user.id, 'match.outreach', 'Match', match.id, { a: aId, b: bId, outreach })
    publishRefresh('*', ['opportunities'])
    return NextResponse.json({ match })
  } catch (e) { return handleError(e, req) }
}
