/**
 * Daily brief (D54) — a few rule-based, explainable items for the
 * Command Center. Pure: the dashboard route passes in only records the viewer
 * can already see (R1), so nothing here touches permissions or the database,
 * and no AI call is involved. Scoring is the matching engine's, unchanged (R7).
 *
 * Rules, in display order:
 *  1. match — the highest-scoring SUGGESTED (undecided) visible match.
 *     Why: its score and how many of the criteria matched.
 *  2. deal  — the ACTIVE deal with the oldest last activity (creation or the
 *     latest ledger entry), only once it has been quiet for STALE_DEAL_DAYS.
 *     Why: when it last moved.
 *  3. task  — the viewer's open follow-up with the earliest past due date.
 *     Why: when it was due.
 *  Between 1 and 2 (D69): haraj — SUGGESTED matches with a Haraj ad that
 *     were first stored within HARAJ_NEW_HOURS, best first by the order of
 *     `src/lib/listings/rank.ts`, at most HARAJ_BRIEF_MAX lines; the pair
 *     already shown as item 1 is not repeated. Why: the same plain line the
 *     opportunity detail shows (price against budget, same city).
 */
import { compareHarajFit, harajFit, type HarajFit } from '@/lib/listings/rank'
import { isHarajSourced } from '@/lib/listings/fit'

export const STALE_DEAL_DAYS = 3
export const HARAJ_NEW_HOURS = 24
export const HARAJ_BRIEF_MAX = 3
const DAY_MS = 24 * 3600 * 1000

interface Titled { id: string; title: string; titleAr?: string | null }

export type BriefItem =
  | { kind: 'match'; id: string; /** The other side of the pair (`id` is the first side). */ otherId: string; title: string; titleAr: string | null; otherTitle: string; otherTitleAr: string | null; score: number; matched: number; total: number }
  /** `id` is the record to open: the partner's side of the pair (the want), or the buyer's when both are ads. */
  | { kind: 'haraj'; id: string; /** The ad side of the pair (`id` is the record to open). */ otherId: string; title: string; titleAr: string | null; otherTitle: string; otherTitleAr: string | null; fit: HarajFit }
  | { kind: 'deal'; id: string; title: string; titleAr: string | null; lastActivityAt: string }
  | { kind: 'task'; id: string; title: string; titleAr: string | null; dueAt: string }

export interface BriefInput {
  now: Date
  /** Visible SUGGESTED matches, highest score first. */
  matches: Array<{ a: Titled; b: Titled; score: number; reasons: Array<{ matched?: boolean }> }>
  /**
   * Visible SUGGESTED matches with when each was stored and both records in
   * full (category, budgetCents, currency, location, source, createdAt) —
   * only pairs with a Haraj-sourced side are read.
   */
  harajMatches?: Array<{ a: Titled & Record<string, unknown>; b: Titled & Record<string, unknown>; computedAt: Date }>
  /** Deals the viewer owns or participates in. */
  deals: Array<Titled & { status: string; createdAt: Date }>
  /** Ledger rows of those deals (only dealId + createdAt are read). */
  ledger: Array<{ dealId: string; createdAt: Date }>
  /** The viewer's open follow-ups that have a due date. */
  tasks: Array<Titled & { dueAt: Date | null; status: string }>
}

export function buildDailyBrief({ now, matches, harajMatches = [], deals, ledger, tasks }: BriefInput): BriefItem[] {
  const items: BriefItem[] = []

  const top = matches[0]
  if (top) {
    items.push({
      kind: 'match',
      id: top.a.id,
      otherId: top.b.id,
      title: top.a.title,
      titleAr: top.a.titleAr ?? null,
      otherTitle: top.b.title,
      otherTitleAr: top.b.titleAr ?? null,
      score: top.score,
      matched: top.reasons.filter(r => r.matched).length,
      total: top.reasons.length,
    })
  }

  const pair = (x: { a: Titled; b: Titled }) => [x.a.id, x.b.id].sort().join('|')
  const shown = top ? pair(top) : null
  const since = now.getTime() - HARAJ_NEW_HOURS * 3600 * 1000
  harajMatches
    .filter(m => m.computedAt.getTime() >= since && pair(m) !== shown)
    .map(m => ({ m, fit: harajFit(m.a, m.b) }))
    .filter((x): x is typeof x & { fit: HarajFit } => x.fit !== null)
    .sort((x, y) => compareHarajFit(x.fit, y.fit) || pair(x.m).localeCompare(pair(y.m)))
    .slice(0, HARAJ_BRIEF_MAX)
    .forEach(({ m, fit }) => {
      // The ad is the headline; the record to open is the other side.
      const adIsA = isHarajSourced(m.a) && (!isHarajSourced(m.b) || m.a.category === 'SELLER')
      const [ad, other] = adIsA ? [m.a, m.b] : [m.b, m.a]
      items.push({ kind: 'haraj', id: other.id, otherId: ad.id, title: ad.title, titleAr: ad.titleAr ?? null, otherTitle: other.title, otherTitleAr: other.titleAr ?? null, fit })
    })

  const lastActivity = new Map<string, number>()
  for (const d of deals) lastActivity.set(d.id, d.createdAt.getTime())
  for (const l of ledger) {
    const prev = lastActivity.get(l.dealId)
    if (prev !== undefined && l.createdAt.getTime() > prev) lastActivity.set(l.dealId, l.createdAt.getTime())
  }
  const stalest = deals
    .filter(d => d.status === 'ACTIVE')
    .map(d => ({ d, at: lastActivity.get(d.id)! }))
    .filter(x => now.getTime() - x.at >= STALE_DEAL_DAYS * DAY_MS)
    .sort((x, y) => x.at - y.at || x.d.id.localeCompare(y.d.id))[0]
  if (stalest) {
    items.push({
      kind: 'deal',
      id: stalest.d.id,
      title: stalest.d.title,
      titleAr: stalest.d.titleAr ?? null,
      lastActivityAt: new Date(stalest.at).toISOString(),
    })
  }

  const overdue = tasks
    .filter((t): t is typeof t & { dueAt: Date } => t.status === 'OPEN' && t.dueAt !== null && t.dueAt < now)
    .sort((x, y) => x.dueAt.getTime() - y.dueAt.getTime() || x.id.localeCompare(y.id))[0]
  if (overdue) {
    items.push({
      kind: 'task',
      id: overdue.id,
      title: overdue.title,
      titleAr: overdue.titleAr ?? null,
      dueAt: overdue.dueAt.toISOString(),
    })
  }

  return items
}
