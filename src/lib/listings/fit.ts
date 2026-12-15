/**
 * Pair rule for Haraj-sourced opportunities (D68). Pure: no network, no database.
 *
 * The matcher (`scoreOpposites`) suggests any active same-currency
 * BUYER↔SELLER pair on category + currency + status alone. That is fine for
 * records a partner wrote, and noise for a collected ad: one ad would be
 * suggested against every visible want. So a pair with a Haraj-sourced side
 * is a suggestion only when its CONTENT fits:
 *  1. the matcher's requirements↔offer criterion matched (on Arabic-normalised text);
 *  2. when both sides carry an amount, the matcher's budget criterion matched;
 *  3. the score reaches the suggestion threshold;
 *  4. when BOTH sides are Haraj ads (two strangers, nothing a partner wrote),
 *     one shared word is not enough: two of the wanted words must be in the
 *     offer (or the only one, when the request has a single word).
 * Pairs with no Haraj-sourced side are scored exactly as before.
 */
import { scoreOpposites, SUGGESTION_THRESHOLD, type Criterion, type LocalizedKey } from '@/lib/matching'
import { harajListingUrl } from '@/lib/listings/haraj-url'

type Record_ = Record<string, unknown>

/**
 * Basic Arabic normalisation for word comparison only (never stored):
 * diacritics and tatweel removed, alef/hamza forms folded (أ إ آ ٱ → ا,
 * ؤ → و, ئ → ي), ta marbuta → ه, alef maksura → ي, lower-cased.
 */
export function normalizeArabic(text: string): string {
  return text
    .replace(/[ً-ٰٟۖ-ۭـ]/g, '')
    .replace(/[أإآٱ]/g, 'ا')
    .replace(/ؤ/g, 'و')
    .replace(/ئ/g, 'ي')
    .replace(/ة/g, 'ه')
    .replace(/ى/g, 'ي')
    .toLowerCase()
}

/** True when the opportunity's `source` is a Haraj listing pointer (what the UI labels "Haraj"). */
export function isHarajSourced(o: Record_): boolean {
  return typeof o.source === 'string' && harajListingUrl(o.source) !== null
}

const text = (v: unknown) => (typeof v === 'string' ? normalizeArabic(v) : '')
/** Same word rule as the matcher: split on spaces and punctuation, longer than 3 characters. */
const words = (s: string) => [...new Set(s.split(/[\s,،.;:]+/).filter(w => w.length > 3))]

function strongOverlap(requirements: unknown, offer: unknown): boolean {
  const wanted = words(text(requirements))
  const offered = text(offer)
  if (wanted.length === 0 || !offered) return false
  return wanted.filter(w => offered.includes(w)).length >= Math.min(2, wanted.length)
}

export interface PairScore {
  score: number
  reasons: Criterion[]
  missing: LocalizedKey[]
  /** Whether the pair is shown / stored as a suggestion. */
  suggest: boolean
}

/**
 * The content rule itself, whatever the `source` says: used for pairs with a
 * Haraj-sourced side and by the collector for ads it has not stored yet.
 * `bothAds` adds rule 4 (two strangers' ads).
 */
export function scoreContentPair(a: Record_, b: Record_, bothAds: boolean): PairScore {
  const fold = (o: Record_) => ({ ...o, requirements: text(o.requirements) || null, offer: text(o.offer) || null })
  const scored = scoreOpposites(fold(a), fold(b))
  const matched = (key: string) => scored.reasons.some(r => r.key === key && r.matched)
  let suggest = scored.score >= SUGGESTION_THRESHOLD && matched('reqOfferFit')
  if (suggest && a.budgetCents != null && b.budgetCents != null) suggest = matched('budgetAlign')
  if (suggest && bothAds) suggest = strongOverlap(a.requirements, b.offer) || strongOverlap(b.requirements, a.offer)
  return { ...scored, suggest }
}

/**
 * Score a pair for the match paths. Without a Haraj-sourced side this is
 * `scoreOpposites` and the plain threshold; with one, the content rule above.
 */
export function scorePair(a: Record_, b: Record_): PairScore {
  const harajA = isHarajSourced(a)
  const harajB = isHarajSourced(b)
  if (harajA || harajB) return scoreContentPair(a, b, harajA && harajB)
  const scored = scoreOpposites(a, b)
  return { ...scored, suggest: scored.score >= SUGGESTION_THRESHOLD }
}
