import { NextRequest, NextResponse } from 'next/server'
import { db } from '@/lib/db'
import { requireUser, canSee, orgPartnerIds, handleError } from '@/lib/session'
import { MATCH_NOTIFY_ACTION } from '@/lib/match-service'
import type { Criterion } from '@/lib/matching'

/**
 * GET /api/matches/notifications — the caller's new-match notifications for
 * the bell (issue #36, D58). Read-only. A notification is listed while its
 * match is still an undecided suggestion; accepting or dismissing it (or the
 * pair no longer qualifying) clears it, like a handled capture. Only pairs
 * the caller owns a side of are listed (D49/D60).
 *
 * R1: visibility is re-checked NOW, not only when the notification was
 * written — if either opportunity is no longer visible to the caller (made
 * private by its owner, deleted) the item is dropped and no field of it
 * leaves the server.
 */
export async function GET(req: NextRequest) {
  try {
    const user = await requireUser(req)
    const partners = await orgPartnerIds()
    const sent = await db.auditLog.findMany({
      where: { userId: user.id, action: MATCH_NOTIFY_ACTION },
      orderBy: { createdAt: 'desc' },
      take: 50,
      select: { entityId: true, createdAt: true },
    })
    // One item per pair, newest notice wins (guards a concurrent double write).
    const notifiedAt = new Map<string, Date>()
    for (const r of sent) if (r.entityId && !notifiedAt.has(r.entityId)) notifiedAt.set(r.entityId, r.createdAt)
    const pairs = [...notifiedAt.keys()].map(k => k.split('|'))
    if (pairs.length === 0) return NextResponse.json({ notifications: [] })

    const ids = [...new Set(pairs.flat())]
    const [opps, matches] = await Promise.all([
      db.opportunity.findMany({ where: { id: { in: ids } }, select: { id: true, title: true, titleAr: true, ownerId: true, visibility: true } }),
      db.match.findMany({
        where: { status: 'SUGGESTED', OR: pairs.map(([a, b]) => ({ opportunityAId: a, opportunityBId: b })) },
      }),
    ])
    const byId = new Map(opps.filter(o => canSee(o, user.id, partners)).map(o => [o.id, o]))
    type Side = { id: string; title: string; titleAr: string | null; mine: boolean }
    const notifications: Array<{ id: string; a: Side; b: Side; score: number; reasons: string[]; notifiedAt: string }> = []
    for (const m of matches) {
      const a = byId.get(m.opportunityAId)
      const b = byId.get(m.opportunityBId)
      if (!a || !b) continue // R1: both sides must be visible to the caller
      // D49/D60: only an owner of one side can decide the match — a pair of
      // the other partner's two SHARED records is not the caller's to act on
      // (also drops such notices written before this rule, or after a transfer).
      if (a.ownerId !== user.id && b.ownerId !== user.id) continue
      let reasons: Criterion[] = []
      try { reasons = JSON.parse(m.reasons) as Criterion[] } catch { /* empty explanation */ }
      const top = reasons.filter(r => r.matched).sort((x, y) => y.weight - x.weight).slice(0, 2).map(r => r.key)
      const pick = (o: NonNullable<typeof a>) => ({ id: o.id, title: o.title, titleAr: o.titleAr, mine: o.ownerId === user.id })
      notifications.push({
        id: m.id,
        a: pick(a),
        b: pick(b),
        score: m.score,
        reasons: top,
        notifiedAt: (notifiedAt.get(`${m.opportunityAId}|${m.opportunityBId}`) ?? new Date(0)).toISOString(),
      })
    }
    notifications.sort((x, y) => y.notifiedAt.localeCompare(x.notifiedAt))
    return NextResponse.json({ notifications })
  } catch (e) { return handleError(e, req) }
}
