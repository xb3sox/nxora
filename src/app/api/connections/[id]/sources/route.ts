import { NextRequest, NextResponse } from 'next/server'
import { db } from '@/lib/db'
import { requireUser, handleError, HttpError } from '@/lib/session'
import { connectorJson, connectorNotify } from '@/lib/connector-client'

/**
 * GET   /api/connections/[id]/sources — watched chats/groups for a connection.
 *       ?sync=1 asks the connector service to re-discover sources first
 *       (WhatsApp groups + chats / Telegram chats seen by the bot) and push
 *       them into NEXORA before returning the fresh list.
 * PATCH /api/connections/[id]/sources — { sourceId, enabled?, mode? }.
 *       Persists the toggle and nudges the service to refresh its watched
 *       list so the change takes effect immediately.
 */
const MODES = ['ALL', 'MENTIONS', 'SUMMARY'] as const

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

    if (req.nextUrl.searchParams.get('sync') === '1') {
      try {
        await connectorJson(`/sources/sync/${connection.id}`, { method: 'POST' }, 20000)
        await db.integrationConnection.update({
          where: { id: connection.id },
          data: { lastSyncAt: new Date() },
        })
      } catch {
        // Sync is best-effort: return what NEXORA has on record.
      }
    }

    const sources = await db.watchedSource.findMany({
      where: { connectionId: connection.id },
      orderBy: { name: 'asc' },
    })
    return NextResponse.json({ sources })
  } catch (e) { return handleError(e) }
}

export async function PATCH(req: NextRequest, ctx: { params: Promise<{ id: string }> }) {
  try {
    const user = await requireUser(req)
    const { id } = await ctx.params
    const connection = await ownedConnection(user.id, id)

    const body = await req.json().catch(() => null)
    if (!body?.sourceId) throw new HttpError(400, 'sourceId is required')
    const source = await db.watchedSource.findUnique({ where: { id: body.sourceId } })
    if (!source || source.connectionId !== connection.id) throw new HttpError(404, 'Source not found')

    const mode = body.mode as (typeof MODES)[number] | undefined
    if (mode !== undefined && !MODES.includes(mode)) {
      throw new HttpError(400, 'mode must be ALL, MENTIONS or SUMMARY')
    }

    const updated = await db.watchedSource.update({
      where: { id: source.id },
      data: {
        ...(typeof body.enabled === 'boolean' ? { enabled: body.enabled } : {}),
        ...(mode ? { mode } : {}),
      },
    })

    // Immediate effect: the connector service re-pulls the watched list.
    connectorNotify('/internal/refresh-sources', {
      method: 'POST',
      body: JSON.stringify({ connectionId: connection.id }),
    })

    return NextResponse.json({ source: updated })
  } catch (e) { return handleError(e) }
}
