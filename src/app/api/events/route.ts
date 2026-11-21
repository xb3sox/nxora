import { NextRequest } from 'next/server'
import { getSessionUser } from '@/lib/session'
import { subscribeRefresh, verifySseTicket } from '@/lib/events-bus'

/**
 * GET /api/events — the refresh stream (register #10).
 *
 * Server-sent events; one connection per client (the app shell mounts it).
 * Auth: session cookie first (same-origin EventSource sends cookies), then a
 * short-lived `?ticket=` from POST /api/events/ticket for embedded contexts
 * that block cookies. Emits:
 *   - `hello`  on connect (client treats it as "refetch everything" catch-up)
 *   - `changed` {resources:[...]} when a mutation touches a subscribed resource
 *   - a `: hb` comment every 20s to keep proxies from idling the stream out
 * Events carry resource names only — never user data.
 *
 * Not rate-limit-metered per event (requireUser's budget is per-request and
 * one stream is one request for its lifetime); the ticket endpoint is.
 */
export const dynamic = 'force-dynamic'

const HEARTBEAT_MS = 20_000

export async function GET(req: NextRequest) {
  const user = await getSessionUser(req).catch(() => null)
  const userId = user?.id ?? verifySseTicket(req.nextUrl.searchParams.get('ticket') ?? '')
  if (!userId) {
    return new Response('Authentication required', { status: 401 })
  }

  const encoder = new TextEncoder()
  let unsubscribe: (() => void) | null = null
  let heartbeat: ReturnType<typeof setInterval> | null = null

  const stream = new ReadableStream<Uint8Array>({
    start(controller) {
      const send = (payload: string) => {
        try {
          controller.enqueue(encoder.encode(payload))
        } catch {
          /* stream already closed — cleanup handles the rest */
        }
      }
      // Catch-up signal: anything missed while disconnected is made whole by
      // one refetch pass, so the client never needs event replay.
      send(`event: hello\ndata: {}\n\n`)
      unsubscribe = subscribeRefresh(userId, (resources) => {
        const list = JSON.stringify({ resources })
        send(`event: changed\ndata: ${list}\n\n`)
      })
      heartbeat = setInterval(() => send(`: hb\n\n`), HEARTBEAT_MS)
      // Client disconnects (tab close, sleep, sign-out) surface as abort.
      req.signal.addEventListener('abort', () => {
        if (heartbeat) clearInterval(heartbeat)
        unsubscribe?.()
        try {
          controller.close()
        } catch {
          /* already closed */
        }
      })
    },
    cancel() {
      if (heartbeat) clearInterval(heartbeat)
      unsubscribe?.()
    },
  })

  return new Response(stream, {
    headers: {
      'Content-Type': 'text/event-stream; charset=utf-8',
      'Cache-Control': 'no-cache, no-transform',
      Connection: 'keep-alive',
      // Tell any buffering proxy (Caddy in front of the sandbox) to flush.
      'X-Accel-Buffering': 'no',
    },
  })
}
