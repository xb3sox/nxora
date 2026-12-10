import { NextRequest, NextResponse } from 'next/server'
import { db } from '@/lib/db'
import { requireUser, handleError, HttpError } from '@/lib/session'
import { audit } from '@/lib/audit'
import { connectorJson, connectorHealthy } from '@/lib/connector-client'
import { ZOMBIE_RELINK_ERROR, capturePrefixFor, sourceCapturedCounts } from '@/lib/connector-state'

/**
 * GET /api/connections — the current partner's integration connections with
 * their watched sources, plus connector-service liveness for honest UI states
 * and the stats the health tiles need (all computed server-side, owner-scoped):
 *   stats.connections   — total channels for this partner
 *   stats.watchedSources— watched chats/groups across those channels
 *   stats.ingested24h   — LIVE captures that flowed through connector channels
 *                         in the last 24 hours (originalRef "WHATSAPP:…" /
 *                         "TELEGRAM:…"); seed rows ("wa:msg:…") never count
 *   stats.pipeline      — { pending, working }: captures still in NEW/PROCESSING
 *   serviceOnline       — honest liveness probe, never faked client-side
 *
 * Per-connection extras: runtimePresent + lastEventAt from one aggregate
 * service /status call, and a zombie reconciliation — a CONNECTED row whose
 * runtime is gone (the service restarted and lost its in-memory sockets) is
 * flipped to ERROR with a relink marker instead of silently dropping messages.
 */
export async function GET(req: NextRequest) {
  try {
    const user = await requireUser(req)
    const since24h = new Date(Date.now() - 24 * 60 * 60 * 1000)

    const [connections, serviceOnline, sourceCount, liveCaptured24h, pending, capturedBySource] = await Promise.all([
      db.integrationConnection.findMany({
        where: { ownerId: user.id },
        include: { sources: { orderBy: { name: 'asc' } } },
        orderBy: { createdAt: 'asc' },
      }),
      connectorHealthy(),
      db.watchedSource.count({ where: { connection: { ownerId: user.id } } }),
      // Live connector captures only — seed rows ("wa:msg:…") must not count.
      db.inboxItem.count({
        where: {
          ownerId: user.id,
          receivedAt: { gte: since24h },
          channel: { in: ['WHATSAPP', 'TELEGRAM', 'VOICE'] },
          OR: [
            { originalRef: { startsWith: 'WHATSAPP:' } },
            { originalRef: { startsWith: 'TELEGRAM:' } },
          ],
        },
      }),
      db.inboxItem.count({ where: { ownerId: user.id, status: { in: ['NEW', 'PROCESSING'] } } }),
      sourceCapturedCounts(user.id),
    ])

    // Runtime reconciliation: one aggregate /status call maps DB rows to live
    // connector runtimes. Only reconcile when the map was positively fetched —
    // a flapping service must not produce false zombies.
    let runtimeById = new Map<string, { status: string; lastEventAt: string | null }>()
    let runtimeKnown = false
    if (serviceOnline) {
      const agg = await connectorJson<{ runtimes: Array<{ connectionId: string; status: string; lastEventAt: string | null }> }>('/status')
        .catch(() => null)
      if (agg) {
        runtimeKnown = true
        runtimeById = new Map(agg.runtimes.map((r) => [r.connectionId, { status: r.status, lastEventAt: r.lastEventAt ?? null }]))
      }
    }
    if (runtimeKnown) {
      for (const c of connections) {
        if (c.status === 'CONNECTED' && !runtimeById.has(c.id)) {
          await db.integrationConnection.update({
            where: { id: c.id },
            data: { status: 'ERROR', lastError: ZOMBIE_RELINK_ERROR },
          })
          c.status = 'ERROR'
          c.lastError = ZOMBIE_RELINK_ERROR
        }
      }
    }

    const rows = connections.map((c) => ({
      ...c,
      runtimePresent: runtimeKnown ? runtimeById.has(c.id) : false,
      lastEventAt: runtimeById.get(c.id)?.lastEventAt ?? null,
      sources: c.sources.map((s) => ({
        ...s,
        capturedCount: capturedBySource.get(`${capturePrefixFor(c.provider)}:${s.externalId}`) ?? 0,
      })),
    }))

    return NextResponse.json({
      connections: rows,
      serviceOnline,
      stats: {
        connections: connections.length,
        watchedSources: sourceCount,
        ingested24h: liveCaptured24h,
        pipeline: { pending, working: pending > 0 },
      },
    })
  } catch (e) { return handleError(e, req) }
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
    if (provider === 'TELEGRAM_BOT' && !(typeof body?.token === 'string' && body.token.trim())) {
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
  } catch (e) { return handleError(e, req) }
}
