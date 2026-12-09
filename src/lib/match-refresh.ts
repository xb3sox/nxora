import type { NextRequest } from 'next/server'
import { recomputeMatchesForPartners } from '@/lib/match-service'
import { recordMcError } from '@/lib/error-track'

/**
 * Refresh stored match suggestions after an opportunity write — never fatal (D60).
 *
 * By the time this runs the opportunity write has committed. Suggestions are
 * derived data: if the recompute fails (e.g. a match decision lands between
 * its read and its write → unique-constraint P2002), answering 500 would
 * report a failure for a write that succeeded and invite a retry that creates
 * a duplicate. The failure is logged and recorded for Mission Control; the
 * next opportunity write recomputes, and GET /api/matches computes on read.
 */
export async function refreshMatchesAfterWrite(req: NextRequest): Promise<void> {
  try {
    await recomputeMatchesForPartners()
  } catch (e) {
    console.error('[nexora:matches] recompute failed after a committed write', e)
    void recordMcError({
      kind: 'API',
      path: req.nextUrl?.pathname ?? 'api:unknown',
      message: `match recompute failed (request succeeded): ${e instanceof Error ? `${e.name}: ${e.message}` : String(e)}`,
      method: req.method,
    }).catch(() => {})
  }
}
