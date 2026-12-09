/**
 * Daily brief (D54) — at most three rule-based, explainable items for the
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
 */

export const STALE_DEAL_DAYS = 3
const DAY_MS = 24 * 3600 * 1000

interface Titled { id: string; title: string; titleAr?: string | null }

export type BriefItem =
  | { kind: 'match'; id: string; title: string; titleAr: string | null; otherTitle: string; otherTitleAr: string | null; score: number; matched: number; total: number }
  | { kind: 'deal'; id: string; title: string; titleAr: string | null; lastActivityAt: string }
  | { kind: 'task'; id: string; title: string; titleAr: string | null; dueAt: string }

export interface BriefInput {
  now: Date
  /** Visible SUGGESTED matches, highest score first. */
  matches: Array<{ a: Titled; b: Titled; score: number; reasons: Array<{ matched?: boolean }> }>
  /** Deals the viewer owns or participates in. */
  deals: Array<Titled & { status: string; createdAt: Date }>
  /** Ledger rows of those deals (only dealId + createdAt are read). */
  ledger: Array<{ dealId: string; createdAt: Date }>
  /** The viewer's open follow-ups that have a due date. */
  tasks: Array<Titled & { dueAt: Date | null; status: string }>
}

export function buildDailyBrief({ now, matches, deals, ledger, tasks }: BriefInput): BriefItem[] {
  const items: BriefItem[] = []

  const top = matches[0]
  if (top) {
    items.push({
      kind: 'match',
      id: top.a.id,
      title: top.a.title,
      titleAr: top.a.titleAr ?? null,
      otherTitle: top.b.title,
      otherTitleAr: top.b.titleAr ?? null,
      score: top.score,
      matched: top.reasons.filter(r => r.matched).length,
      total: top.reasons.length,
    })
  }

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
