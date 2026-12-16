/**
 * The one suggestion rule (D72). Pure: no network, no database.
 *
 * `scorePair` (src/lib/listings/fit.ts) scores a pair and says whether it
 * reaches the threshold — and, for a pair with a Haraj-sourced side, whether
 * its content fits (D68). On its own that let an ordinary BUYER↔SELLER pair
 * through on category + currency + status alone (score 50): a request for a
 * car was "matched" with a warehousing offer.
 *
 * So every pair is a suggestion only when the matcher's own requirements↔offer
 * criterion (`reqOfferFit`, src/lib/matching.ts) matched. Nothing is scored
 * here: the criterion, the score and the reasons are exactly what the matcher
 * and `scorePair` return; this only reads them. A Haraj pair already needed
 * that criterion, so for those the answer does not change.
 *
 * Used by both places a suggestion is produced — the computed queue of
 * GET /api/matches and the stored recompute (src/lib/match-service.ts) — so
 * they stay the same rule.
 */
import { scorePair, type PairScore } from '@/lib/listings/fit'

/** The criterion key a suggestion needs (matching.ts, criterion 7). */
export const REQUIRED_CRITERION = 'reqOfferFit'

/** True when the pair's requirements↔offer criterion matched. */
export function requestFitsOffer(scored: Pick<PairScore, 'reasons'>): boolean {
  return scored.reasons.some(r => r.key === REQUIRED_CRITERION && r.matched)
}

/** `scorePair`, with `suggest` true only when the request↔offer criterion matched as well. */
export function suggestPair(a: Record<string, unknown>, b: Record<string, unknown>): PairScore {
  const scored = scorePair(a, b)
  return scored.suggest && !requestFitsOffer(scored) ? { ...scored, suggest: false } : scored
}
