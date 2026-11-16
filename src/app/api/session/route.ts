import { NextRequest, NextResponse } from 'next/server'
import { db } from '@/lib/db'
import { SESSION_COOKIE } from '@/lib/session'
import { audit } from '@/lib/audit'

/** GET /api/session — current user + partner roster. */
export async function GET(req: NextRequest) {
  const uid = req.cookies.get(SESSION_COOKIE)?.value
  const partners = await db.user.findMany({ orderBy: { createdAt: 'asc' } })
  const me = uid ? partners.find(p => p.id === uid) ?? null : null
  return NextResponse.json({ user: me, partners })
}

/** POST /api/session — sign in as a partner (id from body). */
export async function POST(req: NextRequest) {
  const { userId } = await req.json()
  const user = await db.user.findUnique({ where: { id: userId } })
  if (!user) return NextResponse.json({ error: 'Unknown user' }, { status: 404 })
  const res = NextResponse.json({ user })

  // Cookie must survive every access context. When the app is served over HTTPS
  // (including embedded preview iframes, which are cross-site third-party
  // contexts), SameSite=Lax cookies are stored but never sent back, causing
  // "Authentication required" on every API call. Use SameSite=None; Secure for
  // HTTPS deployments and Lax for local plain-HTTP development.
  const forwardedProto = req.headers.get('x-forwarded-proto') ?? ''
  const isHttps =
    forwardedProto === 'https' ||
    req.headers.get('x-forwarded-ssl') === 'on' ||
    (req.nextUrl.protocol === 'https:' && req.nextUrl.host === req.headers.get('host'))

  res.cookies.set(SESSION_COOKIE, user.id, {
    httpOnly: true,
    sameSite: isHttps ? 'none' : 'lax',
    secure: isHttps,
    path: '/',
    maxAge: 60 * 60 * 24 * 30,
  })
  await audit(user.id, 'session.signin', 'User', user.id)
  return res
}

/** DELETE /api/session — sign out. */
export async function DELETE() {
  const res = NextResponse.json({ ok: true })
  res.cookies.delete(SESSION_COOKIE)
  return res
}
