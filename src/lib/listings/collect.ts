/**
 * Haraj listing collector — the polite fetch loop (D67). Network and clock
 * are injected, so the rules below are unit-tested without touching Haraj.
 *
 *  - robots.txt is fetched first, every run; if it cannot be read the run
 *    ends without requesting anything else.
 *  - Only `/tags/<tag>/` pages are requested, one page per tag, at most
 *    MAX_TAGS_PER_RUN, each checked against robots.txt first.
 *  - One request at a time, never less than MIN_REQUEST_DELAY_MS apart.
 *  - 403 / 429 / a bot challenge stops the whole run. Nothing is retried,
 *    redirects are not followed, and there is no evasion of any kind.
 */
import {
  HARAJ_ROBOTS_URL,
  MAX_TAGS_PER_RUN,
  MIN_REQUEST_DELAY_MS,
  isCollectableUrl,
  isPathAllowed,
  looksLikeChallenge,
  parseListingPage,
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
  /** Requested pause between requests; values below the floor are raised to it. */
  delayMs?: number
}

export interface CollectResult {
  listings: Listing[]
  pagesFetched: number
  tagsSkipped: number
  /** Why the run ended early, or null when every tag was handled. */
  stopped: string | null
}

export async function collectTagPages(tags: string[], deps: CollectDeps): Promise<CollectResult> {
  const delay = Math.max(MIN_REQUEST_DELAY_MS, Number.isFinite(deps.delayMs) ? Number(deps.delayMs) : 0)
  const result: CollectResult = { listings: [], pagesFetched: 0, tagsSkipped: 0, stopped: null }
  const stop = (why: string) => { result.stopped = why; deps.log(`stopping the run: ${why}`); return result }

  let robots: FetchedPage
  try {
    robots = await deps.fetchText(HARAJ_ROBOTS_URL)
  } catch (e) {
    return stop(`robots.txt could not be fetched (${e instanceof Error ? e.message : String(e)})`)
  }
  if (robots.status !== 200) return stop(`robots.txt answered HTTP ${robots.status}`)

  const seen = new Set<string>()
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
      continue
    }
    if (page.status === 403 || page.status === 429) return stop(`HTTP ${page.status} on a tag page`)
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
