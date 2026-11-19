import { NextRequest } from 'next/server'
import { createHmac, timingSafeEqual } from 'crypto'
import { db } from '@/lib/db'

/**
 * NEXORA session model.
 * The deployment serves two business partners. Sign-in requires the partner
 * access code (NEXORA_ACCESS_CODE) and issues an HMAC-signed session cookie
 * (httpOnly). All permission checks are enforced server-side here — never in
 * the UI alone.
 */

export const SESSION_COOKIE = 'nexora_uid'
/**
 * Fallback session transport for embedded contexts where cookies are blocked
 * (preview iframes treated as third-party, strict browser cookie modes). The
 * client stores the same signed token in localStorage and sends it via this
 * header; resolution order is cookie → header, so normal sessions are
 * unaffected.
 */
export const SESSION_HEADER = 'x-nexora-session'

const SESSION_TTL_MS = 30 * 24 * 60 * 60 * 1000 // 30 days
const SESSION_VERSION = 'v1'

function sessionSecret(): string {
  const secret = process.env.NEXORA_SESSION_SECRET
  if (secret) return secret
  // Fail closed in production: a known fallback secret would let anyone who
  // reads the source forge a valid session cookie for any user. Development
  // keeps the out-of-the-box experience; production refuses to run without a
  // configured secret.
  if (process.env.NODE_ENV === 'production') {
    throw new Error('NEXORA_SESSION_SECRET must be set in production — refusing to run with a fallback secret.')
  }
  return 'nexora-session-fallback-secret'
}

/** Mint `v1.<userId>.<expiresAtMs>.<sig>` — tamper-proof, self-expiring. */
export function signSessionCookie(userId: string): string {
  const exp = Date.now() + SESSION_TTL_MS
  const sig = createHmac('sha256', sessionSecret())
    .update(`${SESSION_VERSION}.${userId}.${exp}`)
    .digest('base64url')
  return `${SESSION_VERSION}.${userId}.${exp}.${sig}`
}

/** Verify signature + expiry; returns the userId or null. */
export function verifySessionCookie(value: string | undefined): string | null {
  if (!value) return null
  const parts = value.split('.')
  if (parts.length !== 4 || parts[0] !== SESSION_VERSION) return null
  const [, userId, expStr, sig] = parts
  const exp = Number(expStr)
  if (!Number.isFinite(exp) || exp < Date.now()) return null
  const expected = createHmac('sha256', sessionSecret())
    .update(`${SESSION_VERSION}.${userId}.${exp}`)
    .digest('base64url')
  const a = Buffer.from(sig)
  const b = Buffer.from(expected)
  if (a.length !== b.length || !timingSafeEqual(a, b)) return null
  return userId
}

/** Constant-time access-code check against NEXORA_ACCESS_CODE. */
export function accessCodeConfigured(): boolean {
  return Boolean(process.env.NEXORA_ACCESS_CODE)
}

export const DEFAULT_ACCESS_CODE = 'nexora'

function expectedAccessCode(): string {
  const code = process.env.NEXORA_ACCESS_CODE
  if (code) return code
  // Fail closed in production: the well-known default code would let anyone
  // sign in. Development keeps the out-of-the-box experience; production
  // refuses to run without a configured access code.
  if (process.env.NODE_ENV === 'production') {
    throw new Error('NEXORA_ACCESS_CODE must be set in production — refusing to run with the default access code.')
  }
  return DEFAULT_ACCESS_CODE
}

export function verifyAccessCode(code: unknown): boolean {
  if (typeof code !== 'string' || !code) return false
  const expected = expectedAccessCode()
  const a = Buffer.from(code.trim())
  const b = Buffer.from(expected)
  if (a.length !== b.length) return false
  return timingSafeEqual(a, b)
}

export function internalServiceToken(): string {
  const token = process.env.NEXT_INTERNAL_SERVICE_TOKEN
  if (token) return token
  // Fail closed in production: the dev fallback token is public knowledge in
  // the repo and would let anyone sign in as any userId via service-auth.
  // Development keeps the out-of-the-box experience.
  if (process.env.NODE_ENV === 'production') {
    throw new Error('NEXT_INTERNAL_SERVICE_TOKEN must be set in production — refusing to run with a fallback token.')
  }
  return 'nexora-dev-internal-token'
}

/** Trusted internal services (connector ingestion agent) bypass the code. */
export function hasInternalToken(req: NextRequest): boolean {
  const provided = req.headers.get('x-internal-token') ?? ''
  const expected = internalServiceToken()
  if (!provided) return false
  const a = Buffer.from(provided)
  const b = Buffer.from(expected)
  return a.length === b.length && timingSafeEqual(a, b)
}

/* ---- sign-in rate limiting (per IP, in-memory; resets on restart) ---- */
const attempts = new Map<string, number[]>()
const WINDOW_MS = 5 * 60 * 1000
const MAX_ATTEMPTS = 10

export function rateLimitSignIn(ip: string): boolean {
  const now = Date.now()
  const recent = (attempts.get(ip) ?? []).filter(t => now - t < WINDOW_MS)
  if (recent.length >= MAX_ATTEMPTS) {
    attempts.set(ip, recent)
    return false
  }
  recent.push(now)
  attempts.set(ip, recent)
  return true
}

export function clientIp(req: NextRequest): string {
  return req.headers.get('x-forwarded-for')?.split(',')[0]?.trim() ?? 'local'
}

export async function getSessionUser(req: NextRequest) {
  const uid = verifySessionCookie(
    req.cookies.get(SESSION_COOKIE)?.value ?? req.headers.get(SESSION_HEADER) ?? undefined
  )
  if (!uid) return null
  const user = await db.user.findUnique({ where: { id: uid } })
  return user
}

export async function requireUser(req: NextRequest) {
  const user = await getSessionUser(req)
  if (!user) throw new HttpError(401, 'Authentication required')
  return user
}

export class HttpError extends Error {
  status: number
  constructor(status: number, message: string) {
    super(message)
    this.status = status
  }
}

/** Both partners belong to one organization. Partner roster is small and trusted. */
export async function orgPartnerIds(): Promise<string[]> {
  const users = await db.user.findMany({ select: { id: true } })
  return users.map(u => u.id)
}

export type Access =
  | { allowed: true; record: Record<string, unknown> }
  | { allowed: false }

/**
 * Visibility rule for the two-partner org:
 *  - PRIVATE → owner only
 *  - SHARED  → every org member (both partners)
 * Enforced identically across list, detail, search, exports and AI context.
 */
export function canSee(
  record: { ownerId: string; visibility: string },
  userId: string,
  partners: string[]
): boolean {
  if (record.ownerId === userId) return true
  if (record.visibility === 'SHARED' && partners.includes(userId)) return true
  return false
}

/** Mask a record the viewer cannot fully see: private notes are owner-only. */
export function maskForViewer<T extends { notes?: string | null; ownerId?: string }>(
  record: T,
  viewerId: string
): T {
  if (record.ownerId !== viewerId && 'notes' in record) {
    return { ...record, notes: undefined }
  }
  return record
}

export function jsonError(status: number, message: string) {
  return Response.json({ error: message }, { status })
}

export function handleError(e: unknown) {
  if (e instanceof HttpError) return jsonError(e.status, e.message)
  console.error('[nexora:api]', e)
  return jsonError(500, 'Internal server error')
}
