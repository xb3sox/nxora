import { EventEmitter } from 'events'
import { createHmac, timingSafeEqual } from 'crypto'
import { internalServiceToken } from '@/lib/session'

/**
 * Refresh event bus (register #10 — the SSE refresh orchestrator).
 *
 * Problem: the app shell refreshed by polling — 3s inbox, 20s connections,
 * 30s notification bell — so every client hammered the API on a timer whether
 * or not anything changed, and live events (a WhatsApp capture landing, a
 * task completed by the other partner) still waited for the next tick.
 *
 * Design: mutations publish named resource changes to an in-process bus;
 * `GET /api/events` (SSE) subscribes per user and forwards them as
 * `changed` events. Clients keep ONE EventSource (the shell mounts it) and
 * views refetch their resource when it changes — plus a slow safety poll so
 * a failed stream degrades to the old behavior, only slower.
 *
 * Scope: single-instance by design (same as the rest of the runtime —
 * M5/M4 accepted at SQLite two-partner scale). The bus is cached on
 * globalThis so Next dev hot-reloads keep a single emitter per process.
 *
 * Events carry NO user data — only resource names — so a leaked stream
 * reveals change timing at worst, never content.
 */

/** Resources views refetch on. Keep in sync with the client hook. */
export type RefreshResource =
  | 'inbox'
  | 'tasks'
  | 'connections'
  | 'opportunities'
  | 'contacts'
  | 'deals'
  /** The notification bell (captures + overdue + ops errors). */
  | 'notifications'

export interface RefreshEvent {
  /** Whose data changed: a userId, or '*' for shared-record broadcasts. */
  userId: string
  resources: RefreshResource[]
  ts: number
}

const BUS_KEY = '__nexora_refresh_bus__' as const

function bus(): EventEmitter {
  const g = globalThis as unknown as { [BUS_KEY]?: EventEmitter }
  if (!g[BUS_KEY]) {
    const e = new EventEmitter()
    e.setMaxListeners(200) // one listener per open SSE stream
    g[BUS_KEY] = e
  }
  return g[BUS_KEY]
}

/** Publish a change. `userId` scopes delivery; '*' reaches every open stream
 *  (used for shared records — visibility is recomputed per refetch, the event
 *  itself carries no data). Fire-and-forget: never throws into a mutation. */
export function publishRefresh(userId: string, resources: RefreshResource[]): void {
  try {
    bus().emit('refresh', { userId, resources, ts: Date.now() } satisfies RefreshEvent)
  } catch {
    /* never let a publish break the mutation that triggered it */
  }
}

export type Unsubscribe = () => void

/** Subscribe a user's stream. Receives events addressed to them or to '*'. */
export function subscribeRefresh(userId: string, cb: (resources: RefreshEvent['resources']) => void): Unsubscribe {
  const listener = (ev: RefreshEvent) => {
    if (ev.userId === userId || ev.userId === '*') cb(ev.resources)
  }
  bus().on('refresh', listener)
  return () => bus().off('refresh', listener)
}

/* =====================================================================
   SSE stream tickets — same shape as the connector socket tickets (D29),
   domain-separated so one can never be mistaken for the other.
 *
 * Why: EventSource cannot send headers, and embedded contexts (the preview
 * iframe) may block cookies. The client POSTs the session-authenticated
 * ticket endpoint (fetch — cookie or x-nexora-session header), then opens
 * the stream with `?ticket=`. Tickets are short-lived and carry no data
 * access themselves — the stream only emits resource names.
   ===================================================================== */

export const SSE_TICKET_TTL_MS = 5 * 60 * 1000

function sseTicketKey(): Buffer {
  return createHmac('sha256', internalServiceToken()).update('nexora-sse-ticket-v1').digest()
}

export function issueSseTicket(userId: string): string {
  const payload = { v: 1, uid: userId, exp: Date.now() + SSE_TICKET_TTL_MS }
  const body = Buffer.from(JSON.stringify(payload)).toString('base64url')
  return `v1.${body}.${createHmac('sha256', sseTicketKey()).update(body).digest('base64url')}`
}

export function verifySseTicket(ticket: string): string | null {
  const parts = ticket.split('.')
  if (parts.length !== 3 || parts[0] !== 'v1' || !parts[1] || !parts[2]) return null
  let payload: { v: number; uid: string; exp: number }
  try {
    payload = JSON.parse(Buffer.from(parts[1], 'base64url').toString('utf8'))
  } catch {
    return null
  }
  if (payload.v !== 1 || typeof payload.uid !== 'string' || typeof payload.exp !== 'number') return null
  const expected = createHmac('sha256', sseTicketKey()).update(parts[1]).digest('base64url')
  const given = Buffer.from(parts[2])
  const want = Buffer.from(expected)
  if (given.length !== want.length || !timingSafeEqual(given, want)) return null
  if (Date.now() >= payload.exp) return null
  return payload.uid
}
