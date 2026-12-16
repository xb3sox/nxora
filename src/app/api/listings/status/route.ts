import { NextRequest, NextResponse } from 'next/server'
import { db } from '@/lib/db'
import { requireUser, handleError } from '@/lib/session'
import { LISTING_COLLECT_ACTION } from '@/lib/listings/store'
import { collectorStatus } from '@/lib/listings/status'

/** Runs looked at for "last stopped on an error". */
const RUNS_READ = 50

/**
 * GET /api/listings/status — read-only Haraj collector status (D71) for the
 * Settings card: `{ enabled, lastRunAt, lastRunCreated, lastStoppedAt }`.
 * Any signed-in partner may read it: what the collector stores is SHARED, and
 * only a boolean, two timestamps and one count are returned — never the tag
 * list, the owner email, the stop reason or any other audit meta.
 */
export async function GET(req: NextRequest) {
  try {
    await requireUser(req)
    const runs = await db.auditLog.findMany({
      where: { action: LISTING_COLLECT_ACTION },
      orderBy: { createdAt: 'desc' },
      take: RUNS_READ,
      select: { createdAt: true, meta: true },
    })
    return NextResponse.json(collectorStatus(process.env.HARAJ_COLLECT_TAGS, runs))
  } catch (e) { return handleError(e, req) }
}
