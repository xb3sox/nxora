import { NextRequest, NextResponse } from 'next/server'
import { db } from '@/lib/db'
import { ensureSeeded } from '@/lib/bootstrap'
import {
  SESSION_COOKIE, SESSION_HEADER, signSessionCookie, verifyAccessCode, verifySessionCookie,
  hasInternalToken, getSessionUser, rateLimitSignIn, clientIp, accessCodeConfigured,
} from '@/lib/session'
import { audit } from '@/lib/audit'

/**
 * GET /api/session — current user + partner roster.
 * Anonymous callers get the roster WITHOUT emails (ids are harmless — they
 * cannot be used without the access code). Emails are only revealed to an
 * authenticated session (the settings screen needs them).
 */
export async function GET(req: NextRequest) {
  // Dev self-heal: a restored/clone environment can present an empty database
  // (git-ignored); the first session request provisions it before serving.
  await ensureSeeded()
  // Cookie first (normal case); falls back to the x-nexora-session header so
  // sign-in keeps working inside embedded preview contexts that block cookies.
  const uid = verifySessionCookie(
    req.cookies.get(SESSION_COOKIE)?.value ?? req.headers.get(SESSION_HEADER) ?? undefined
  )
  const partners = await db.user.findMany({ orderBy: { createdAt: 'asc' } })
  const me = uid ? partners.find(p => p.id === uid) ?? null : null
  const body = {
    user: me,
    partners: partners.map(p => (me ? p : { ...p, email: null })),
    accessCodeConfigured: accessCodeConfigured(),
  }
  return NextResponse.json(body)
}

/**
 * POST /api/session — sign in as a partner.
 * Requires the shared partner access code, OR the internal service token
 * (the connector ingestion agent signs in as the connection owner), OR an
 * existing valid session (switching profiles inside the app).
 * Rate limited per IP to blunt code guessing.
 */
export async function POST(req: NextRequest) {
  const ip = clientIp(req)
  if (!rateLimitSignIn(ip)) {
    return NextResponse.json({ error: 'Too many attempts. Try again in a few minutes.' }, { status: 429 })
  }

  const { userId, code } = await req.json().catch(() => ({ userId: undefined, code: undefined }))
  const serviceAuth = hasInternalToken(req)
  const current = await getSessionUser(req)
  if (!serviceAuth && !current && !verifyAccessCode(code)) {
    return NextResponse.json({ error: 'Incorrect access code' }, { status: 401 })
  }

  const user = await db.user.findUnique({ where: { id: userId } })
  if (!user) return NextResponse.json({ error: 'Unknown user' }, { status: 404 })
  // The same signed token is returned in the body: clients in cookie-blocked
  // embedded contexts keep it in localStorage and send it via x-nexora-session.
  const token = signSessionCookie(user.id)
  const res = NextResponse.json({ user, token })

  // Cookie must survive every access context. When the app is served over HTTPS
  // (including embedded preview iframes, which are cross-site third-party
  // contexts), SameSite=Lax cookies are stored but never sent back, causing
  // "Authentication required" on every API call. Use SameSite=None; Secure for
  // HTTPS deployments and Lax for local plain-HTTP development. The value is
  // HMAC-signed and self-expiring (see lib/session.ts).
  const forwardedProto = req.headers.get('x-forwarded-proto') ?? ''
  const isHttps =
    forwardedProto === 'https' ||
    req.headers.get('x-forwarded-ssl') === 'on' ||
    (req.nextUrl.protocol === 'https:' && req.nextUrl.host === req.headers.get('host'))

  res.cookies.set(SESSION_COOKIE, token, {
    httpOnly: true,
    sameSite: isHttps ? 'none' : 'lax',
    secure: isHttps,
    // CHIPS partitioning keeps the cookie usable inside cross-site preview
    // iframes even when third-party cookies are otherwise blocked.
    partitioned: isHttps,
    path: '/',
    maxAge: 60 * 60 * 24 * 30,
  })
  if (!serviceAuth) await audit(user.id, 'session.signin', 'User', user.id)
  return res
}

/** DELETE /api/session — sign out. */
export async function DELETE() {
  const res = NextResponse.json({ ok: true })
  res.cookies.delete(SESSION_COOKIE)
  return res
}
