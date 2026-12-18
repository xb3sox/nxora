import { NextRequest, NextResponse } from 'next/server'
import { db } from '@/lib/db'
import { ensureSeeded } from '@/lib/bootstrap'
import {
  SESSION_COOKIE, signSessionCookie, verifyAccessCode,
  hasInternalToken, getSessionUser, revokeSession, gcSessions, sessionTokenFromRequest,
  verifySessionCookie, clientIp, accessCodeConfigured, jsonError, assertSameOrigin, assertSameCsrfToken,
  csrfTokenFor, HttpError,
} from '@/lib/session'
import { consumeRateLimit, RATE_LIMITS } from '@/lib/rate-limit'
import { audit } from '@/lib/audit'
import { readJsonBody } from '@/lib/body'

/**
 * The only User fields that ever leave this route. An allowlist, so a new
 * column (like the personal `webhookToken` credential) is private by default.
 */
const PUBLIC_USER = { id: true, email: true, name: true, nameAr: true, title: true, titleAr: true, hue: true } as const
type PublicUser = { id: string; email: string; name: string; nameAr: string | null; title: string; titleAr: string | null; hue: number }
function publicUser(u: PublicUser): PublicUser {
  return { id: u.id, email: u.email, name: u.name, nameAr: u.nameAr, title: u.title, titleAr: u.titleAr, hue: u.hue }
}

/**
 * GET /api/session — current user + partner roster.
 * Anonymous callers get the roster WITHOUT emails (ids are harmless — they
 * cannot be used without the access code). Emails are only revealed to an
 * authenticated session (the settings screen needs them). Resolution goes
 * through getSessionUser, so revoked/expired sessions get the anonymous
 * roster, never the emails.
 * Authenticated callers also receive `csrfToken` (D45): the session-bound
 * double-submit token they must echo via x-csrf-token on cookie-authenticated
 * mutations. Delivered here — in a response BODY, never a URL — so only a
 * caller that can already read authenticated responses can learn it.
 */
export async function GET(req: NextRequest) {
  // Dev self-heal: a restored/clone environment can present an empty database
  // (git-ignored); the first session request provisions it before serving.
  await ensureSeeded()
  const me = await getSessionUser(req)
  const partners = await db.user.findMany({ orderBy: { createdAt: 'asc' }, select: PUBLIC_USER })
  const body = {
    user: me ? publicUser(me) : null,
    partners: partners.map(p => (me ? p : { ...p, email: null })),
    accessCodeConfigured: accessCodeConfigured(),
    // Bound to the token this request authenticated with (cookie → header,
    // same resolution as requireUser) — null for anonymous callers.
    csrfToken: me ? csrfTokenFor(sessionTokenFromRequest(req) ?? '') : null,
  }
  return NextResponse.json(body)
}

/**
 * POST /api/session — sign in as a partner.
 * Requires the shared partner access code, OR the internal service token
 * (the connector ingestion agent signs in as the connection owner), OR an
 * existing valid session (switching profiles inside the app).
 * Rate limited per IP (persistent, survives restarts) to blunt code guessing;
 * the internal-token path is exempt — it is constant-time compared and high
 * entropy, so limiting it only risks locking out ingestion.
 */
export async function POST(req: NextRequest) {
  // D39 login-CSRF guard: this route bypasses requireUser (anonymous gate),
  // so the same-origin check runs here. Non-browser callers (connector
  // service, curl) send no Origin/Referer and pass.
  try {
    assertSameOrigin(req)
  } catch (e) {
    if (e instanceof HttpError) return jsonError(e.status, e.message, e.retryAfterSec)
    throw e
  }
  const serviceAuth = hasInternalToken(req)

  if (!serviceAuth) {
    const rl = await consumeRateLimit(`signin:${clientIp(req)}`, RATE_LIMITS.signIn)
    if (!rl.ok) return jsonError(429, 'Too many attempts. Try again in a few minutes.', rl.retryAfterSec)
  }

  // D75: the body is read through the shared 64 KB ceiling. An oversized
  // sign-in body is refused (413) before it is buffered — this route is
  // unauthenticated, and it used to read and parse whatever was sent before
  // the access code was even looked at.
  let raw: unknown
  try {
    raw = await readJsonBody(req)
  } catch (e) {
    if (e instanceof HttpError) return jsonError(e.status, e.message, e.retryAfterSec)
    throw e
  }
  // A body that is missing or not a JSON object simply carries no credentials.
  const { userId, code } = (raw && typeof raw === 'object' ? raw : {}) as { userId?: unknown; code?: unknown }
  const current = await getSessionUser(req)
  if (!serviceAuth && !current && !verifyAccessCode(code)) {
    return NextResponse.json({ error: 'Incorrect access code' }, { status: 401 })
  }

  // Malformed body guard (D46): without this, a missing userId reached
  // Prisma as `where.id: undefined` and threw a 500. A request without a
  // userId is a client bug or a probe — answer with a clean 400, not a stack.
  if (typeof userId !== 'string' || !userId) {
    return NextResponse.json({ error: 'Missing user' }, { status: 400 })
  }

  const user = await db.user.findUnique({ where: { id: userId } })
  if (!user) return NextResponse.json({ error: 'Unknown user' }, { status: 404 })
  // The same signed token is returned in the body: clients in cookie-blocked
  // embedded contexts keep it in localStorage and send it via x-nexora-session.
  const token = await signSessionCookie(user.id, clientIp(req))
  const res = NextResponse.json({ user: publicUser(user), token, csrfToken: csrfTokenFor(token) })

  // Cookie must survive every access context. When the app is served over HTTPS
  // (including embedded preview iframes, which are cross-site third-party
  // contexts), SameSite=Lax cookies are stored but never sent back, causing
  // "Authentication required" on every API call. Use SameSite=None; Secure for
  // HTTPS deployments and Lax for local plain-HTTP development. The value is
  // HMAC-signed and backed by a revocable server-side record (lib/session.ts).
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
  void gcSessions()
  return res
}

/**
 * DELETE /api/session — sign out. Revokes the server-side session record
 * (D20): the old token is dead immediately, not just forgotten by the browser.
 * D45: this cookie-authenticated mutation carries the same double-submit CSRF
 * guard as requireUser (a hostile page must not be able to force a sign-out);
 * a dead/expired cookie skips the guard — signing out with a dead session
 * stays a clean no-op that clears the cookie.
 */
export async function DELETE(req: NextRequest) {
  try {
    assertSameCsrfToken(req)
  } catch (e) {
    if (e instanceof HttpError) return jsonError(e.status, e.message, e.retryAfterSec)
    throw e
  }
  const claims = verifySessionCookie(sessionTokenFromRequest(req))
  if (claims) {
    await revokeSession(claims.jti)
    await audit(claims.userId, 'session.signout', 'User', claims.userId)
  }
  const res = NextResponse.json({ ok: true })
  res.cookies.delete(SESSION_COOKIE)
  return res
}
