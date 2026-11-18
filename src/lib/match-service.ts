import { db } from '@/lib/db'
import { canSee, orgPartnerIds } from '@/lib/session'
import { scoreOpposites, nextAction } from '@/lib/matching'

/**
 * Server-side match recompute service.
 *
 * Recomputes explainable matches across all opportunities visible to the
 * given user and upserts them as SUGGESTED rows. User decisions (ACCEPTED /
 * DISMISSED) are never overwritten.
 *
 * Called whenever the match inputs change (opportunity create / update) so
 * suggestions are always live — never stale seed data.
 */

const SUGGESTION_THRESHOLD = 40
// Generous ceiling: every qualifying pair for a freshly created/edited
// opportunity must persist — a global top-N cap would silently drop the new
// record's matches whenever older, stronger pairs fill the quota. At this
// deployment's scale (tens of opportunities, n² pairs) 40 is far above the
// qualifying set, and stale rows are pruned below.
const MAX_PERSISTED = 40

export async function recomputeMatches(userId: string): Promise<number> {
  const partners = await orgPartnerIds()
  const opps = (await db.opportunity.findMany({
    where: { OR: [{ ownerId: userId }, { visibility: 'SHARED' }] },
    include: { owner: { select: { id: true, name: true, hue: true } }, contact: { select: { id: true, name: true } } },
  })).filter(o => canSee(o, userId, partners))

  const results: Array<{ aId: string; bId: string; score: number; reasons: string; missing: string }> = []
  for (let i = 0; i < opps.length; i++) {
    for (let j = i + 1; j < opps.length; j++) {
      const { score, reasons, missing } = scoreOpposites(opps[i], opps[j])
      if (score >= SUGGESTION_THRESHOLD) {
        results.push({
          aId: opps[i].id,
          bId: opps[j].id,
          score,
          reasons: JSON.stringify(reasons),
          missing: JSON.stringify(missing),
        })
      }
    }
  }
  results.sort((x, y) => y.score - x.score)

  // Prune stale suggestions: SUGGESTED rows whose pair no longer qualifies
  // (inputs changed, an opportunity closed, or fabricated seed data the real
  // engine would never produce). Scoped to pairs of opportunities visible to
  // THIS user — the other partner's private suggestions are untouched, and
  // user decisions are always preserved.
  const keep = new Set(results.map(r => [r.aId, r.bId].sort().join('|')))
  const visibleIds = new Set(opps.map(o => o.id))
  const stale = await db.match.findMany({ where: { status: 'SUGGESTED' } })
  const staleIds = stale
    .filter(m => visibleIds.has(m.opportunityAId) && visibleIds.has(m.opportunityBId))
    .filter(m => !keep.has([m.opportunityAId, m.opportunityBId].sort().join('|')))
    .map(m => m.id)
  if (staleIds.length) await db.match.deleteMany({ where: { id: { in: staleIds } } })

  for (const r of results.slice(0, MAX_PERSISTED)) {
    const [aId, bId] = [r.aId, r.bId].sort()
    const existing = await db.match.findUnique({
      where: { opportunityAId_opportunityBId: { opportunityAId: aId, opportunityBId: bId } },
    })
    // Never overwrite a user decision — only refresh still-suggested pairs.
    if (!existing || existing.status === 'SUGGESTED') {
      await db.match.upsert({
        where: { opportunityAId_opportunityBId: { opportunityAId: aId, opportunityBId: bId } },
        create: { opportunityAId: aId, opportunityBId: bId, score: r.score, reasons: r.reasons, missing: r.missing },
        update: { score: r.score, reasons: r.reasons, missing: r.missing, computedAt: new Date() },
      })
    }
  }
  return results.length
}
