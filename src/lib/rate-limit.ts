import { db } from '@/lib/db'

/**
 * Persistent fixed-window rate limiting (D20).
 *
 * Counters live in the SQLite `RateLimitBucket` table, so limits survive
 * restarts (the previous sign-in limiter was per-process memory). One atomic
 * `INSERT ... ON CONFLICT DO UPDATE ... RETURNING` statement consumes a slot:
 * no read-modify-write race, even under the polling shell.
 *
 * The limiter is a protection layer, NOT the auth boundary — on a database
 * error it fails open (logs once) so an infra hiccup cannot take the app down.
 */

export interface RateLimitResult {
  ok: boolean
  /** Seconds until the window resets (0 when the request was allowed). */
  retryAfterSec: number
  /** Slots left in the current window (never negative). */
  remaining: number
}

export interface RateLimitOptions {
  limit: number
  windowSec: number
}

/** Track "db broken" for fail-open without log spam. */
let warnedDbFailure = false

function toMs(d: unknown): number {
  if (d instanceof Date) return d.getTime()
  return new Date(d as string | number).getTime()
}

/**
 * Consume one slot from the fixed-window bucket `key`.
 * Window semantics: first hit opens `windowSec`; hits inside the window
 * increment; a hit after `resetAt` re-opens a fresh window at count 1.
 */
export async function consumeRateLimit(
  key: string,
  { limit, windowSec }: RateLimitOptions
): Promise<RateLimitResult> {
  const now = new Date()
  const resetAt = new Date(now.getTime() + windowSec * 1000)
  try {
    const rows = await db.$queryRaw<{ count: number; resetAt: unknown }[]>`
      INSERT INTO RateLimitBucket ("key", count, resetAt, updatedAt)
      VALUES (${key}, 1, ${resetAt}, ${now})
      ON CONFLICT("key") DO UPDATE SET
        count = CASE WHEN "RateLimitBucket"."resetAt" <= ${now} THEN 1 ELSE "RateLimitBucket"."count" + 1 END,
        resetAt = CASE WHEN "RateLimitBucket"."resetAt" <= ${now} THEN ${resetAt} ELSE "RateLimitBucket"."resetAt" END,
        updatedAt = ${now}
      RETURNING count, resetAt
    `
    const count = rows[0]?.count ?? 1
    const resetMs = toMs(rows[0]?.resetAt ?? resetAt)
    if (count > limit) {
      return {
        ok: false,
        retryAfterSec: Math.max(1, Math.ceil((resetMs - now.getTime()) / 1000)),
        remaining: 0,
      }
    }
    // Opportunistic ~1% sweep of buckets idle for >24h (keeps the table tiny).
    if (Math.random() < 0.01) {
      const cutoff = new Date(now.getTime() - 24 * 60 * 60 * 1000)
      void db.rateLimitBucket.deleteMany({ where: { resetAt: { lt: cutoff } } }).catch(() => {})
    }
    return { ok: true, retryAfterSec: 0, remaining: Math.max(0, limit - count) }
  } catch (e) {
    // Fail open — the limiter must never be the reason the app is down.
    if (!warnedDbFailure) {
      warnedDbFailure = true
      console.error('[nexora:rate-limit] DB failure — failing open until recovery:', e)
    }
    return { ok: true, retryAfterSec: 0, remaining: limit }
  }
}

/** Named budgets used across the API surface (single source of truth). */
export const RATE_LIMITS = {
  /** Sign-in attempts per IP (code guessing). */
  signIn: { limit: 10, windowSec: 5 * 60 },
  /** Authenticated API requests per user. Polling steady-state is ~30/min,
   * so this is ~10x headroom — only abuse trips it. */
  api: { limit: 300, windowSec: 60 },
  /** Anonymous per-IP reads (roster, health). */
  anon: { limit: 120, windowSec: 60 },
  /** External automation webhook (n8n / Zapier / Make — shared egress IPs,
   * so generous but bounded). */
  webhook: { limit: 600, windowSec: 60 },
} as const
