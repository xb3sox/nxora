import { NextRequest, NextResponse } from 'next/server'
import { db } from '@/lib/db'
import { handleError, clientIp, jsonError } from '@/lib/session'
import { consumeRateLimit, RATE_LIMITS } from '@/lib/rate-limit'
import { assertInternalToken, connectorNotify } from '@/lib/connector-client'
import { getOrCreatePrefs, safeWatchMode } from '@/lib/prefs'

/**
 * POST /api/connections/events — service-to-NEXORA callbacks (internal token
 * only). The connector mini-service reports connection status transitions,
 * discovered sources and per-source message activity here; NEXORA owns the
 * database, the service stays stateless.
 *
 * Body:
 *   { type: 'status',  connectionId, status, phone?, accountName?, lastError? }
 *   { type: 'sources', connectionId, sources: [{ externalId, name, type, lastMessageAt? }] }
 *   { type: 'source-message', connectionId, externalId, lastMessageAt? }
 *
 * Contract: an unknown connectionId (row deleted while the service still held
 * it in memory) answers 410 Gone — NOT 404 — so the service can treat it as a
 * definitive "drop this runtime" signal instead of a transient miss.
 */
type SourcePayload = { externalId?: string; name?: string; type?: string; lastMessageAt?: string }

export async function POST(req: NextRequest) {
  try {
    // Internal-token endpoint (D20): per-IP bound so the token cannot be
    // hammered unauthenticated, generous because the connector polls in
    // steady state and shares an egress IP with voice/image ingestion.
    const rl = await consumeRateLimit(`events:${clientIp(req)}`, RATE_LIMITS.webhook)
    if (!rl.ok) return jsonError(429, 'Too many requests — slow down.', rl.retryAfterSec)
    assertInternalToken(req)
    const body = await req.json().catch(() => null)
    const connectionId: string | undefined = body?.connectionId
    if (!connectionId) return NextResponse.json({ ok: false, error: 'connectionId required' }, { status: 400 })
    const connection = await db.integrationConnection.findUnique({ where: { id: connectionId } })
    if (!connection) {
      return NextResponse.json(
        { ok: false, error: 'This connection no longer exists in NEXORA — drop the runtime and stop reporting events for it.' },
        { status: 410 }
      )
    }

    if (body.type === 'status') {
      const status = String(body.status ?? '')
      const allowed = ['DISCONNECTED', 'LINKING', 'CONNECTED', 'ERROR']
      if (!allowed.includes(status)) {
        return NextResponse.json({ ok: false, error: 'invalid status' }, { status: 400 })
      }
      await db.integrationConnection.update({
        where: { id: connection.id },
        data: {
          status,
          ...(body.phone !== undefined ? { phone: body.phone ?? null } : {}),
          ...(body.accountName !== undefined ? { accountName: body.accountName ?? null } : {}),
          ...(body.lastError !== undefined ? { lastError: body.lastError ?? null } : {}),
          ...(status === 'CONNECTED' ? { connectedAt: connection.connectedAt ?? new Date() } : {}),
        },
      })
      // D19 — a freshly linked channel starts working on its own: chats and
      // groups are discovered in the background without a manual "Sync chats".
      if (status === 'CONNECTED') {
        connectorNotify(`/sources/sync/${connection.id}`, { method: 'POST' })
      }
      return NextResponse.json({ ok: true })
    }

    if (body.type === 'sources') {
      const list = Array.isArray(body.sources) ? (body.sources as SourcePayload[]) : []
      if (list.length > 0) {
        // Newly discovered chats start in the owner's default watch mode (D19);
        // re-discovered rows keep the user's enabled/mode decisions.
        const prefs = await getOrCreatePrefs(connection.ownerId)
        const defaultMode = safeWatchMode(prefs.defaultWatchMode)
        for (const s of list) {
          if (!s.externalId || !s.name) continue
          const type = s.type === 'DM' ? 'DM' : 'GROUP'
          await db.watchedSource.upsert({
            where: { connectionId_externalId: { connectionId: connection.id, externalId: s.externalId } },
            update: { name: s.name, type, ...(s.lastMessageAt ? { lastMessageAt: new Date(s.lastMessageAt) } : {}) },
            create: {
              connectionId: connection.id,
              externalId: s.externalId,
              name: s.name,
              type,
              mode: defaultMode,
              ...(s.lastMessageAt ? { lastMessageAt: new Date(s.lastMessageAt) } : {}),
            },
          })
        }
        // A landed sync is the honest lastSyncAt — beats the optimistic bump
        // the auto-trigger writes when it fires the background discovery.
        await db.integrationConnection.update({
          where: { id: connection.id },
          data: { lastSyncAt: new Date() },
        })
      }
      return NextResponse.json({ ok: true, count: list.length })
    }

    if (body.type === 'source-message') {
      if (!body.externalId) return NextResponse.json({ ok: false, error: 'externalId required' }, { status: 400 })
      await db.watchedSource.updateMany({
        where: { connectionId: connection.id, externalId: String(body.externalId) },
        data: { lastMessageAt: body.lastMessageAt ? new Date(body.lastMessageAt) : new Date() },
      })
      return NextResponse.json({ ok: true })
    }

    return NextResponse.json({ ok: false, error: 'unknown event type' }, { status: 400 })
  } catch (e) { return handleError(e) }
}
