/**
 * Haraj listing collector — pure rules (D67). No network, no database.
 *
 * What is kept from a public category page is a POINTER, never a copy:
 * listing URL, title (phone-like digit runs removed), price in
 * integer minor units (R2) and city. Description, images, seller name and
 * phone are never read into the result — `parseListingPage` picks named
 * fields only, so nothing else can travel further.
 *
 * A listing is only worth storing when it fits an open want (a BUYER
 * opportunity); the decision is the existing deterministic matcher
 * (`scoreOpposites`, R7) — no AI.
 */
import { scoreOpposites, SUGGESTION_THRESHOLD } from '@/lib/matching'
import { fitsMinorUnits, toMinorUnits } from '@/lib/money'
import { HARAJ_ORIGIN, harajListingId, pointerHarajUrl, stripPhoneRuns } from '@/lib/listings/haraj-url'

/** Honest, generic client name — no personal details, no browser disguise. */
export const COLLECTOR_USER_AGENT = 'nexora-listing-collector/1.0'
/** robots.txt product token (the User-Agent without the version). */
export const COLLECTOR_ROBOTS_TOKEN = 'nexora-listing-collector'
export const HARAJ_ROBOTS_URL = `${HARAJ_ORIGIN}/robots.txt`
/** Floor for the pause between two requests; configuration can only raise it. */
export const MIN_REQUEST_DELAY_MS = 5_000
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

/** Rules of the group for our token, else of the `*` group. */
export function robotsRulesFor(robotsTxt: string, token = COLLECTOR_ROBOTS_TOKEN): RobotsRule[] {
  const groups: Array<{ agents: string[]; rules: RobotsRule[] }> = []
  let current: { agents: string[]; rules: RobotsRule[] } | null = null
  let lastWasAgent = false
  for (const rawLine of robotsTxt.split(/\r?\n/)) {
    const line = rawLine.replace(/#.*$/, '').trim()
    const colon = line.indexOf(':')
    if (colon < 1) continue
    const key = line.slice(0, colon).trim().toLowerCase()
    const value = line.slice(colon + 1).trim()
    if (key === 'user-agent') {
      if (!current || !lastWasAgent) { current = { agents: [], rules: [] }; groups.push(current) }
      current.agents.push(value.toLowerCase())
      lastWasAgent = true
    } else if (key === 'allow' || key === 'disallow') {
      lastWasAgent = false
      // An empty Disallow means "nothing is disallowed" — no rule.
      if (current && value) current.rules.push({ allow: key === 'allow', pattern: value })
    } else {
      lastWasAgent = false
    }
  }
  const own = groups.filter(g => g.agents.includes(token.toLowerCase()))
  const chosen = own.length ? own : groups.filter(g => g.agents.includes('*'))
  return chosen.flatMap(g => g.rules)
}

function robotsPatternMatches(pattern: string, path: string): boolean {
  const anchored = pattern.endsWith('$')
  const body = anchored ? pattern.slice(0, -1) : pattern
  const source = safeDecode(body).split('*').map(p => p.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('.*')
  return new RegExp(`^${source}${anchored ? '$' : ''}`).test(path)
}

/**
 * Standard robots evaluation: the longest matching rule decides, Allow wins a
 * tie, no matching rule means allowed. Paths are compared percent-decoded.
 */
export function isPathAllowed(robotsTxt: string, path: string): boolean {
  const decoded = safeDecode(path)
  let best: RobotsRule | null = null
  for (const rule of robotsRulesFor(robotsTxt)) {
    if (!robotsPatternMatches(rule.pattern, decoded)) continue
    if (!best || rule.pattern.length > best.pattern.length || (rule.pattern.length === best.pattern.length && rule.allow)) best = rule
  }
  return best ? best.allow : true
}

/* ------------------------------ title sanitiser ---------------------------- */

/**
 * Listing title with phone-number-like digit runs removed (rules:
 * `stripPhoneRuns`). Returns '' when nothing usable is left.
 */
export function sanitizeTitle(raw: unknown): string {
  if (typeof raw !== 'string') return ''
  let s = stripPhoneRuns(raw.replace(/[\u0000-\u001f\u007f\u200b-\u200f\u202a-\u202e]/g, ' '))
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

function cleanCity(raw: unknown): string | null {
  if (typeof raw !== 'string') return null
  const city = safeDecode(raw).replace(/[<>"']/g, '').replace(/\s+/g, ' ').trim()
  return city && city.length <= 40 && !/\d{5,}/.test(city) ? city : null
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

function priceCents(offers: unknown): number | null {
  if (!offers || typeof offers !== 'object') return null
  const o = offers as Record<string, unknown>
  if (o.priceCurrency != null && o.priceCurrency !== 'SAR') return null
  const cents = toMinorUnits(typeof o.price === 'string' ? o.price.trim() : o.price)
  return cents !== null && cents > 0 && fitsMinorUnits(cents) ? cents : null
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

/* ------------------------------- want filter ------------------------------- */

/** The matcher's view of a listing: a SELLER opportunity built from existing fields only. */
export function listingOpportunity(listing: Listing) {
  return {
    title: listing.title,
    category: 'SELLER',
    offer: listing.title,
    budgetCents: listing.priceCents,
    currency: 'SAR',
    location: listing.city,
    status: 'OPEN',
    priority: 'MEDIUM',
    source: listing.url,
    visibility: 'SHARED',
  }
}

export type Want = Record<string, unknown>

/**
 * Does this listing fit this want? Decided by the existing matcher on
 * structured fields, and stricter than a suggestion: every SAR buyer/seller
 * pair reaches the suggestion threshold on category + currency + status alone,
 * so that alone must not pull a listing in. Required:
 *  1. the want is an OPEN BUYER opportunity;
 *  2. the matcher's requirements↔offer criterion matched (a word of the want's
 *     requirements appears in the listing title);
 *  3. when both carry an amount, the matcher's budget criterion matched;
 *  4. the overall score reaches the suggestion threshold.
 */
export function fitsWant(listing: Listing, want: Want): boolean {
  if (want.category !== 'BUYER' || want.status !== 'OPEN') return false
  const { score, reasons } = scoreOpposites(want, listingOpportunity(listing))
  const matched = (key: string) => reasons.some(r => r.key === key && r.matched)
  if (!matched('reqOfferFit')) return false
  if (want.budgetCents != null && listing.priceCents != null && !matched('budgetAlign')) return false
  return score >= SUGGESTION_THRESHOLD
}

/** Listings that fit at least one want; the rest is dropped here and never stored. */
export function keepFitting(listings: Listing[], wants: Want[]): Listing[] {
  return listings.filter(l => wants.some(w => fitsWant(l, w)))
}

/** Listings not stored yet (by listing id, whatever the slug), capped per run. */
export function newListings(listings: Listing[], storedSources: Iterable<string | null>): Listing[] {
  const seen = new Set<string | null>()
  for (const source of storedSources) seen.add(harajListingId(source))
  const fresh: Listing[] = []
  for (const l of listings) {
    const id = harajListingId(l.url)
    if (!id || seen.has(id)) continue
    seen.add(id)
    fresh.push(l)
  }
  return fresh.slice(0, MAX_NEW_PER_RUN)
}
