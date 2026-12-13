import { NextRequest, NextResponse } from 'next/server'
import { db } from '@/lib/db'
import { requireUser, handleError, HttpError } from '@/lib/session'
import { connectorJson, connectorNotify } from '@/lib/connector-client'
import { publishRefresh } from '@/lib/events-bus'
import { getOrCreatePrefs } from '@/lib/prefs'
import { capturePrefixFor, sourceCapturedCounts } from '@/lib/connector-state'
import { z } from 'zod'
import { parseBody, requiredText, strictEnum, INVALID_BODY } from '@/lib/body'

/**
 * GET   /api/connections/[id]/sources — watched chats/groups for a connection.
 *       ?sync=1 asks the connector service to re-discover sources first
 *       (WhatsApp groups + chats / Telegram chats seen by the bot) and push
 *       them into NEXORA before returning the fresh list. The outcome is
 *       honest, not swallowed: the response carries { synced, count? , error? }
 *       and lastSyncAt only moves when the service sync actually landed.
 *       Without ?sync, D19 auto-sync applies: when the owner allows it and the
 *       stored list is stale (never synced or older than 10 minutes) a
 *       background re-discovery is kicked off fire-and-forget and the response
 *       carries syncTriggered so the UI re-reads once. "Sync chats" remains
 *       the explicit, immediate path.
 *       Every source row carries capturedCount — live captures attributed to
 *       that chat (originalRef "PROVIDER:<jid>:…"; seed rows never count).
 * PATCH /api/connections/[id]/sources — { sourceId, enabled?, mode? }.
 *       Persists the toggle and nudges the service to refresh its watched
 *       list so the change takes effect immediately.
 */
const MODES = ['ALL', 'MENTIONS', 'SUMMARY'] as const
const AUTO_SYNC_STALE_MS = 10 * 60 * 1000

const UpdateSource = z.object({
  sourceId: requiredText('sourceId is required'),
  enabled: z.boolean({ error: INVALID_BODY }).optional(),
  mode: strictEnum(MODES, 'mode must be ALL, MENTIONS or SUMMARY'),
})

async function ownedConnection(userId: string, id: string) {
  const connection = await db.integrationConnection.findUnique({ where: { id } })
  if (!connection || connection.ownerId !== userId) throw new HttpError(404, 'Connection not found')
  return connection
}

export async function GET(req: NextRequest, ctx: { params: Promise<{ id: string }> }) {
  try {
    const user = await requireUser(req)
    const { id } = await ctx.params
    const connection = await ownedConnection(user.id, id)

    let syncTriggered = false
    let sync: { synced: boolean; count?: number; error?: string } | undefined
    if (req.nextUrl.searchParams.get('sync') === '1') {
      // Honest round-trip: the outcome of the service call is reported to the
      // UI verbatim (no swallow) and lastSyncAt only moves on success.
      try {
        const res = await connectorJson<{ ok: boolean; count: number }>(`/sources/sync/${connection.id}`, { method: 'POST' }, 20000)
        sync = { synced: true, count: res.count }
        await db.integrationConnection.update({
          where: { id: connection.id },
          data: { lastSyncAt: new Date() },
        })
      } catch (e) {
        sync = { synced: false, error: e instanceof Error ? e.message : 'Sync failed' }
      }
    } else if (connection.status === 'CONNECTED') {
      // D19 auto-sync — the owner's preference (default on). The timestamp is
      // bumped optimistically at trigger time so an in-flight sync can't be
      // re-triggered on every read; a landed sync refreshes it again via the
      // events route, and the manual button always remains.
      const prefs = await getOrCreatePrefs(user.id)
      const stale =
        !connection.lastSyncAt ||
        Date.now() - new Date(connection.lastSyncAt).getTime() > AUTO_SYNC_STALE_MS
      if (prefs.autoSyncSources && stale) {
        connectorNotify(`/sources/sync/${connection.id}`, { method: 'POST' })
        await db.integrationConnection.update({
          where: { id: connection.id },
          data: { lastSyncAt: new Date() },
        })
        syncTriggered = true
      }
    }

    const [sources, capturedBySource] = await Promise.all([
      db.watchedSource.findMany({
        where: { connectionId: connection.id },
        orderBy: { name: 'asc' },
      }),
      sourceCapturedCounts(user.id),
    ])
    const prefix = capturePrefixFor(connection.provider)
    return NextResponse.json({
      sources: sources.map((s) => ({
        ...s,
        capturedCount: capturedBySource.get(`${prefix}:${s.externalId}`) ?? 0,
      })),
      ...(sync ? { sync } : {}),
      ...(syncTriggered ? { syncTriggered } : {}),
    })
  } catch (e) { return handleError(e, req) }
}

export async function PATCH(req: NextRequest, ctx: { params: Promise<{ id: string }> }) {
  try {
    const user = await requireUser(req)
    const { id } = await ctx.params
    const connection = await ownedConnection(user.id, id)

    const body = await parseBody(req, UpdateSource)
    const source = await db.watchedSource.findUnique({ where: { id: body.sourceId } })
    if (!source || source.connectionId !== connection.id) throw new HttpError(404, 'Source not found')

    const updated = await db.watchedSource.update({
      where: { id: source.id },
      data: {
        ...(body.enabled !== undefined ? { enabled: body.enabled } : {}),
        ...(body.mode ? { mode: body.mode } : {}),
      },
    })

    // Immediate effect: the connector service re-pulls the watched list.
    connectorNotify('/internal/refresh-sources', {
      method: 'POST',
      body: JSON.stringify({ connectionId: connection.id }),
    })

    publishRefresh(user.id, ['connections'])
    return NextResponse.json({ source: updated })
  } catch (e) { return handleError(e, req) }
}
