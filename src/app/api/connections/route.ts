import { NextRequest, NextResponse } from 'next/server'
import { db } from '@/lib/db'
import { requireUser, handleError, HttpError } from '@/lib/session'
import { audit } from '@/lib/audit'
import { connectorJson, connectorHealthy } from '@/lib/connector-client'

/**
 * GET /api/connections — the current partner's integration connections with
 * their watched sources, plus connector-service liveness for honest UI states
 * and the stats the health tiles need (all computed server-side, owner-scoped):
 *   stats.connections   — total channels for this partner
 *   stats.watchedSources— watched chats/groups across those channels
 *   stats.ingested24h   — captures that flowed through connector channels
 *                         (WhatsApp / Telegram / voice) in the last 24 hours
 *   stats.pipeline      — { pending, working }: captures still in NEW/PROCESSING
 *   serviceOnline       — honest liveness probe, never faked client-side
 */
export async function GET(req: NextRequest) {
  try {
    const user = await requireUser(req)
    const since24h = new Date(Date.now() - 24 * 60 * 60 * 1000)

    const [connections, serviceOnline, sourceCount, ingested24h, pending] = await Promise.all([
      db.integrationConnection.findMany({
        where: { ownerId: user.id },
        include: { sources: { orderBy: { name: 'asc' } } },
        orderBy: { createdAt: 'asc' },
      }),
      connectorHealthy(),
      db.watchedSource.count({ where: { connection: { ownerId: user.id } } }),
      db.inboxItem.count({
        where: { ownerId: user.id, receivedAt: { gte: since24h }, channel: { in: ['WHATSAPP', 'TELEGRAM', 'VOICE'] } },
      }),
      db.inboxItem.count({ where: { ownerId: user.id, status: { in: ['NEW', 'PROCESSING'] } } }),
    ])

    return NextResponse.json({
      connections,
      serviceOnline,
      stats: {
        connections: connections.length,
        watchedSources: sourceCount,
        ingested24h,
        pipeline: { pending, working: pending > 0 },
      },
    })
  } catch (e) { return handleError(e) }
}

const PROVIDERS = ['WHATSAPP', 'TELEGRAM_BOT'] as const

/**
 * POST /api/connections — start linking a channel.
 * Body: { provider: 'WHATSAPP' } or { provider: 'TELEGRAM_BOT', token?: string }.
 * Creates (or reuses) the connection row in LINKING state and asks the
 * connector service to start the link flow (WhatsApp QR / Telegram bot
 * validation). The service reports progress via /api/connections/events.
 */
export async function POST(req: NextRequest) {
  try {
    const user = await requireUser(req)
    const body = await req.json().catch(() => null)
    const provider = body?.provider as (typeof PROVIDERS)[number] | undefined
    if (!provider || !PROVIDERS.includes(provider)) {
      throw new HttpError(400, 'provider must be WHATSAPP or TELEGRAM_BOT')
    }
    if (provider === 'TELEGRAM_BOT' && !body?.token?.trim()) {
      throw new HttpError(400, 'token is required for Telegram (paste the BotFather token)')
    }

    const existing = await db.integrationConnection.findFirst({
      where: { ownerId: user.id, provider },
    })
    if (existing && existing.status === 'CONNECTED') {
      throw new HttpError(409, 'This channel is already connected')
    }

    // Reuse a stale row for the same provider; otherwise create a fresh one.
    const connection = existing
      ? await db.integrationConnection.update({
          where: { id: existing.id },
          data: { status: 'LINKING', lastError: null },
        })
      : await db.integrationConnection.create({
          data: { ownerId: user.id, provider, status: 'LINKING' },
        })

    if (provider === 'WHATSAPP') {
      await connectorJson(`/connect/whatsapp`, {
        method: 'POST',
        body: JSON.stringify({ connectionId: connection.id }),
      })
    } else {
      await connectorJson(`/connect/telegram`, {
        method: 'POST',
        body: JSON.stringify({ connectionId: connection.id, token: body.token.trim() }),
      })
    }

    await audit(user.id, 'connections.link', 'IntegrationConnection', connection.id, { provider })
    return NextResponse.json({ connection }, { status: 201 })
  } catch (e) { return handleError(e) }
}
