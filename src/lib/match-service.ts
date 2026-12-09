import { db } from '@/lib/db'
import { canSee, orgPartnerIds } from '@/lib/session'
import { scoreOpposites } from '@/lib/matching'

/**
 * Server-side match recompute service.
 *
 * Recomputes explainable matches across all opportunities visible to the
 * given user and stores them as SUGGESTED rows. User decisions (ACCEPTED /
 * DISMISSED) are never overwritten.
 *
 * Called whenever the match inputs change (opportunity create / update /
 * share) so suggestions are always live — never stale seed data. Reading
 * matches never calls this (GET /api/matches is read-only, D51).
 */

const SUGGESTION_THRESHOLD = 40

const pairKey = (x: string, y: string) => [x, y].sort().join('|')

export async function recomputeMatches(userId: string): Promise<number> {
  const partners = await orgPartnerIds()
  // A fixed number of queries whatever the pipeline size (D51): two reads,
  // then ONE write transaction (drop what is stale or changed, insert what is
  // current). Every qualifying pair is persisted — there is no top-N cap to
  // silently drop a new record's matches.
  const opps = (await db.opportunity.findMany({
    where: { OR: [{ ownerId: userId }, { visibility: 'SHARED' }] },
  })).filter(o => canSee(o, userId, partners))

  const results = new Map<string, { opportunityAId: string; opportunityBId: string; score: number; reasons: string; missing: string }>()
  for (let i = 0; i < opps.length; i++) {
    for (let j = i + 1; j < opps.length; j++) {
      const { score, reasons, missing } = scoreOpposites(opps[i], opps[j])
      if (score >= SUGGESTION_THRESHOLD) {
        const [opportunityAId, opportunityBId] = [opps[i].id, opps[j].id].sort()
        results.set(pairKey(opportunityAId, opportunityBId), {
          opportunityAId,
          opportunityBId,
          score,
          reasons: JSON.stringify(reasons),
          missing: JSON.stringify(missing),
        })
      }
    }
  }
  const qualifying = results.size

  // Only pairs of opportunities visible to THIS user are touched — the other
  // partner's private suggestions stay as they are.
  const ids = opps.map(o => o.id)
  const amongVisible = { opportunityAId: { in: ids }, opportunityBId: { in: ids } }
  const existing = await db.match.findMany({ where: amongVisible })
  const keep: string[] = []
  for (const m of existing) {
    const key = pairKey(m.opportunityAId, m.opportunityBId)
    const fresh = results.get(key)
    if (m.status !== 'SUGGESTED') {
      // Never overwrite a user decision (ACCEPTED / DISMISSED).
      results.delete(key)
    } else if (fresh && fresh.score === m.score && fresh.reasons === m.reasons && fresh.missing === m.missing) {
      keep.push(m.id) // already current
      results.delete(key)
    }
    // Anything else is stale (the pair no longer qualifies) or changed
    // (re-inserted below) and goes with the delete.
  }
  // The delete names what to KEEP rather than what to drop, so a suggestion
  // another request stored since the read above is replaced, not collided with.
  await db.$transaction([
    db.match.deleteMany({ where: { ...amongVisible, status: 'SUGGESTED', id: { notIn: keep } } }),
    db.match.createMany({ data: [...results.values()] }),
  ])
  return qualifying
}

/**
 * Refresh the stored suggestions of every partner. A change to one partner's
 * opportunity also changes what the OTHER partner can pair it with (their own
 * private records included), and nobody recomputes on read any more — so the
 * write path refreshes each partner's view: one bounded transaction each.
 */
export async function recomputeMatchesForPartners(): Promise<void> {
  for (const partnerId of await orgPartnerIds()) await recomputeMatches(partnerId)
}

/**
 * An opportunity is MATCHED only while it has an accepted match. Once the last
 * one is gone (decision withdrawn, counterpart deleted) it returns to OPEN.
 * Later pipeline stages (NEGOTIATION / WON / LOST / ARCHIVED) are never
 * touched. Returns the ids that were reverted.
 */
export async function releaseUnmatched(opportunityIds: string[]): Promise<string[]> {
  const reverted: string[] = []
  for (const id of opportunityIds) {
    const remaining = await db.match.count({
      where: { status: 'ACCEPTED', OR: [{ opportunityAId: id }, { opportunityBId: id }] },
    })
    if (remaining > 0) continue
    const { count } = await db.opportunity.updateMany({ where: { id, status: 'MATCHED' }, data: { status: 'OPEN' } })
    if (count) reverted.push(id)
  }
  return reverted
}
