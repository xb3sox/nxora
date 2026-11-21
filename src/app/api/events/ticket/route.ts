import { NextRequest, NextResponse } from 'next/server'
import { requireUser, handleError } from '@/lib/session'
import { issueSseTicket } from '@/lib/events-bus'

/**
 * POST /api/events/ticket — issue a short-lived SSE stream ticket.
 *
 * EventSource cannot send headers, so cookie-blocked contexts (the embedded
 * preview) authenticate the stream via `GET /api/events?ticket=…`. The ticket
 * is HMAC-signed (domain-separated from the connector socket tickets), bound
 * to the user, valid 5 minutes, and grants nothing beyond a stream of
 * resource-name change signals.
 */
export async function POST(req: NextRequest) {
  try {
    const user = await requireUser(req)
    return NextResponse.json({ ticket: issueSseTicket(user.id) })
  } catch (e) {
    return handleError(e, req)
  }
}
