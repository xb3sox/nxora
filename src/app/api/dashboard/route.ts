import { NextRequest, NextResponse } from 'next/server'
import { db } from '@/lib/db'
import { requireUser, canSee, orgPartnerIds, handleError } from '@/lib/session'
import { nextAction, type Criterion, type LocalizedKey } from '@/lib/matching'
import { connectorHealthy } from '@/lib/connector-client'
import { scrubLinked, visibleRefs } from '@/lib/related'
import { buildDailyBrief, HARAJ_NEW_HOURS } from '@/lib/daily-brief'
import { isHarajSourced } from '@/lib/listings/fit'

/** GET /api/dashboard — Command Center aggregate, personalized by ownership. */
export async function GET(req: NextRequest) {
  try {
    const user = await requireUser(req)
    const partners = await orgPartnerIds()
    const now = new Date()

    const soon = new Date(now.getTime() + 3 * 24 * 3600 * 1000)
    const refs = await visibleRefs(user.id)
    const [oppRows, tasks, inboxRows, deals, connections, serviceOnline, pendingFollowUps, newInbox, mostOverdue] = await Promise.all([
      db.opportunity.findMany({
        where: { OR: [{ ownerId: user.id }, { visibility: 'SHARED' }] },
        include: { owner: { select: { id: true, name: true, nameAr: true, hue: true } }, contact: { select: { id: true, name: true, nameAr: true } } },
        orderBy: { updatedAt: 'desc' },
      }),
      db.task.findMany({
        where: { assigneeId: user.id, status: 'OPEN' },
        orderBy: { dueAt: 'asc' },
        take: 8,
      }),
      db.inboxItem.findMany({
        where: { ownerId: user.id },
        orderBy: { receivedAt: 'desc' },
        take: 5,
        include: { contact: { select: { id: true, name: true, nameAr: true } } },
      }),
      db.deal.findMany({
        where: { OR: [{ ownerId: user.id }, { participants: { some: { userId: user.id } } }] },
        include: {
          participants: { include: { user: { select: { id: true, name: true, nameAr: true, hue: true } } } },
          agreements: true,
          owner: { select: { id: true, name: true, nameAr: true, hue: true } },
        },
      }),
      // Channel health for the dashboard strip — DB truth + one cheap liveness
      // probe; the deep runtime check stays on the Channels view.
      db.integrationConnection.findMany({ where: { ownerId: user.id }, include: { sources: { select: { enabled: true } } } }),
      connectorHealthy(),
      // Totals come from count(), not the bounded preview lists above.
      db.task.count({ where: { assigneeId: user.id, status: 'OPEN', dueAt: { lt: soon } } }),
      db.inboxItem.count({ where: { ownerId: user.id, status: { in: ['NEW', 'PROCESSING'] } } }),
      // Daily brief: the viewer's single most overdue open follow-up. Its own
      // query — the preview list above sorts undated tasks first and is capped.
      db.task.findMany({
        where: { assigneeId: user.id, status: 'OPEN', dueAt: { lt: now } },
        orderBy: [{ dueAt: 'asc' }, { id: 'asc' }],
        take: 1,
      }),
    ])
    // Linked contacts are re-checked on read: a record can outlive their visibility.
    const opportunities = oppRows.map(o => scrubLinked(o, refs))
    const inbox = inboxRows.map(i => scrubLinked(i, refs))

    // #47: restrict to pairs whose BOTH sides the viewer can see BEFORE taking
    // the top 10 — otherwise pairs hidden from this viewer crowd out their own.
    // D60: and only pairs with an OWN side — a decision on a pair that belongs
    // entirely to the other partner is refused (POST /api/matches, D49), so
    // such a card would offer an action that cannot succeed.
    const visibleForMatching = opportunities.filter(o => canSee(o, user.id, partners))
    const visibleOppIds = visibleForMatching.map(o => o.id)
    const ownOppIds = visibleForMatching.filter(o => o.ownerId === user.id).map(o => o.id)
    const matches = await db.match.findMany({
      where: {
        status: 'SUGGESTED',
        opportunityAId: { in: visibleOppIds },
        opportunityBId: { in: visibleOppIds },
        OR: [{ opportunityAId: { in: ownOppIds } }, { opportunityBId: { in: ownOppIds } }],
      },
      orderBy: [{ score: 'desc' }, { computedAt: 'desc' }, { id: 'asc' }],
      take: 10,
    })

    // Hydrate raw match rows into the explainable shape the UI expects
    // (embedded a/b opportunities, parsed reasons/missing, next action).
    // Opportunities the viewer cannot see are dropped — matches never leak
    // private records across the permission boundary.
    const matchOppIds = [...new Set(matches.flatMap(m => [m.opportunityAId, m.opportunityBId]))]
    const matchOpps = matchOppIds.length
      ? (await db.opportunity.findMany({
          where: { id: { in: matchOppIds } },
          include: { owner: { select: { id: true, name: true, nameAr: true, hue: true } }, contact: { select: { id: true, name: true, nameAr: true } } },
        })).filter(o => canSee(o, user.id, partners)).map(o => scrubLinked(o, refs))
      : []
    const oppById = new Map(matchOpps.map(o => [o.id, o]))
    const suggestedMatches = matches
      .map(m => {
        const a = oppById.get(m.opportunityAId)
        const b = oppById.get(m.opportunityBId)
        if (!a || !b) return null
        let reasons: Criterion[] = []
        let missing: LocalizedKey[] = []
        try { reasons = JSON.parse(m.reasons as string) ?? [] } catch { /* malformed rows degrade gracefully */ }
        try { missing = JSON.parse(m.missing as string) ?? [] } catch { /* malformed rows degrade gracefully */ }
        return { a, b, score: m.score, reasons, missing, action: nextAction(m.score, missing) }
      })
      .filter((m): m is NonNullable<typeof m> => m !== null)

    const visibleOpps = opportunities.filter(o => canSee(o, user.id, partners))
    const priorityOpps = visibleOpps
      .filter(o => ['OPEN', 'NEGOTIATION', 'MATCHED'].includes(o.status))
      .sort((a, b) => {
        const rank = { URGENT: 0, HIGH: 1, MEDIUM: 2, LOW: 3 }
        return (rank[a.priority as keyof typeof rank] ?? 9) - (rank[b.priority as keyof typeof rank] ?? 9)
      })
      .slice(0, 5)

    const overdue = tasks.filter(t => t.dueAt && t.dueAt < now)
    const dueSoon = tasks.filter(t => t.dueAt && t.dueAt >= now && t.dueAt.getTime() - now.getTime() < 3 * 24 * 3600 * 1000)
    // "Upcoming" excludes anything already shown in overdue/dueSoon so the
    // follow-up list never renders the same task twice.
    const shown = new Set([...overdue, ...dueSoon].map(t => t.id))
    const upcoming = tasks.filter(t => !shown.has(t.id))

    const activeDeals = deals.filter(d => ['ACTIVE', 'WON'].includes(d.status))
    const dealIds = new Set(deals.map(d => d.id))
    const ledger = await db.ledgerEntry.findMany({ where: { dealId: { in: [...dealIds] } } })
    const myCommissions = deals
      .map(d => {
        const agreements = d.agreements ?? []
        const mine = agreements.filter(a => a.userId === user.id)
        const earned = ledger.filter(l => l.dealId === d.id && l.type === 'EARNED').reduce((s, l) => s + l.amountCents, 0)
        const collected = ledger.filter(l => l.dealId === d.id && l.type === 'PAYMENT').reduce((s, l) => s + l.amountCents, 0)
        const myEarned = mine.reduce((s, a) => s + Math.floor((a.basis === 'earned' ? earned : collected) * a.percent / 100), 0)
        return { dealId: d.id, title: d.title, titleAr: d.titleAr, currency: d.currency, myEarnedCents: myEarned, status: d.status }
      })
      .filter(x => x.myEarnedCents > 0)

    const counts = {
      openOpportunities: visibleOpps.filter(o => o.status === 'OPEN').length,
      pendingFollowUps,
      // "New captures" counts unprocessed items (NEW + PROCESSING), matching
      // the Inbox view's semantics exactly — one number, one meaning.
      newInbox,
      activeDeals: activeDeals.length,
      // Pairs this viewer can see AND decide on (own side) — same list as below.
      suggestedMatches: suggestedMatches.length,
    }

    // Daily brief (D54): rule-based, explainable, no AI. Inputs are already
    // limited to what this viewer can see (R1).
    // New Haraj matches (D69): the same visibility and own-side rule as the
    // list above, stored within the last day; both sides come from records
    // this viewer already passed canSee for.
    const visibleById = new Map(visibleForMatching.map(o => [o.id, o]))
    const harajOppIds = visibleForMatching.filter(isHarajSourced).map(o => o.id)
    const newHaraj = harajOppIds.length
      ? await db.match.findMany({
          where: {
            status: 'SUGGESTED',
            computedAt: { gte: new Date(now.getTime() - HARAJ_NEW_HOURS * 3600 * 1000) },
            opportunityAId: { in: visibleOppIds },
            opportunityBId: { in: visibleOppIds },
            AND: [
              { OR: [{ opportunityAId: { in: ownOppIds } }, { opportunityBId: { in: ownOppIds } }] },
              { OR: [{ opportunityAId: { in: harajOppIds } }, { opportunityBId: { in: harajOppIds } }] },
            ],
          },
          select: { opportunityAId: true, opportunityBId: true, computedAt: true },
        })
      : []
    const harajMatches = newHaraj.flatMap(m => {
      const [a, b] = [visibleById.get(m.opportunityAId), visibleById.get(m.opportunityBId)]
      return a && b ? [{ a, b, computedAt: m.computedAt }] : []
    })
    const brief = buildDailyBrief({ now, matches: suggestedMatches, harajMatches, deals, ledger, tasks: mostOverdue })

    return NextResponse.json({
      brief,
      counts,
      priorityOpportunities: priorityOpps,
      tasks: { overdue, dueSoon, upcoming: upcoming.slice(0, 5) },
      recentCaptures: inbox,
      activeDeals,
      commissionSummary: {
        items: myCommissions,
        // Currency-safe totals: never sum SAR + USD into one number. Grouped
        // per currency; the dominant currency gets the hero display.
        byCurrency: Object.entries(
          myCommissions.reduce<Record<string, number>>((acc, x) => {
            acc[x.currency] = (acc[x.currency] ?? 0) + x.myEarnedCents
            return acc
          }, {})
        ).map(([currency, totalCents]) => ({ currency, totalCents })),
      },
      suggestedMatches,
      channels: {
        serviceOnline,
        connections: connections.map(c => ({
          id: c.id,
          provider: c.provider,
          status: c.status,
          phone: c.phone,
          watching: c.sources.filter(s => s.enabled).length,
        })),
      },
    })
  } catch (e) { return handleError(e, req) }
}
