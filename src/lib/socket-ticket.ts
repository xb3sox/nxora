import { createHmac, randomUUID, timingSafeEqual } from 'crypto'
import { internalServiceToken } from '@/lib/session'

/**
 * Socket-room tickets (register #8) — bind connector-service room joins to an
 * authenticated NEXORA API call.
 *
 * Problem: the connector's socket.io rooms carry WhatsApp QR link credentials
 * and live chat activity. Anyone who could reach the socket could subscribe to
 * ANY connectionId — CORS limits browsers by origin, but any same-origin app
 * session could still join every room. A QR code is a link credential: leaking
 * it lets an attacker link the victim's WhatsApp to their own device.
 *
 * Design: before joining a room the client calls the session-authenticated
 * endpoint `POST /api/connections/:id/socket-ticket`. NEXORA checks ownership
 * and returns a short-lived (2 min), single-use, HMAC-signed ticket bound to
 * (connectionId, userId, expiry, nonce). The connector verifies it statelessly
 * using the same shared secret — no round-trip to NEXORA per join.
 *
 * Key derivation: both services already share NEXT_INTERNAL_SERVICE_TOKEN
 * (fail-closed in production). The ticket key is a domain-separated digest of
 * that token, so the raw token is never used as a signing key directly and a
 * ticket can never be mistaken for (or forged from) the internal token itself.
 */

export const TICKET_TTL_MS = 2 * 60 * 1000

function ticketKey(): Buffer {
  return createHmac('sha256', internalServiceToken()).update('connector-socket-ticket-v1').digest()
}

export interface SocketTicketPayload {
  v: 1
  /** connectionId (room) this ticket may join. */
  cid: string
  /** userId the ticket was issued to (audit trail; connector logs it). */
  uid: string
  /** Expiry, epoch ms. */
  exp: number
  /** Single-use nonce — the connector rejects replays. */
  jti: string
}

function sign(body: string): string {
  return createHmac('sha256', ticketKey()).update(body).digest('base64url')
}

/** Issue a ticket for a verified owner. Server-side only (never import client-side). */
export function issueSocketTicket(connectionId: string, userId: string): { ticket: string; expiresAt: string } {
  const payload: SocketTicketPayload = {
    v: 1,
    cid: connectionId,
    uid: userId,
    exp: Date.now() + TICKET_TTL_MS,
    jti: randomUUID(),
  }
  const body = Buffer.from(JSON.stringify(payload)).toString('base64url')
  return {
    ticket: `v1.${body}.${sign(body)}`,
    expiresAt: new Date(payload.exp).toISOString(),
  }
}

export type TicketCheck =
  | { ok: true; payload: SocketTicketPayload }
  | { ok: false; reason: 'malformed' | 'bad-signature' | 'expired' | 'wrong-room' }

/** Verify a ticket. `expectedConnectionId` pins the ticket to the room being
 *  joined (a ticket for connection A can never join connection B's room). */
export function verifySocketTicket(ticket: unknown, expectedConnectionId: string): TicketCheck {
  if (typeof ticket !== 'string') return { ok: false, reason: 'malformed' }
  const parts = ticket.split('.')
  if (parts.length !== 3 || parts[0] !== 'v1' || !parts[1] || !parts[2]) return { ok: false, reason: 'malformed' }
  let payload: SocketTicketPayload
  try {
    payload = JSON.parse(Buffer.from(parts[1], 'base64url').toString('utf8')) as SocketTicketPayload
  } catch {
    return { ok: false, reason: 'malformed' }
  }
  if (payload.v !== 1 || typeof payload.cid !== 'string' || typeof payload.uid !== 'string' || typeof payload.jti !== 'string' || typeof payload.exp !== 'number') {
    return { ok: false, reason: 'malformed' }
  }
  // Constant-time signature compare (length-checked first — timingSafeEqual
  // throws on mismatched lengths).
  const expected = sign(parts[1])
  const given = Buffer.from(parts[2])
  const want = Buffer.from(expected)
  if (given.length !== want.length || !timingSafeEqual(given, want)) return { ok: false, reason: 'bad-signature' }
  if (Date.now() >= payload.exp) return { ok: false, reason: 'expired' }
  if (payload.cid !== expectedConnectionId) return { ok: false, reason: 'wrong-room' }
  return { ok: true, payload }
}
