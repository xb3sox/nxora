/**
 * Pair rule for Haraj-sourced opportunities (D68). Pure: no network, no database.
 *
 * The matcher (`scoreOpposites`) suggests any active same-currency
 * BUYER↔SELLER pair on category + currency + status alone. That is fine for
 * records a partner wrote, and noise for a collected ad: one ad would be
 * suggested against every visible want. So a pair with a Haraj-sourced side
 * is a suggestion only when its CONTENT fits:
 *  1. the matcher's requirements↔offer criterion matched (on Arabic-normalised text);
 *  2. when both sides carry an amount: the seller's price is at or under the
 *     buyer's budget, or — above it — the matcher's budget criterion matched
 *     (the smaller amount is at least 40% of the larger). The matcher's own
 *     criterion is symmetric, so alone it would drop a 20,000 ad for a 60,000
 *     budget; its score and reasons are left as the matcher gives them;
 *  3. the score reaches the suggestion threshold;
 *  4. one shared word is not enough. When a partner wrote the request, ALL
 *     its keywords must be in the offer ("تويوتا كامري" does not take a Corolla
 *     ad). When the request is itself a Haraj wanted ad (a stranger's free
 *     title), two of its keywords must be in the offer (or the only one), and
 *     a number (a year) does not stand in for a word: with two words or more
 *     both hits must be words, with one word it is that word and one number;
 *  5. an offer that says spare parts ("قطع غيار", "قطعة غيار", a bare "قطع")
 *     or scrap ("تشليح", "تشاليح", "سكراب") fits only a request that says the
 *     same kind: a want for a car is not a want for its parts.
 *
 * Words are compared WHOLE (`keywords`, `tokens`): "فورد" is not in
 * "اكسفورد", "2021" is not in "120213". Short words count ("BMW X5", "كيا",
 * "MG"); a short list of particles and wanted markers does not. A partner's
 * request and offer are read in both language versions (`requirements` /
 * `requirementsAr`, `offer` / `offerAr`); a request fits when either version
 * fits whole. No synonyms, no fuzzy matching: "هايلكس" is not "هايلوكس" and
 * "Camry" is not "كامري".
 * Pairs with no Haraj-sourced side are scored exactly as before.
 */
import { scoreOpposites, SUGGESTION_THRESHOLD, type Criterion, type LocalizedKey } from '@/lib/matching'
import { harajListingUrl, toAsciiDigits } from '@/lib/listings/haraj-url'

type Record_ = Record<string, unknown>

/**
 * Basic Arabic normalisation for word comparison only (never stored):
 * diacritics and tatweel removed, alef/hamza forms folded (أ إ آ ٱ → ا,
 * ؤ → و, ئ → ي), ta marbuta → ه, alef maksura → ي, the Persian keyboard
 * forms ک → ك and ی → ي, lower-cased.
 */
export function normalizeArabic(text: string): string {
  return text
    .replace(/[ً-ٰٟۖ-ۭـ]/g, '')
    .replace(/[أإآٱ]/g, 'ا')
    .replace(/ؤ/g, 'و')
    .replace(/ئ/g, 'ي')
    .replace(/ة/g, 'ه')
    .replace(/[ىی]/g, 'ي')
    .replace(/ک/g, 'ك')
    .toLowerCase()
}

/** True when the opportunity's `source` is a Haraj listing pointer (what the UI labels "Haraj"). */
export function isHarajSourced(o: Record_): boolean {
  return typeof o.source === 'string' && harajListingUrl(o.source) !== null
}

/**
 * Words that open a "wanted" ad, in normalised form (`normalizeArabic`):
 * مطلوب / مطلوبة, ابحث عن / نبحث عن, ابغى / أبغى / ابغا / نبغى, احتاج / نحتاج /
 * محتاج, ادور. They say that something is wanted, not what.
 */
export const WANTED_MARKERS: ReadonlySet<string> = new Set(['مطلوب', 'مطلوبه', 'ابحث', 'نبحث', 'ابغي', 'ابغا', 'نبغي', 'احتاج', 'نحتاج', 'محتاج', 'ادور'])

/**
 * "ابي" and "اريد / أريد" (I want), normalised. They count only as the FIRST
 * word: further in, "ابي" is as often "my father" or part of a name.
 */
export const FIRST_WORD_WANTED_MARKERS: ReadonlySet<string> = new Set(['ابي', 'اريد'])

/** Particles that are never a keyword (normalised form). Deliberately short: no synonyms, no categories. */
const PARTICLES: ReadonlySet<string> = new Set([
  'في', 'من', 'الي', 'علي', 'عن', 'مع', 'او', 'ثم',
  'an', 'the', 'of', 'in', 'on', 'at', 'for', 'to', 'and', 'or', 'with', 'wanted', 'looking', 'need',
])

/** The definite article and its joined forms (ال، لل، وال، بال), removed only when three letters or more remain. */
const ARTICLE = /^(?:وال|بال|ال|لل)(?=.{3,}$)/u
/** An Arabic word and a number written together ("كامري2021") are two words; a Latin model code ("X5") is one. */
const ARABIC_DIGIT_SEAM = /(?<=\p{Script=Arabic})(?=\d)|(?<=\d)(?=\p{Script=Arabic})/gu

/**
 * The words of a text as they are compared: Arabic-normalised, Arabic-Indic
 * digits as ASCII, split on everything that is not a letter or a digit
 * (spaces, punctuation, `_`, `-`, emoji), the article removed. In order,
 * repeats kept.
 */
export function tokens(raw: unknown): string[] {
  if (typeof raw !== 'string') return []
  return normalizeArabic(toAsciiDigits(raw))
    .replace(ARABIC_DIGIT_SEAM, ' ')
    .split(/[^\p{L}\p{N}]+/u)
    .filter(Boolean)
    .map(w => w.replace(ARTICLE, ''))
}

/**
 * The keywords of a request: its words, once each, without particles and
 * wanted markers (a first-word marker only as the first word). A word of one
 * character counts only when it is a digit ("مازدا 6"); everything from two
 * characters up counts ("MG", "كيا").
 */
export function keywords(raw: unknown): string[] {
  const isParticle = (w: string, i: number) => PARTICLES.has(w) || WANTED_MARKERS.has(w) || (i === 0 && FIRST_WORD_WANTED_MARKERS.has(w))
  return [...new Set(tokens(raw).filter((w, i) => (/\d/.test(w) || w.length >= 2) && !isParticle(w, i)))]
}

/** Each word, plus each two neighbours written as one ("لاند كروزر" also gives "لاندكروزر"). */
function withJoined(ws: string[]): string[] {
  return [...ws, ...ws.slice(1).map((w, i) => ws[i] + w)]
}

/** The language versions of a request / an offer: a partner's record has an Arabic mirror, a collected ad does not. */
const requestVersions = (o: Record_) => (isHarajSourced(o) ? [o.requirements] : [o.requirements, o.requirementsAr])
const offerVersions = (o: Record_) => (isHarajSourced(o) ? [o.offer] : [o.offer, o.offerAr])

/** The keywords the offer holds, as whole words. */
function found(wanted: string[], offered: string[]): Set<string> {
  const single = new Set(offered)
  const joined = new Set(withJoined(offered))
  const hits = new Set<string>()
  wanted.forEach((w, i) => {
    if (joined.has(w)) hits.add(w)
    const next = wanted[i + 1]
    // The request writes two words, the offer one: both are found.
    if (next !== undefined && single.has(w + next)) { hits.add(w); hits.add(next) }
  })
  return hits
}

/** A word that is only a number (a year, a size). */
const isNumber = (w: string) => /^\d+$/.test(w)

/**
 * Words that say an ad sells parts of the thing, not the thing. Such an offer
 * fits only a request that says the same kind:
 *  - parts: "قطع غيار" / "قطعة غيار" (spare parts), and a bare "قطع" ("قطع
 *    كامري 2015") — but not "قطع ارض / اراضي" (plots of land), and not "قطعة"
 *    without "غيار" ("قطعة واحدة", "قطعة ارض");
 *  - scrap: "تشليح", "تشاليح" (scrap yard), "سكراب".
 */
type Noise = 'parts' | 'scrap'
const SCRAP_WORDS = new Set(['تشليح', 'تشاليح', 'سكراب'])
const LAND_WORDS = new Set(['ارض', 'اراضي'])
function noise(ws: string[]): Set<Noise> {
  const out = new Set<Noise>()
  ws.forEach((w, i) => {
    const next = ws[i + 1] ?? ''
    if (SCRAP_WORDS.has(w)) out.add('scrap')
    if (w === 'قطع' && !LAND_WORDS.has(next)) out.add('parts')
    if (w === 'قطعه' && next === 'غيار') out.add('parts')
  })
  return out
}

/**
 * A record as the content rule reads it. Reading (normalising, splitting,
 * de-duplicating) is the costly part and a match pass scores every record
 * against every other, so each record object is read once (`WeakMap`) and
 * read again only when one of the fields it was read from has changed.
 */
interface Reading {
  from: unknown[]
  haraj: boolean
  /** Per language version of the request: its keywords and the noise it names. */
  requests: Array<{ wanted: string[]; asked: Set<Noise> }>
  /** The words of the offer, all versions. */
  offered: string[]
  offeredNoise: Set<Noise>
  /** The request and the offer as the matcher is given them (`forMatcher`). */
  matcherRequest: string | null
  matcherOffer: string | null
}
const READINGS = new WeakMap<object, Reading>()

function reading(o: Record_): Reading {
  const from = [o.source, o.requirements, o.requirementsAr, o.offer, o.offerAr]
  const known = READINGS.get(o)
  if (known && known.from.every((v, i) => v === from[i])) return known
  const requests = requestVersions(o).map(v => ({ wanted: keywords(v), asked: noise(tokens(v)) }))
  const offers = offerVersions(o).map(v => tokens(v))
  const offered = offers.flat()
  const fresh: Reading = {
    from,
    haraj: isHarajSourced(o),
    requests,
    offered,
    offeredNoise: noise(offered),
    matcherRequest: forMatcher(requests.flatMap(r => withJoined(r.wanted))),
    matcherOffer: forMatcher(offers.flatMap(ws => withJoined(ws))),
  }
  READINGS.set(o, fresh)
  return fresh
}

/**
 * Rule 4: how many of the request's keywords must be in the offer — all of a
 * partner's, two of an ad's (the only one when it has one). For an ad, a number
 * does not stand in for a word ("تويوتا كامري 2021" does not take "تويوتا هايلكس
 * 2021"), and a single word does not make its number optional ("كامري 2021"
 * does not take "كامري 2005"); a request of numbers only is compared as it is.
 */
function strongOverlap(request: Reading, offer: Reading): boolean {
  if (offer.offered.length === 0) return false
  return request.requests.some(({ wanted, asked }) => {
    if (wanted.length === 0) return false
    if ([...offer.offeredNoise].some(n => !asked.has(n))) return false
    const hits = found(wanted, offer.offered)
    if (!request.haraj) return hits.size >= wanted.length
    const words = wanted.filter(w => !isNumber(w))
    return hits.size >= Math.min(2, wanted.length) && words.filter(w => hits.has(w)).length >= Math.min(2, words.length)
  })
}

/**
 * True when an OPEN counterpart can never fit an ad under the content rule:
 * a BUYER whose request has no keyword in either version, a SELLER whose
 * offer has no word. The collector reports the count instead of leaving such
 * a record silently without results.
 */
export function unmatchable(o: Record_): boolean {
  if (o.category === 'SELLER') return offerVersions(o).every(v => tokens(v).length === 0)
  return requestVersions(o).every(v => keywords(v).length === 0)
}

/**
 * The matcher sees a pair's words as this rule reads them: every keyword as
 * `[[word]]`, so that its own criterion (a request word longer than three
 * characters found inside the offer text) is true exactly when one keyword
 * is in the offer as a whole word. Only the comparison text is built here;
 * nothing of it is stored or shown.
 */
const forMatcher = (ws: string[]) => [...new Set(ws)].map(w => `[[${w}]]`).join(' ') || null

/** A known amount is a positive number of minor units; 0 or less is "not given". */
const amount = (v: unknown) => (typeof v === 'number' && v > 0 ? v : null)
const currencyOf = (o: Record_) => (typeof o.currency === 'string' ? o.currency.trim() : '')

/**
 * A BUYER↔SELLER pair whose seller asks no more than the buyer's budget: the
 * ads a buyer most wants. Integer comparison of minor units (R2).
 */
function withinBudget(a: Record_, b: Record_): boolean {
  const buyer = a.category === 'BUYER' ? a : b.category === 'BUYER' ? b : null
  const seller = a.category === 'SELLER' ? a : b.category === 'SELLER' ? b : null
  if (!buyer || !seller) return false
  const [budget, price] = [amount(buyer.budgetCents), amount(seller.budgetCents)]
  return budget !== null && price !== null && price <= budget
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
 */
export function scoreContentPair(a: Record_, b: Record_): PairScore {
  const [ra, rb] = [reading(a), reading(b)]
  const fold = (o: Record_, r: Reading) => ({ ...o, requirements: r.matcherRequest, offer: r.matcherOffer, budgetCents: amount(o.budgetCents) })
  const [fa, fb] = [fold(a, ra), fold(b, rb)]
  const scored = scoreOpposites(fa, fb)
  // Under the threshold — every pair the matcher caps as not complementary
  // (two for-sale ads, two wanted ads) — nothing else is looked at.
  if (scored.score < SUGGESTION_THRESHOLD) return { ...scored, suggest: false }
  const matched = (key: string) => scored.reasons.some(r => r.key === key && r.matched)
  let suggest = matched('reqOfferFit')
  // Amounts are compared only when both are known and in one currency.
  const comparable = fa.budgetCents !== null && fb.budgetCents !== null && currencyOf(a) !== '' && currencyOf(a) === currencyOf(b)
  if (suggest && comparable) suggest = withinBudget(a, b) || matched('budgetAlign')
  if (suggest) suggest = strongOverlap(ra, rb) || strongOverlap(rb, ra)
  return { ...scored, suggest }
}

/** `isHarajSourced`, answered once per `source` text: parsing a URL for every pair of a pass adds up. */
const HARAJ_SOURCES = new Map<string, boolean>()
function sourcedFromHaraj(o: Record_): boolean {
  if (typeof o.source !== 'string') return false
  let known = HARAJ_SOURCES.get(o.source)
  if (known === undefined) {
    known = isHarajSourced(o)
    if (HARAJ_SOURCES.size >= 5000) HARAJ_SOURCES.clear()
    HARAJ_SOURCES.set(o.source, known)
  }
  return known
}

/**
 * Score a pair for the match paths. Without a Haraj-sourced side this is
 * `scoreOpposites` and the plain threshold; with one, the content rule above.
 */
export function scorePair(a: Record_, b: Record_): PairScore {
  if (sourcedFromHaraj(a) || sourcedFromHaraj(b)) return scoreContentPair(a, b)
  const scored = scoreOpposites(a, b)
  return { ...scored, suggest: scored.score >= SUGGESTION_THRESHOLD }
}
