import { NextRequest } from 'next/server'
import { db } from '@/lib/db'
import { requireUser, handleError, HttpError } from '@/lib/session'
import { issueSocketTicket } from '@/lib/socket-ticket'

/**
 * POST /api/connections/[id]/socket-ticket — issue a short-lived, single-use
 * ticket that authorizes one connector-service socket.io room join (register #8).
 *
 * The room carries WhatsApp QR link credentials and live chat activity, so
 * joins are bound to this session-authenticated, ownership-checked call.
 * The connector verifies the HMAC statelessly using the shared internal
 * token; the client sends the ticket with its `subscribe` message. Standard
 * requireUser budgets apply (300/60s/user).
 */
export async function POST(req: NextRequest, ctx: { params: Promise<{ id: string }> }) {
  try {
    const user = await requireUser(req)
    const { id } = await ctx.params
    if (!/^[A-Za-z0-9_-]+$/.test(id)) throw new HttpError(404, 'Connection not found')
    const connection = await db.integrationConnection.findUnique({ where: { id } })
    // Same ownership rule as every other connection endpoint.
    if (!connection || connection.ownerId !== user.id) throw new HttpError(404, 'Connection not found')
    const { ticket, expiresAt } = issueSocketTicket(connection.id, user.id)
    return Response.json({ ticket, expiresAt })
  } catch (err) {
    return handleError(err, req)
  }
}
