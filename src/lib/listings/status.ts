/**
 * Haraj collector status (D71) — pure: no network, no database, no env read.
 *
 * Built from the `listing.collect` audit rows the collector already writes
 * (one per run that made requests, append-only, R3) and from whether
 * `HARAJ_COLLECT_TAGS` holds a usable tag. Only a boolean, timestamps and one
 * count leave here: never the tag list, the owner, or a stop reason.
 */
import { parseTags } from '@/lib/listings/haraj'

export interface CollectRunRow { createdAt: Date; meta: string | null }

export interface CollectorStatus {
  /** True when at least one usable tag is configured on the server. */
  enabled: boolean
  /** When the newest recorded run finished (ISO), or null when none exists. */
  lastRunAt: string | null
  /** New records the newest run stored; null when no run or the row has no count. */
  lastRunCreated: number | null
  /** When the newest run that stopped early finished (ISO), or null. */
  lastStoppedAt: string | null
}

function parseMeta(raw: string | null): Record<string, unknown> {
  try {
    const parsed: unknown = JSON.parse(raw || '{}')
    return typeof parsed === 'object' && parsed !== null ? (parsed as Record<string, unknown>) : {}
  } catch {
    return {}
  }
}

/** `runs` must be newest first. */
export function collectorStatus(tagsEnv: string | undefined | null, runs: CollectRunRow[]): CollectorStatus {
  const last = runs[0] ?? null
  const created = last ? parseMeta(last.meta).created : null
  const stopped = runs.find(r => {
    const why = parseMeta(r.meta).stopped
    return typeof why === 'string' && why.trim() !== ''
  })
  return {
    enabled: parseTags(tagsEnv).length > 0,
    lastRunAt: last ? last.createdAt.toISOString() : null,
    lastRunCreated: typeof created === 'number' && Number.isInteger(created) && created >= 0 ? created : null,
    lastStoppedAt: stopped ? stopped.createdAt.toISOString() : null,
  }
}
