/**
 * NEXORA deterministic matching engine (shared).
 * Rules operate on structured fields only. Every match is explainable:
 * score, matched criteria, missing information and a recommended next action.
 * Never presented as a confirmed business fact — status stays SUGGESTED.
 * Used by /api/matches (compute + persist) and /api/dashboard (hydrate).
 *
 * i18n: criteria, detail sentences, missing items and next actions are
 * emitted as STABLE KEYS + interpolation params — never pre-rendered English.
 * Views localize them at display time through src/lib/matching-i18n.ts.
 * Match rows persisted before this shape carry pre-rendered English strings;
 * the renderer falls back to those (SUGGESTED rows refresh to the structured
 * shape on the next recompute; ACCEPTED rows are never recomputed, so their
 * stored shape persists and the fallback handles them — no schema change
 * needed, the columns are JSON).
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

/** Interpolation params for the templates in matching-i18n.ts. */
export type MatchParams = Record<string, string | number>

/** A localizable string: stable template key + params (rendered client-side). */
export interface LocalizedKey {
  key: string
  params?: MatchParams
}

export interface Criterion {
  /** Stable criterion key — label via matchCriterionLabel(key, lang). */
  key: string
  weight: number
  matched: boolean
  /** Explainable detail sentence — template key + params via matchDetailText(). */
  detail: LocalizedKey
}

export function scoreOpposites(a: Record<string, unknown>, b: Record<string, unknown>): { score: number; reasons: Criterion[]; missing: LocalizedKey[] } {
  const reasons: Criterion[] = []
  const missing: LocalizedKey[] = []
  let earned = 0
  let possible = 0

  const check = (key: string, weight: number, ok: boolean | null, detailYes: LocalizedKey | null, detailNo: LocalizedKey, isMissing = false) => {
    possible += weight
    if (ok === true && detailYes) {
      earned += weight
      reasons.push({ key, weight, matched: true, detail: detailYes })
    } else if (isMissing) {
      missing.push(detailNo)
      reasons.push({ key, weight, matched: false, detail: detailNo })
    } else {
      reasons.push({ key, weight, matched: false, detail: detailNo })
    }
  }

  // 1. Category compatibility (complement categories)
  const complementary = CATEGORIES[a.category as string] === b.category || CATEGORIES[b.category as string] === a.category
  check('categoryCompat', 25, complementary,
    { key: 'categoryComplements', params: { a: String(a.category), b: String(b.category) } },
    { key: 'categoryNotComplementary', params: { a: String(a.category), b: String(b.category) } })

  // 2. Budget compatibility
  const ba = a.budgetCents as number | null
  const bb = b.budgetCents as number | null
  if (ba == null || bb == null) {
    check('budgetAlign', 15, false, null, { key: 'budgetMissing' }, true)
  } else {
    const ratio = Math.min(ba, bb) / Math.max(ba, bb)
    check('budgetAlign', 15, ratio >= 0.4,
      { key: 'budgetCompatible', params: { a: ba / 100, b: bb / 100, currency: String(a.currency) } },
      { key: 'budgetDiffer' })
  }

  // 3. Currency
  check('currency', 10, a.currency === b.currency,
    { key: 'currencyShared', params: { currency: String(a.currency) } },
    { key: 'currencyDiffer', params: { a: String(a.currency), b: String(b.currency) } })

  // 4. Location / geographic overlap
  const la = (a.location as string | null)?.trim()
  const lb = (b.location as string | null)?.trim()
  if (!la || !lb) {
    check('location', 15, false, null, { key: 'locationMissing' }, true)
  } else {
    const overlap = la.toLowerCase().includes(lb.toLowerCase()) || lb.toLowerCase().includes(la.toLowerCase())
    check('location', 15, overlap,
      { key: 'locationOverlap', params: { a: la } },
      { key: 'locationDiffer', params: { a: la, b: lb } })
  }

  // 5. Timeline compatibility
  const ta = (a.timeline as string | null)?.trim()
  const tb = (b.timeline as string | null)?.trim()
  if (!ta || !tb) {
    check('timeline', 10, false, null, { key: 'timelineMissing' }, true)
  } else {
    const overlap = ta.toLowerCase().includes(tb.toLowerCase()) || tb.toLowerCase().includes(ta.toLowerCase()) || ta === tb
    check('timeline', 10, overlap,
      { key: 'timelineAlign', params: { a: ta, b: tb } },
      { key: 'timelineDiffer', params: { a: ta, b: tb } })
  }

  // 6. Status — both must be actionable
  const active = (o: Record<string, unknown>) => ['OPEN', 'MATCHED', 'NEGOTIATION'].includes(o.status as string)
  check('bothActive', 15, active(a) && active(b), { key: 'bothOpen' }, { key: 'oneClosed' })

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
    check('reqOfferFit', 10, false, null, { key: 'reqOfferMissing' }, true)
  } else {
    check('reqOfferFit', 10, !!crossFit, { key: 'reqOfferSatisfies' }, { key: 'reqOfferNoOverlap' })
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

export function nextAction(score: number, missing: readonly unknown[]): LocalizedKey {
  if (score >= 70) return missing.length
    ? { key: 'actionProposeConfirmMissing' }
    : { key: 'actionProposeIntro' }
  if (score >= 45) return { key: 'actionCollectMissing' }
  return { key: 'actionKeepWatch' }
}
