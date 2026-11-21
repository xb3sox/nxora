import { NextRequest, NextResponse } from 'next/server'
import { db } from '@/lib/db'
import { requireUser, handleError, revokeSession, sessionTokenFromRequest, verifySessionCookie, HttpError } from '@/lib/session'
import { audit } from '@/lib/audit'

/**
 * Session management (D20) — the Settings → Security surface.
 * GET    /api/sessions          → own active sessions (current one flagged)
 * DELETE /api/sessions?id=<jti> → revoke one of my sessions
 * DELETE /api/sessions?others=true → revoke all EXCEPT the current one
 * Only ever touches the caller's own sessions; the current session is
 * revoked by sign-out (DELETE /api/session), not by this endpoint.
 */
export async function GET(req: NextRequest) {
  try {
    const user = await requireUser(req)
    const claims = verifySessionCookie(sessionTokenFromRequest(req))
    const now = new Date()
    const rows = await db.sessionRecord.findMany({
      where: { userId: user.id, revokedAt: null, expiresAt: { gt: now } },
      orderBy: { createdAt: 'desc' },
      select: { id: true, ip: true, createdAt: true, lastSeenAt: true, expiresAt: true },
    })
    return NextResponse.json({
      sessions: rows.map(r => ({ ...r, current: r.id === claims?.jti })),
    })
  } catch (e) { return handleError(e, req) }
}

export async function DELETE(req: NextRequest) {
  try {
    const user = await requireUser(req)
    const claims = verifySessionCookie(sessionTokenFromRequest(req))
    const id = req.nextUrl.searchParams.get('id')
    const others = req.nextUrl.searchParams.get('others') === 'true'

    if (others) {
      const active = await db.sessionRecord.findMany({
        where: { userId: user.id, revokedAt: null },
        select: { id: true },
      })
      const target = active.filter(s => s.id !== claims?.jti)
      for (const s of target) await revokeSession(s.id)
      if (target.length) await audit(user.id, 'session.revoke', 'User', user.id, { count: target.length })
      return NextResponse.json({ ok: true, revoked: target.length })
    }

    if (!id) throw new HttpError(400, 'Missing session id')
    const record = await db.sessionRecord.findUnique({ where: { id } })
    if (!record || record.userId !== user.id) throw new HttpError(404, 'Session not found')
    if (id === claims?.jti) throw new HttpError(400, 'Use sign out for the current session')
    await revokeSession(id)
    await audit(user.id, 'session.revoke', 'SessionRecord', id)
    return NextResponse.json({ ok: true, revoked: 1 })
  } catch (e) { return handleError(e, req) }
}
