import { db } from '@/lib/db'
import { canSee, orgPartnerIds } from '@/lib/session'
import { suggestPair } from '@/lib/match-rule'
import { publishRefresh } from '@/lib/events-bus'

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

const pairKey = (x: string, y: string) => [x, y].sort().join('|')

export async function recomputeMatches(userId: string, newPairs?: Set<string>): Promise<number> {
  const partners = await orgPartnerIds()
  // A fixed number of queries whatever the pipeline size (D51): two reads,
  // then ONE write transaction (drop what is stale or changed, insert what is
  // current). Every qualifying pair is persisted — there is no top-N cap to
  // silently drop a new record's matches.
  const opps = (await db.opportunity.findMany({
    where: { OR: [{ ownerId: userId }, { visibility: 'SHARED' }] },
  })).filter(o => canSee(o, userId, partners))

  const results = new Map<string, { opportunityAId: string; opportunityBId: string; score: number; reasons: string; missing: string; outreach?: string | null; outreachAt?: Date | null }>()
  for (let i = 0; i < opps.length; i++) {
    for (let j = i + 1; j < opps.length; j++) {
      // The engine's score; a suggestion also needs the request↔offer criterion
      // (D72), and a Haraj-sourced side the content fit (D68).
      const { score, reasons, missing, suggest } = suggestPair(opps[i], opps[j])
      if (suggest) {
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
  // A pair is NEW when no row exists for it at all (no suggestion, no
  // decision) — a changed score re-inserts a row but is not a new match.
  if (newPairs) {
    const known = new Set(existing.map(m => pairKey(m.opportunityAId, m.opportunityBId)))
    for (const key of results.keys()) if (!known.has(key)) newPairs.add(key)
  }
  for (const m of existing) {
    const key = pairKey(m.opportunityAId, m.opportunityBId)
    const fresh = results.get(key)
    if (m.status !== 'SUGGESTED') {
      // Never overwrite a user decision (ACCEPTED / DISMISSED).
      results.delete(key)
    } else if (fresh && fresh.score === m.score && fresh.reasons === m.reasons && fresh.missing === m.missing) {
      keep.push(m.id) // already current
      results.delete(key)
    } else if (fresh) {
      // Changed score or explanation: the row is re-inserted below. What a
      // partner recorded about the outreach (D72) goes with it — the engine
      // never sets or clears it.
      fresh.outreach = m.outreach
      fresh.outreachAt = m.outreachAt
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
export async function recomputeMatchesForPartners(opts: { notify?: boolean } = {}): Promise<void> {
  const partners = await orgPartnerIds()
  const newPairs = new Set<string>()
  for (const partnerId of partners) await recomputeMatches(partnerId, newPairs)
  // The seed passes notify: false — a fresh database must not open with one
  // bell item per seeded pair (D58). Every product write path notifies.
  if (opts.notify !== false) await notifyNewMatches(newPairs, partners)
}

/** AuditLog action that records "this partner was told about this match" (D58). */
export const MATCH_NOTIFY_ACTION = 'match.notify'

/**
 * Match notifications (issue #36, D58). Every pair that just became a match
 * is announced to each partner who owns at least one side (only an owner may
 * decide a match, D49/D60) and can see BOTH of its opportunities (R1) — once
 * per partner and pair, ever: the AuditLog row (append-only, R3) is both
 * the notification and the de-duplication key (entityId = sorted pair key).
 * Nothing is scored here (R7): the pairs come straight from the recompute.
 */
export async function notifyNewMatches(newPairs: Set<string>, partners: string[]): Promise<number> {
  if (newPairs.size === 0) return 0
  const keys = [...newPairs]
  const ids = [...new Set(keys.flatMap(k => k.split('|')))]
  const [opps, already] = await Promise.all([
    db.opportunity.findMany({ where: { id: { in: ids } }, select: { id: true, ownerId: true, visibility: true } }),
    db.auditLog.findMany({ where: { action: MATCH_NOTIFY_ACTION, entityId: { in: keys } }, select: { userId: true, entityId: true } }),
  ])
  const byId = new Map(opps.map(o => [o.id, o]))
  const sent = new Set(already.map(r => `${r.userId}#${r.entityId}`))
  const rows: Array<{ userId: string; action: string; entity: string; entityId: string; meta: string }> = []
  for (const userId of partners) {
    for (const key of keys) {
      const [a, b] = key.split('|').map(id => byId.get(id))
      if (!a || !b || !canSee(a, userId, partners) || !canSee(b, userId, partners)) continue
      if (a.ownerId !== userId && b.ownerId !== userId) continue // nothing they can act on
      if (sent.has(`${userId}#${key}`)) continue
      rows.push({ userId, action: MATCH_NOTIFY_ACTION, entity: 'Match', entityId: key, meta: '{}' })
    }
  }
  if (rows.length === 0) return 0
  await db.auditLog.createMany({ data: rows })
  for (const userId of new Set(rows.map(r => r.userId))) publishRefresh(userId, ['notifications'])
  return rows.length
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
