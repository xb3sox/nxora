import { NextRequest, NextResponse } from 'next/server'
import { randomBytes } from 'crypto'
import { db } from '@/lib/db'
import { handleError, clientIp, jsonError } from '@/lib/session'
import { consumeRateLimit, RATE_LIMITS } from '@/lib/rate-limit'
import { assertInternalToken } from '@/lib/connector-client'

/**
 * GET /api/connections/watched?connectionId=… — internal endpoint for the
 * connector mini-service (internal token only). Returns the owner identity,
 * the per-owner ingestion token (lazily provisioned) and the enabled watched
 * sources the service should bridge into the pipeline. Called when a
 * connection starts, when sources change, and on the service's periodic
 * refresh.
 *
 * Contract: an unknown connectionId answers 410 Gone (same contract as
 * /api/connections/events) so the service drops the dead runtime instead of
 * retrying against a deleted row.
 */
export async function GET(req: NextRequest) {
  try {
    // Internal-token endpoint (D20): per-IP bound, generous for steady-state
    // polling — same budget family as /api/connections/events.
    const rl = await consumeRateLimit(`watched:${clientIp(req)}`, RATE_LIMITS.webhook)
    if (!rl.ok) return jsonError(429, 'Too many requests — slow down.', rl.retryAfterSec)
    assertInternalToken(req)
    const connectionId = req.nextUrl.searchParams.get('connectionId')
    if (!connectionId) return NextResponse.json({ error: 'connectionId required' }, { status: 400 })

    const connection = await db.integrationConnection.findUnique({
      where: { id: connectionId },
      include: { owner: { select: { id: true, name: true, webhookToken: true } } },
    })
    if (!connection) {
      return NextResponse.json(
        { error: 'This connection no longer exists in NEXORA — drop the runtime and stop refreshing its watched list.' },
        { status: 410 }
      )
    }

    let webhookToken = connection.owner.webhookToken
    if (!webhookToken) {
      webhookToken = `nxt_${randomBytes(24).toString('hex')}`
      await db.user.update({ where: { id: connection.owner.id }, data: { webhookToken } })
    }

    const sources = await db.watchedSource.findMany({
      where: { connectionId: connection.id, enabled: true },
      select: { externalId: true, name: true, type: true, mode: true },
    })

    return NextResponse.json({
      connectionId: connection.id,
      provider: connection.provider,
      status: connection.status,
      owner: { id: connection.owner.id, name: connection.owner.name },
      webhookToken,
      sources,
    })
  } catch (e) { return handleError(e, req) }
}
