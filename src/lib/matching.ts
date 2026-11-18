/**
 * NEXORA deterministic matching engine (shared).
 * Rules operate on structured fields only. Every match is explainable:
 * score, matched criteria, missing information and a recommended next action.
 * Never presented as a confirmed business fact — status stays SUGGESTED.
 * Used by /api/matches (compute + persist) and /api/dashboard (hydrate).
 */

export const CATEGORIES: Record<string, string> = {
  BUYER: 'SELLER',
  SELLER: 'BUYER',
  INVESTOR: 'PARTNERSHIP',
  PARTNERSHIP: 'INVESTOR',
  INTERMEDIARY: 'INTERMEDIARY',
}

/**
 * Deal-side categories. Two opportunities whose categories are BOTH deal-side
 * and NOT complementary (BUYER↔BUYER, SELLER↔INVESTOR, …) are structurally
 * incompatible — no amount of aligned geography can turn two buyers into a
 * deal. Such pairs are capped below the suggestion threshold instead of
 * surfacing as "strong matches".
 */
const DEAL_SIDE = new Set(['BUYER', 'SELLER', 'INVESTOR', 'PARTNERSHIP'])

export interface Criterion {
  name: string
  weight: number
  matched: boolean
  detail: string
}

export function scoreOpposites(a: Record<string, unknown>, b: Record<string, unknown>): { score: number; reasons: Criterion[]; missing: string[] } {
  const reasons: Criterion[] = []
  const missing: string[] = []
  let earned = 0
  let possible = 0

  const check = (name: string, weight: number, ok: boolean | null, detailYes: string, detailNo: string, isMissing = false) => {
    possible += weight
    if (ok === true) {
      earned += weight
      reasons.push({ name, weight, matched: true, detail: detailYes })
    } else if (isMissing) {
      missing.push(detailNo)
      reasons.push({ name, weight, matched: false, detail: detailNo })
    } else {
      reasons.push({ name, weight, matched: false, detail: detailNo })
    }
  }

  // 1. Category compatibility (complement categories)
  const complementary = CATEGORIES[a.category as string] === b.category || CATEGORIES[b.category as string] === a.category
  check('Category compatibility', 25, complementary, `${a.category} complements ${b.category}`, `${a.category} and ${b.category} are not complementary`)

  // 2. Budget compatibility
  const ba = a.budgetCents as number | null
  const bb = b.budgetCents as number | null
  if (ba == null || bb == null) {
    check('Budget alignment', 15, false, '', 'Budget missing on one or both opportunities', true)
  } else {
    const ratio = Math.min(ba, bb) / Math.max(ba, bb)
    check('Budget alignment', 15, ratio >= 0.4, `Budgets ${ba / 100} / ${bb / 100} ${a.currency} are compatible`, `Budgets differ significantly`)
  }

  // 3. Currency
  check('Currency', 10, a.currency === b.currency, `Shared currency ${a.currency}`, `Currencies differ (${a.currency} vs ${b.currency})`)

  // 4. Location / geographic overlap
  const la = (a.location as string | null)?.trim()
  const lb = (b.location as string | null)?.trim()
  if (!la || !lb) {
    check('Location', 15, false, '', 'Location missing on one or both opportunities', true)
  } else {
    const overlap = la.toLowerCase().includes(lb.toLowerCase()) || lb.toLowerCase().includes(la.toLowerCase())
    check('Location', 15, overlap, `Geographic overlap: ${la}`, `Locations differ: ${la} vs ${lb}`)
  }

  // 5. Timeline compatibility
  const ta = (a.timeline as string | null)?.trim()
  const tb = (b.timeline as string | null)?.trim()
  if (!ta || !tb) {
    check('Timeline', 10, false, '', 'Timeline missing on one or both opportunities', true)
  } else {
    const overlap = ta.toLowerCase().includes(tb.toLowerCase()) || tb.toLowerCase().includes(ta.toLowerCase()) || ta === tb
    check('Timeline', 10, overlap, `Timelines align: ${ta} / ${tb}`, `Timelines differ: ${ta} vs ${tb}`)
  }

  // 6. Status — both must be actionable
  const active = (o: Record<string, unknown>) => ['OPEN', 'MATCHED', 'NEGOTIATION'].includes(o.status as string)
  check('Both active', 15, active(a) && active(b), 'Both opportunities are open', 'One of the opportunities is closed or archived')

  // 7. Requirements ↔ offer cross-fit (keyword overlap, deterministic)
  const reqA = ((a.requirements as string | null) ?? '').toLowerCase()
  const offB = ((b.offer as string | null) ?? '').toLowerCase()
  const reqB = ((b.requirements as string | null) ?? '').toLowerCase()
  const offA = ((a.offer as string | null) ?? '').toLowerCase()
  const words = (s: string) => s.split(/[\s,،.;:]+/).filter(w => w.length > 3)
  const crossFit =
    (reqA && offB && words(reqA).some(w => offB.includes(w))) ||
    (reqB && offA && words(reqB).some(w => offA.includes(w)))
  if (!reqA && !reqB) {
    check('Requirements ↔ offer fit', 10, false, '', 'Requirements/offers not structured yet', true)
  } else {
    check('Requirements ↔ offer fit', 10, !!crossFit, 'Structured offer satisfies stated requirements', 'No direct requirement/offer keyword overlap yet')
  }

  let score = Math.round((earned / possible) * 100)

  // Structural gate: two deal-side opportunities that are not complementary
  // (BUYER↔BUYER, INVESTOR↔SELLER, …) can never become a deal. Cap the score
  // below the 40-point suggestion threshold so they never surface as matches,
  // no matter how well the other criteria align.
  const bothDealSide = DEAL_SIDE.has(a.category as string) && DEAL_SIDE.has(b.category as string)
  if (bothDealSide && !complementary) score = Math.min(score, 35)

  return { score, reasons, missing }
}

export function nextAction(score: number, missing: string[]): string {
  if (score >= 70) return missing.length ? 'Propose an introduction call; confirm missing details first.' : 'Propose an introduction between both parties now.'
  if (score >= 45) return 'Collect the missing information before approaching either party.'
  return 'Keep on watchlist; insufficient compatibility for now.'
}
