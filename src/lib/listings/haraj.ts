/**
 * Haraj listing collector — pure rules (D67). No network, no database.
 *
 * What is kept from a public category page is a POINTER, never a copy:
 * listing URL, title (phone-like digit runs removed), price in
 * integer minor units (R2) and city. Description, images, seller name and
 * phone are never read into the result — `parseListingPage` picks named
 * fields only, so nothing else can travel further.
 *
 * Haraj is a source for BOTH sides of a deal (D68): an ad is read as
 * "wanted" or "for sale" from its title, and is only worth storing when it
 * fits an open opportunity on the other side, or another ad of the same run.
 * The decision is the existing deterministic matcher plus the content rule in
 * `fit.ts` (R7) — no AI.
 */
import { FIRST_WORD_WANTED_MARKERS, normalizeArabic, scoreContentPair, tokens, WANTED_MARKERS } from '@/lib/listings/fit'
import { fitsMinorUnits, toMinorUnits } from '@/lib/money'
import { HARAJ_ORIGIN, harajListingId, hasPhoneRun, pointerHarajUrl, stripLinksAndControls, stripPhoneRuns, toAsciiDigits } from '@/lib/listings/haraj-url'

/** Honest, generic client name — no personal details, no browser disguise. */
export const COLLECTOR_USER_AGENT = 'nexora-listing-collector/1.0'
/** robots.txt product token (the User-Agent without the version). */
export const COLLECTOR_ROBOTS_TOKEN = 'nexora-listing-collector'
export const HARAJ_ROBOTS_URL = `${HARAJ_ORIGIN}/robots.txt`
/** Floor for the pause between two requests; configuration can only raise it. */
export const MIN_REQUEST_DELAY_MS = 5_000
/**
 * Ceiling for that pause. Above 2^31 - 1 ms a timer fires at once, so an
 * unbounded value would remove the pause instead of lengthening it.
 */
export const MAX_REQUEST_DELAY_MS = 600_000
/** At most this many tag pages (one page per tag) in one run. */
export const MAX_TAGS_PER_RUN = 10
/** At most this many new opportunities out of one run (bell-noise guard). */
export const MAX_NEW_PER_RUN = 25
const MAX_TITLE_LENGTH = 160

/* ------------------------------ configuration ----------------------------- */

/** `HARAJ_COLLECT_TAGS` → clean tag list: trimmed, unique, path-safe, capped. */
export function parseTags(raw: string | undefined | null): string[] {
  const out: string[] = []
  for (const part of (raw ?? '').split(',')) {
    const tag = part.trim().replace(/\s+/g, ' ')
    if (!tag || tag.length > 60) continue
    // A tag is one path segment; anything that could change the path, add a
    // query or leave the host is refused rather than escaped.
    if (/[\/\\?#%&=@:.]/.test(tag)) continue
    if (!out.includes(tag)) out.push(tag)
  }
  return out.slice(0, MAX_TAGS_PER_RUN)
}

/** The one kind of page the collector may request: `/tags/<tag>/`. */
export function tagPageUrl(tag: string): string {
  return `${HARAJ_ORIGIN}/tags/${encodeURIComponent(tag)}/`
}

/** Guard used right before every request: robots.txt itself or a tag page, nothing else. */
export function isCollectableUrl(url: string): boolean {
  let u: URL
  try { u = new URL(url) } catch { return false }
  if (u.origin !== HARAJ_ORIGIN || u.search || u.hash || u.username || u.password) return false
  return /^\/tags\/[^/]+\/$/.test(u.pathname)
}

/* -------------------------------- robots.txt ------------------------------- */

interface RobotsRule { allow: boolean; pattern: string }

function safeDecode(s: string): string {
  try { return decodeURIComponent(s) } catch { return s }
}

interface RobotsGroup { agents: string[]; rules: RobotsRule[]; crawlDelayMs: number | null }

/** `key: value` of one robots.txt line (comment removed), or null. */
function robotsLine(rawLine: string): { key: string; value: string } | null {
  const line = rawLine.replace(/#.*$/, '').trim()
  const colon = line.indexOf(':')
  if (colon < 1) return null
  return { key: line.slice(0, colon).trim().toLowerCase(), value: line.slice(colon + 1).trim() }
}

/**
 * Is this body a robots.txt at all? Empty (nothing is disallowed), or at
 * least one `User-agent:` line. Anything else — an HTML page, an error
 * document, rules with no group — is not read as "everything is allowed":
 * the run stops.
 */
export function isRobotsTxt(body: string): boolean {
  const text = body.replace(/^\ufeff/, '').trim()
  if (text === '') return true
  if (text.startsWith('<')) return false
  return text.split(/\r?\n/).some(line => robotsLine(line)?.key === 'user-agent')
}

/** The groups that apply to the collector: those naming our token, else the `*` groups. */
function robotsGroupsFor(robotsTxt: string, token: string): RobotsGroup[] {
  const groups: RobotsGroup[] = []
  let current: RobotsGroup | null = null
  let lastWasAgent = false
  for (const rawLine of robotsTxt.replace(/^\ufeff/, '').split(/\r?\n/)) {
    const parsed = robotsLine(rawLine)
    if (!parsed) continue
    const { key, value } = parsed
    if (key === 'user-agent') {
      if (!current || !lastWasAgent) { current = { agents: [], rules: [], crawlDelayMs: null }; groups.push(current) }
      current.agents.push(value.toLowerCase())
      lastWasAgent = true
      continue
    }
    lastWasAgent = false
    if (!current) continue
    if (key === 'allow' || key === 'disallow') {
      // An empty Disallow means "nothing is disallowed" — no rule.
      if (value) current.rules.push({ allow: key === 'allow', pattern: value })
    } else if (key === 'crawl-delay' && /^\d+(\.\d+)?$/.test(value)) {
      const ms = Math.round(Number(value) * 1000)
      if (Number.isFinite(ms) && ms > 0) current.crawlDelayMs = Math.max(current.crawlDelayMs ?? 0, ms)
    }
  }
  const own = groups.filter(g => g.agents.includes(token.toLowerCase()))
  return own.length ? own : groups.filter(g => g.agents.includes('*'))
}

/** Rules of the group for our token, else of the `*` group. */
export function robotsRulesFor(robotsTxt: string, token = COLLECTOR_ROBOTS_TOKEN): RobotsRule[] {
  return robotsGroupsFor(robotsTxt, token).flatMap(g => g.rules)
}

/**
 * `Crawl-delay` of the same group, in milliseconds (the longest when it is
 * given more than once), or null when the group gives none.
 */
export function robotsCrawlDelayMs(robotsTxt: string, token = COLLECTOR_ROBOTS_TOKEN): number | null {
  const delays = robotsGroupsFor(robotsTxt, token).flatMap(g => (g.crawlDelayMs === null ? [] : [g.crawlDelayMs]))
  return delays.length ? Math.max(...delays) : null
}

/** A rule's pattern percent-decoded, as it is matched and ranked. */
const decodedPattern = (rule: RobotsRule) => safeDecode(rule.pattern.endsWith('$') ? rule.pattern.slice(0, -1) : rule.pattern)

function robotsPatternMatches(rule: RobotsRule, path: string): boolean {
  const source = decodedPattern(rule).split('*').map(p => p.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('.*')
  return new RegExp(`^${source}${rule.pattern.endsWith('$') ? '$' : ''}`).test(path)
}

/**
 * Standard robots evaluation: the longest matching rule decides, Allow wins a
 * tie, no matching rule means allowed. Paths are compared percent-decoded,
 * and a rule's length is that of its decoded pattern — "/tags/%D8%AA" is 7
 * characters long, not 12.
 */
export function isPathAllowed(robotsTxt: string, path: string): boolean {
  const decoded = safeDecode(path)
  let best: RobotsRule | null = null
  let bestLength = -1
  for (const rule of robotsRulesFor(robotsTxt)) {
    if (!robotsPatternMatches(rule, decoded)) continue
    const length = decodedPattern(rule).length
    if (length > bestLength || (length === bestLength && rule.allow)) { best = rule; bestLength = length }
  }
  return best ? best.allow : true
}

/* ------------------------------ title sanitiser ---------------------------- */

/**
 * Listing title with control and direction characters, link-like tokens
 * (`stripLinksAndControls`) and phone-number-like digit runs (`stripPhoneRuns`)
 * removed. Returns '' when nothing usable is left.
 */
export function sanitizeTitle(raw: unknown): string {
  if (typeof raw !== 'string') return ''
  let s = stripPhoneRuns(stripLinksAndControls(raw))
  s = s.replace(/\s+/g, ' ').trim().replace(/^[\-–—:،,.|/\\]+\s*|\s*[\-–—:،,|/\\]+$/g, '').trim()
  if (s.length > MAX_TITLE_LENGTH) s = s.slice(0, MAX_TITLE_LENGTH).trim()
  return s.length >= 3 ? s : ''
}

/* --------------------------------- parsing --------------------------------- */

/** Everything NEXORA keeps about a listing. There is no field for anything else. */
export interface Listing {
  /** Pointer to the listing on Haraj; its numeric id is the de-dup key. */
  url: string
  title: string
  /** SAR price in integer halalas (R2), null when the page gives none. */
  priceCents: number | null
  /** City as the page names it, null when not present. */
  city: string | null
}

const LD_JSON = /<script[^>]*type=["']application\/ld\+json["'][^>]*>([\s\S]*?)<\/script>/gi

/**
 * A city is a place name, never a place for a number: a value holding a
 * phone-like run (`stripPhoneRuns` rules) or five or more digits in all is
 * dropped whole rather than cleaned.
 */
function cleanCity(raw: unknown): string | null {
  if (typeof raw !== 'string') return null
  const city = safeDecode(raw).replace(/[<>"']/g, '').replace(/\s+/g, ' ').trim()
  if (!city || city.length > 40 || hasPhoneRun(city)) return null
  return toAsciiDigits(city).replace(/\D/g, '').length >= 5 ? null : city
}

/**
 * City per listing id from the page markup: each listing card
 * (`data-testid="post-item"`) links the listing and its `/city/<name>`.
 * Only used when the structured data carries no city.
 */
function citiesFromMarkup(html: string): Map<string, string> {
  const cities = new Map<string, string>()
  for (const card of html.split('data-testid="post-item"').slice(1)) {
    const id = /href="\/(\d{6,15})\//.exec(card)?.[1]
    const city = cleanCity(/href="\/city\/([^"\/?#]+)"/.exec(card)?.[1])
    if (id && city && !cities.has(id)) cities.set(id, city)
  }
  return cities
}

/** A SAR currency word after the amount: ريال, ريال سعودي, ر.س, ﷼, SAR, SR. */
const SAR_SUFFIX = /\s*(?:ريال(?:\s+سعودي)?|ر\.?\s?س\.?|﷼|SAR|SR)$/i
/** A plain amount: digits, or thousands groups joined by commas, with at most two decimals. */
const PLAIN_AMOUNT = /^(\d{1,3}(?:,\d{3})+|\d+)(?:\.(\d{1,2}))?$/

/**
 * A price written as text ("25,000", "٢٥٠٠٠", "25000 ريال") in integer minor
 * units, built from its digits with integer arithmetic only (R2). Null for
 * anything that is not a plain amount — "25 الف", a range, another currency —
 * which is refused rather than guessed.
 */
export function priceTextToMinorUnits(raw: string): number | null {
  const text = toAsciiDigits(raw).replace(/٫/g, '.').replace(/٬/g, ',').trim().replace(SAR_SUFFIX, '')
  const m = PLAIN_AMOUNT.exec(text)
  if (!m) return null
  const cents = Number(m[1].replace(/,/g, '')) * 100 + Number((m[2] ?? '').padEnd(2, '0'))
  return Number.isSafeInteger(cents) ? cents : null
}

/** Whole amounts below this many SAR are a filler, not a price ("1 ريال"). */
const MIN_REAL_PRICE_SAR = 10

/**
 * A price typed only to fill the field, read as "no price": a whole amount
 * under 10 SAR, one digit repeated three times or more (111, 9999, 111111),
 * or the run 123… (123, 1234, 123456). Amounts with halalas are left alone
 * from 10 SAR up.
 */
export function isPlaceholderPrice(cents: number): boolean {
  if (cents < MIN_REAL_PRICE_SAR * 100) return true
  if (cents % 100 !== 0) return false
  const sar = String(cents / 100)
  return sar.length >= 3 && (/^(\d)\1+$/.test(sar) || '123456789'.startsWith(sar))
}

function priceCents(offers: unknown): number | null {
  if (!offers || typeof offers !== 'object') return null
  const o = offers as Record<string, unknown>
  if (o.priceCurrency != null && o.priceCurrency !== 'SAR') return null
  const cents = typeof o.price === 'string' ? priceTextToMinorUnits(o.price) : toMinorUnits(o.price)
  return cents !== null && cents > 0 && fitsMinorUnits(cents) && !isPlaceholderPrice(cents) ? cents : null
}

/**
 * Listings of one server-rendered tag page, read from its schema.org
 * `ItemList` (`application/ld+json`). Named fields only: `description`,
 * `image` and `offers.seller` are never touched. Malformed input yields [].
 */
export function parseListingPage(html: string): Listing[] {
  const byId = new Map<string, Listing>()
  let cities: Map<string, string> | null = null
  for (const m of html.matchAll(LD_JSON)) {
    let doc: unknown
    try { doc = JSON.parse(m[1]) } catch { continue }
    const list = (doc as { mainEntity?: { '@type'?: unknown; itemListElement?: unknown } } | null)?.mainEntity
    if (!list || list['@type'] !== 'ItemList' || !Array.isArray(list.itemListElement)) continue
    for (const element of list.itemListElement) {
      const item = (element as { item?: Record<string, unknown> } | null)?.item
      if (!item || typeof item !== 'object') continue
      const url = pointerHarajUrl(typeof item.url === 'string' ? safeDecode(item.url) : null)
      const id = harajListingId(url)
      const title = sanitizeTitle(item.name)
      if (!url || !id || !title || byId.has(id)) continue
      const offers = item.offers as { availableAtOrFrom?: { name?: unknown } } | undefined
      let city = cleanCity(offers?.availableAtOrFrom?.name)
      if (!city) {
        cities ??= citiesFromMarkup(html)
        city = cities.get(id) ?? null
      }
      byId.set(id, { url, title, priceCents: priceCents(item.offers), city })
    }
  }
  return [...byId.values()]
}

/** True when a page without listings looks like a bot challenge — the run stops. */
export function looksLikeChallenge(html: string): boolean {
  return /captcha|cf-chl|challenge-platform|are you (a )?human|unusual traffic/i.test(html)
}

/* ------------------------------ wanted / for sale -------------------------- */

/** A wanted marker counts only among the first words of the title. */
const WANTED_LEADING_WORDS = 3

const titleWords = (title: string) => title.split(/[^\p{L}\p{N}\p{M}]+/u).filter(Boolean)
const isWantedMarker = (word: string) => WANTED_MARKERS.has(normalizeArabic(word))

/** Among the first three words these mean "buyer wanted": the seller is speaking ("مشتر" is the normalised "مشترٍ"). */
const BUYER_WORDS = new Set(['مشتري', 'مشتر', 'مشترين', 'زبون'])
/** "مطلوب فيها / لها 80 الف": the price asked FOR the thing — the seller is speaking. */
const ASKED_FOR_IT = new Set(['فيها', 'فيه', 'لها', 'له'])
/** "محتاج صيانة": "needs …" describes the thing as often as it says "I need". */
const DESCRIBING_MARKERS = new Set(['محتاج'])
/** "ابي ابيع / اريد بيع": the seller's own verb right after the marker. */
const SELLING_WORDS = new Set(['ابيع', 'ابيعه', 'ابيعها', 'نبيع', 'بيع', 'بيعه', 'بيعها'])
const isNumberWord = (word: string) => /^\p{N}+$/u.test(word)

/**
 * Is this ad asking for something rather than offering it? Deterministic,
 * from the title only: a wanted marker as a whole word among the first three
 * words ("المطلوب 50 الف" — an asking price — is not a marker: whole words
 * only), or "ابي" / "اريد" as the first word. It is never a wanted ad when a
 * buyer word stands among the first three words ("مطلوب مشتري", "مطلوب لها
 * مشتري") or the first-word marker is followed by "فيها / فيه / لها / له"
 * ("مطلوب فيها 80 الف") or by a selling verb ("ابي ابيع كامري").
 *
 * With a "للبيع" anywhere the ad is for sale, unless a marker is the FIRST
 * word and reads as a request: "مطلوب كامري للبيع", "ابحث عن شقة للبيع".
 * It does not when the next word is a number ("مطلوب 80 الف … للبيع" is an
 * asking price) or the marker is "محتاج" ("محتاج صيانة … للبيع" describes the
 * car). Everything else is read as for sale.
 */
export function isWantedTitle(title: string): boolean {
  const words = titleWords(title).map(normalizeArabic)
  const first = words[0] ?? ''
  const next = words[1] ?? ''
  const opens = WANTED_MARKERS.has(first) || FIRST_WORD_WANTED_MARKERS.has(first)
  if (opens && (ASKED_FOR_IT.has(next) || SELLING_WORDS.has(next) || words.slice(0, WANTED_LEADING_WORDS).some(w => BUYER_WORDS.has(w)))) return false
  if (words.includes('للبيع')) return opens && !isNumberWord(next) && !DESCRIBING_MARKERS.has(first)
  return opens || words.slice(0, WANTED_LEADING_WORDS).some(w => WANTED_MARKERS.has(w))
}

/** One word that says the ad is closed: مباع / مباعة, انباع / انباعت, sold. */
const SOLD_WORDS = new Set(['مباع', 'مباعه', 'انباع', 'انباعت', 'sold'])
/** "تم" directly before one of these: تم البيع, تم بيعه, تم بيعها. */
const SOLD_AFTER_TAMM = new Set(['بيع', 'بيعه', 'بيعها'])
const NEGATIONS = new Set(['لم', 'ما', 'لا'])

/**
 * Does the title say the ad is closed ("تم البيع", "مباع", "انباع", "sold")?
 * Whole words only, and not after a negation ("ما تم البيع", "لم يتم البيع").
 * Such an ad is never kept: there is nothing left to deal on.
 */
export function isSoldTitle(title: string): boolean {
  const ws = tokens(title)
  return ws.some((w, i) => {
    const sold = SOLD_WORDS.has(w) || (w === 'تم' && SOLD_AFTER_TAMM.has(ws[i + 1] ?? ''))
    return sold && !NEGATIONS.has(ws[i - 1] ?? '')
  })
}

export type ListingSide = 'BUYER' | 'SELLER'

/** Which side of a deal the ad is on: a wanted ad is a BUYER, anything else a SELLER. */
export function listingSide(listing: Listing): ListingSide {
  return isWantedTitle(listing.title) ? 'BUYER' : 'SELLER'
}

/** The title without its wanted markers — what the wanted ad asks for. */
function wantedText(title: string): string {
  const bare = (w: string) => w.replace(/[^\p{L}\p{N}\p{M}]/gu, '')
  const isFirstWordMarker = (w: string, i: number) => i === 0 && FIRST_WORD_WANTED_MARKERS.has(normalizeArabic(bare(w)))
  const rest = title.split(/\s+/).filter(Boolean).filter((w, i) => !isWantedMarker(bare(w)) && !isFirstWordMarker(w, i)).join(' ').trim()
  return rest || title
}

/* ------------------------------- fit filter -------------------------------- */

export type ListingOpportunity = {
  title: string
  category: ListingSide
  requirements?: string
  offer?: string
  budgetCents: number | null
  currency: string
  location: string | null
  status: string
  priority: string
  source: string
  visibility: string
}

/**
 * The matcher's view of a listing, built from existing fields only: a for-sale
 * ad is a SELLER opportunity offering its title, a wanted ad a BUYER
 * opportunity requiring it. Nothing but the pointer fields goes in.
 */
export function listingOpportunity(listing: Listing): ListingOpportunity {
  const wanted = listingSide(listing) === 'BUYER'
  return {
    title: listing.title,
    category: wanted ? 'BUYER' : 'SELLER',
    ...(wanted ? { requirements: wantedText(listing.title) } : { offer: listing.title }),
    budgetCents: listing.priceCents,
    currency: 'SAR',
    location: listing.city,
    status: 'OPEN',
    priority: 'MEDIUM',
    source: listing.url,
    visibility: 'SHARED',
  }
}

/** A stored opportunity a listing may fit (an open want for a for-sale ad, an open offer for a wanted ad). */
export type Want = Record<string, unknown>

/**
 * Does this listing fit this stored opportunity? The opportunity must be OPEN
 * and on the other side (BUYER for a for-sale ad, SELLER for a wanted ad), and
 * the pair must pass the content rule of `scoreContentPair` (fit.ts): the
 * requirements↔offer criterion matched, the budget criterion matched when both
 * carry an amount, the score reaches the suggestion threshold — category +
 * currency + status alone never pull a listing in.
 */
export function fitsWant(listing: Listing, want: Want): boolean {
  if (isSoldTitle(listing.title)) return false
  const mine = listingOpportunity(listing)
  if (want.status !== 'OPEN' || want.category !== (mine.category === 'BUYER' ? 'SELLER' : 'BUYER')) return false
  return scoreContentPair(want, mine).suggest
}

/** Do a wanted ad and a for-sale ad of the same run fit each other (Haraj ↔ Haraj)? */
export function listingsFit(a: Listing, b: Listing): boolean {
  if (isSoldTitle(a.title) || isSoldTitle(b.title)) return false
  const [oa, ob] = [listingOpportunity(a), listingOpportunity(b)]
  return oa.category !== ob.category && scoreContentPair(oa, ob).suggest
}

/**
 * Listings worth storing: those that fit a stored opportunity first, then
 * wanted/for-sale ads of this run that fit each other. The rest is dropped
 * here and never stored.
 */
export function keepFitting(listings: Listing[], wants: Want[]): Listing[] {
  const kept = new Set(listings.filter(l => wants.some(w => fitsWant(l, w))))
  const buyers = listings.filter(l => listingSide(l) === 'BUYER')
  if (buyers.length > 0) {
    const sellers = listings.filter(l => listingSide(l) === 'SELLER')
    for (const buyer of buyers) {
      for (const seller of sellers) {
        if (!listingsFit(buyer, seller)) continue
        kept.add(buyer)
        kept.add(seller)
      }
    }
  }
  return [...kept]
}

/**
 * Listings not stored yet (by listing id, whatever the slug), capped per run.
 * With `wants` given, a listing left without anything to fit — its only
 * counterpart was already stored and closed, or fell outside the cap — is
 * dropped too, so nothing is ever stored that fits nothing.
 */
export function newListings(listings: Listing[], storedSources: Iterable<string | null>, wants?: Want[]): Listing[] {
  const seen = new Set<string | null>()
  for (const source of storedSources) seen.add(harajListingId(source))
  const fresh: Listing[] = []
  for (const l of listings) {
    const id = harajListingId(l.url)
    if (!id || seen.has(id)) continue
    seen.add(id)
    fresh.push(l)
  }
  if (!wants) return fresh.slice(0, MAX_NEW_PER_RUN)
  return keepFitting(keepFitting(fresh, wants).slice(0, MAX_NEW_PER_RUN), wants)
}
