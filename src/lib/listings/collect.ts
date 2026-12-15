/**
 * Haraj listing collector — the polite fetch loop (D67). Network and clock
 * are injected, so the rules below are unit-tested without touching Haraj.
 *
 *  - robots.txt is fetched first, every run; if it cannot be read, or what
 *    comes back is not a robots.txt (an HTML page, garbage), the run ends
 *    without requesting anything else.
 *  - Only `/tags/<tag>/` pages are requested, one page per tag, at most
 *    MAX_TAGS_PER_RUN, each checked against robots.txt first.
 *  - One request at a time, MIN_REQUEST_DELAY_MS to MAX_REQUEST_DELAY_MS
 *    apart: the configured pause or the robots.txt `Crawl-delay`, whichever
 *    is longer. A `Crawl-delay` above the ceiling ends the run.
 *  - 403 / 429 / any 5xx / a bot challenge stops the whole run, and so do
 *    two failed requests in a row. Nothing is retried, redirects are not
 *    followed, and there is no evasion of any kind.
 */
import {
  HARAJ_ROBOTS_URL,
  MAX_REQUEST_DELAY_MS,
  MAX_TAGS_PER_RUN,
  MIN_REQUEST_DELAY_MS,
  isCollectableUrl,
  isPathAllowed,
  isRobotsTxt,
  looksLikeChallenge,
  parseListingPage,
  robotsCrawlDelayMs,
  tagPageUrl,
  type Listing,
} from '@/lib/listings/haraj'
import { harajListingId } from '@/lib/listings/haraj-url'

export interface FetchedPage { status: number; body: string }

export interface CollectDeps {
  /** One GET, no redirect following. Throws on network failure. */
  fetchText: (url: string) => Promise<FetchedPage>
  sleep: (ms: number) => Promise<void>
  log: (message: string) => void
  /** Requested pause between requests; clamped to [MIN_REQUEST_DELAY_MS, MAX_REQUEST_DELAY_MS]. */
  delayMs?: number
}

/** Largest response body read from Haraj; a larger one is a failed request. */
export const MAX_BODY_BYTES = 2 * 1024 * 1024
/** This many failed requests (network error, timeout, oversized body) in a row end the run. */
export const MAX_CONSECUTIVE_FAILURES = 2

/**
 * The pause between two requests for any configured value: a whole number of
 * milliseconds within [MIN_REQUEST_DELAY_MS, MAX_REQUEST_DELAY_MS]. Anything
 * that is not a number is the floor; anything too large — including values
 * that would overflow a timer and fire at once — is the ceiling.
 */
export function clampDelayMs(value: unknown): number {
  const ms = typeof value === 'number' ? value : typeof value === 'string' && value.trim() !== '' ? Number(value) : Number.NaN
  if (Number.isNaN(ms)) return MIN_REQUEST_DELAY_MS
  return Math.round(Math.min(MAX_REQUEST_DELAY_MS, Math.max(MIN_REQUEST_DELAY_MS, ms)))
}

/**
 * The text of a response, read chunk by chunk and given up as soon as it
 * passes `maxBytes` (the rest is never downloaded). Throws for a body over
 * the cap, declared by Content-Length or not.
 */
export async function readBodyCapped(response: Response, maxBytes = MAX_BODY_BYTES): Promise<string> {
  const tooLarge = () => new Error(`response body larger than ${maxBytes} bytes`)
  const declared = Number(response.headers.get('content-length'))
  if (Number.isFinite(declared) && declared > maxBytes) {
    await response.body?.cancel().catch(() => {})
    throw tooLarge()
  }
  if (!response.body) return ''
  const reader = response.body.getReader()
  const decoder = new TextDecoder()
  let text = ''
  let bytes = 0
  for (;;) {
    const { done, value } = await reader.read()
    if (done) break
    bytes += value.byteLength
    if (bytes > maxBytes) {
      await reader.cancel().catch(() => {})
      throw tooLarge()
    }
    text += decoder.decode(value, { stream: true })
  }
  return text + decoder.decode()
}

export interface CollectResult {
  listings: Listing[]
  pagesFetched: number
  tagsSkipped: number
  /** Why the run ended early, or null when every tag was handled. */
  stopped: string | null
}

export async function collectTagPages(tags: string[], deps: CollectDeps): Promise<CollectResult> {
  let delay = clampDelayMs(deps.delayMs)
  const result: CollectResult = { listings: [], pagesFetched: 0, tagsSkipped: 0, stopped: null }
  const stop = (why: string) => { result.stopped = why; deps.log(`stopping the run: ${why}`); return result }

  let robots: FetchedPage
  try {
    robots = await deps.fetchText(HARAJ_ROBOTS_URL)
  } catch (e) {
    return stop(`robots.txt could not be fetched (${e instanceof Error ? e.message : String(e)})`)
  }
  if (robots.status !== 200) return stop(`robots.txt answered HTTP ${robots.status}`)
  if (!isRobotsTxt(robots.body)) return stop('robots.txt answered with something that is not a robots.txt')
  const crawlDelay = robotsCrawlDelayMs(robots.body)
  if (crawlDelay !== null) {
    if (crawlDelay > MAX_REQUEST_DELAY_MS) return stop(`robots.txt asks for a Crawl-delay of ${crawlDelay} ms, above the ${MAX_REQUEST_DELAY_MS} ms this collector waits`)
    if (crawlDelay > delay) {
      delay = clampDelayMs(crawlDelay)
      deps.log(`robots.txt Crawl-delay: pausing ${delay} ms between requests`)
    }
  }

  const seen = new Set<string>()
  let failures = 0
  for (const tag of tags.slice(0, MAX_TAGS_PER_RUN)) {
    const url = tagPageUrl(tag)
    if (!isCollectableUrl(url) || !isPathAllowed(robots.body, new URL(url).pathname)) {
      result.tagsSkipped++
      deps.log(`skipped "${tag}": not a tag page or disallowed by robots.txt`)
      continue
    }
    await deps.sleep(delay)
    let page: FetchedPage
    try {
      page = await deps.fetchText(url)
    } catch (e) {
      result.tagsSkipped++
      deps.log(`skipped "${tag}": request failed (${e instanceof Error ? e.message : String(e)})`)
      if (++failures >= MAX_CONSECUTIVE_FAILURES) return stop(`${failures} requests in a row failed`)
      continue
    }
    failures = 0
    if (page.status === 403 || page.status === 429 || page.status >= 500) return stop(`HTTP ${page.status} on a tag page`)
    if (page.status !== 200) {
      result.tagsSkipped++
      deps.log(`skipped "${tag}": HTTP ${page.status}`)
      continue
    }
    const listings = parseListingPage(page.body)
    if (listings.length === 0 && looksLikeChallenge(page.body)) return stop('bot challenge on a tag page')
    result.pagesFetched++
    deps.log(`"${tag}": ${listings.length} listing(s) parsed`)
    for (const l of listings) {
      const id = harajListingId(l.url) ?? l.url
      if (seen.has(id)) continue
      seen.add(id)
      result.listings.push(l)
    }
  }
  return result
}
