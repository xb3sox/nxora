import { NextRequest } from 'next/server'
import { createHmac, randomUUID, timingSafeEqual } from 'crypto'
import { db } from '@/lib/db'
import { consumeRateLimit, RATE_LIMITS } from '@/lib/rate-limit'
import { recordMcError } from '@/lib/error-track'
import { devServiceToken } from '@/lib/dev-token'
import { MAX_REQUEST_BYTES, PAYLOAD_TOO_LARGE, declaredTooLarge } from '@/lib/body-limit'

/**
 * NEXORA session model.
 * The deployment serves two business partners. Sign-in requires the partner
 * access code (NEXORA_ACCESS_CODE) and issues an HMAC-signed session cookie
 * (httpOnly). All permission checks are enforced server-side here — never in
 * the UI alone.
 *
 * D20 — revocable sessions: the token is `v2.<userId>.<jti>.<expMs>.<sig>`
 * and every jti has a `SessionRecord` row. Verification checks the record is
 * live (not revoked, not expired), so sign-out and "revoke other sessions"
 * invalidate a token BEFORE its 30-day expiry. v1 stateless tokens are no
 * longer accepted (one-time re-sign-in at deploy).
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

/** D45 — header the client uses to submit the CSRF token on mutations. */
const CSRF_HEADER = 'x-csrf-token'

const SESSION_TTL_MS = 30 * 24 * 60 * 60 * 1000 // 30 days
const SESSION_VERSION = 'v2'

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

export interface SessionClaims {
  userId: string
  /** SessionRecord id — the revocation handle. */
  jti: string
  expMs: number
}

function signPayload(payload: string): string {
  return createHmac('sha256', sessionSecret()).update(payload).digest('base64url')
}

/**
 * Mint `v2.<userId>.<jti>.<expMs>.<sig>` and register the SessionRecord —
 * async because the record is what makes the session revocable.
 */
export async function signSessionCookie(userId: string, ip?: string): Promise<string> {
  const jti = randomUUID()
  const exp = Date.now() + SESSION_TTL_MS
  const token = `v2.${userId}.${jti}.${exp}.${signPayload(`v2.${userId}.${jti}.${exp}`)}`
  await db.sessionRecord.create({
    data: { id: jti, userId, expiresAt: new Date(exp), ip: ip ?? null },
  })
  return token
}

/** Verify signature + expiry only (no DB); returns claims or null. */
export function verifySessionCookie(value: string | undefined): SessionClaims | null {
  if (!value) return null
  const parts = value.split('.')
  if (parts.length !== 5 || parts[0] !== SESSION_VERSION) return null
  const [, userId, jti, expStr, sig] = parts
  if (!userId || !jti) return null
  const exp = Number(expStr)
  if (!Number.isFinite(exp) || exp < Date.now()) return null
  const expected = signPayload(`v2.${userId}.${jti}.${exp}`)
  const a = Buffer.from(sig)
  const b = Buffer.from(expected)
  if (a.length !== b.length || !timingSafeEqual(a, b)) return null
  return { userId, jti, expMs: exp }
}

/** The caller's raw token (cookie first, then embedded-context header). */
export function sessionTokenFromRequest(req: NextRequest): string | undefined {
  return req.cookies.get(SESSION_COOKIE)?.value ?? req.headers.get(SESSION_HEADER) ?? undefined
}

const LAST_SEEN_THROTTLE_MS = 5 * 60 * 1000

/**
 * Resolve the authenticated user AND enforce the per-user API budget (D20
 * endpoint-wide rate limiting). A session that was revoked — or whose record
 * expired — resolves to null even though its signature is still valid.
 */
export async function getSessionUser(req: NextRequest) {
  const claims = verifySessionCookie(sessionTokenFromRequest(req))
  if (!claims) return null
  const record = await db.sessionRecord.findUnique({ where: { id: claims.jti } })
  if (!record || record.revokedAt || record.expiresAt.getTime() <= Date.now()) return null
  // Throttled liveness signal (never blocks the response).
  if (!record.lastSeenAt || Date.now() - record.lastSeenAt.getTime() > LAST_SEEN_THROTTLE_MS) {
    void db.sessionRecord.update({ where: { id: claims.jti }, data: { lastSeenAt: new Date() } }).catch(() => {})
  }
  const user = await db.user.findUnique({ where: { id: claims.userId } })
  if (!user || user.id !== record.userId) return null
  return user
}

function isMutatingMethod(method: string): boolean {
  const m = method.toUpperCase()
  return m === 'POST' || m === 'PUT' || m === 'PATCH' || m === 'DELETE'
}

/**
 * Same-origin guard for state-changing requests (CSRF hardening, D39).
 * The session cookie is SameSite=None (sandbox preview requirement), so
 * cross-site POSTs from a hostile page would ride it. A browser call is
 * accepted on either of two attestations: Fetch Metadata
 * (`Sec-Fetch-Site: same-origin` — a browser-set header JS cannot forge, and
 * the only reliable signal behind the sandbox proxy chain, which rewrites
 * Host to an internal name so Origin≠Host for legitimate calls), or an
 * Origin/Referer whose hostname matches the request Host (scheme and port
 * are rewritten in flight, so hostnames are compared case-insensitively).
 * Non-browser callers (connector service, webhooks, curl) send no Origin or
 * Referer — and no Sec-Fetch-Site — and pass. Exact production origins can
 * be pinned via NEXORA_ALLOWED_ORIGINS.
 */
export function assertSameOrigin(req: NextRequest): void {
  if (!isMutatingMethod(req.method)) return
  const origin = req.headers.get('origin') || req.headers.get('referer') || ''
  const fetchSite = req.headers.get('sec-fetch-site')
  if (!origin && !fetchSite) return // non-browser caller (connector service, webhooks, curl)
  const pinned = process.env.NEXORA_ALLOWED_ORIGINS
    ?.split(',')
    .map(o => o.trim())
    .filter(Boolean)
  // 1) Pinned deployments: whenever an Origin/Referer is present it must
  //    exactly match one pinned origin — even a same-origin Fetch Metadata
  //    attestation cannot bypass the pin.
  if (pinned?.length) {
    if (!origin) return // token-authenticated non-browser caller — CSRF does not apply
    let url: URL
    try {
      url = new URL(origin)
    } catch {
      throw new HttpError(403, 'Cross-origin request rejected')
    }
    if (!pinned.includes(url.origin)) throw new HttpError(403, 'Cross-origin request rejected')
    return
  }
  // 2) Browser-attested same-origin (Fetch Metadata is a forbidden header —
  //    JS cannot forge it). Needed because the sandbox proxy chain rewrites
  //    Host, so a legitimate browser Origin can mismatch the Host header.
  if (fetchSite === 'same-origin') return
  // 3) Legacy/default: the Origin (or Referer fallback) hostname must equal
  //    the request's Host hostname. IPv6 literals keep their [::1] brackets;
  //    URL.hostname is already port-free and lowercased.
  if (origin) {
    let url: URL
    try {
      url = new URL(origin)
    } catch {
      // Unparseable Origin/Referer (e.g. "null" from sandboxed frames) — fail closed.
      throw new HttpError(403, 'Cross-origin request rejected')
    }
    const host = req.headers.get('host') ?? ''
    const requestHost = (
      host.startsWith('[') ? host.slice(0, host.indexOf(']') + 1) : host.split(':')[0]
    ).toLowerCase()
    if (url.hostname.toLowerCase() === requestHost) return
    throw new HttpError(403, 'Cross-origin request rejected')
  }
  // 4) Sec-Fetch-Site present without a same-origin attestation (cross-site,
  //    same-site sibling, none) — reject the state-changing request.
  throw new HttpError(403, 'Cross-origin request rejected')
}

/** Domain-separation label for the CSRF subkey (never a signing payload). */
const CSRF_DOMAIN = 'nexora-csrf-v1'

/** CSRF subkey — derived from the session secret, never used for sessions. */
function csrfKey(): Buffer {
  return createHmac('sha256', sessionSecret()).update(CSRF_DOMAIN).digest()
}

/**
 * D45 — session-bound double-submit CSRF token. Stateless HMAC derived per
 * session token (no DB field, no server-side state): the client learns it
 * from the GET /api/session response BODY (never a URL) and echoes it on
 * every mutation via the x-csrf-token header. Rotating NEXORA_SESSION_SECRET
 * or switching sessions invalidates it; the client self-heals by re-fetching
 * the session once (api-client.ts).
 */
export function csrfTokenFor(sessionToken: string): string {
  return createHmac('sha256', csrfKey()).update(sessionToken).digest('base64url')
}

/** The 403 message clients match on for the one-shot self-heal retry. */
export const CSRF_ERROR = 'Invalid CSRF token'

/**
 * D45 CSRF double-submit guard — defense-in-depth behind the D39 origin check
 * (some browsers/proxies strip Sec-Fetch-Site and Origin headers, which would
 * let a cross-site form ride the SameSite=None session cookie). Enforced for
 * mutations that authenticate via the session COOKIE; structurally exempt:
 *  - header-bearer callers (x-nexora-session): a cross-site page cannot set
 *    custom headers — forms are simple requests and fetch with custom headers
 *    trips a CORS preflight this API never grants;
 *  - webhook Bearer routes (they never reach requireUser);
 *  - the connector ingestion agent: it rides a cookie session it minted via
 *    x-internal-token sign-in, and now sends that token alongside the cookie
 *    (hasInternalToken → constant-time compared, high entropy);
 *  - sign-in POST /api/session (no session yet — the D39 origin check still
 *    applies) and all GETs.
 * A cookie whose signature does not verify is ignored here — authentication
 * rejects it (401) one layer down, and there is no session left to protect.
 */
export function assertSameCsrfToken(req: NextRequest): void {
  if (!isMutatingMethod(req.method)) return
  const cookieToken = req.cookies.get(SESSION_COOKIE)?.value
  if (!cookieToken) return // not cookie-authenticated — CSRF cannot ride it
  if (hasInternalToken(req)) return // trusted service auth, not a browser
  if (!verifySessionCookie(cookieToken)) return // dead cookie → 401 downstream
  const expected = Buffer.from(csrfTokenFor(cookieToken))
  const given = Buffer.from(req.headers.get(CSRF_HEADER) ?? '')
  if (given.length !== expected.length || !timingSafeEqual(given, expected)) {
    throw new HttpError(403, CSRF_ERROR)
  }
}

export async function requireUser(req: NextRequest) {
  // D75 — no route accepts a body above the largest legitimate upload. It is
  // refused on the declared length, before a single byte is read, whatever
  // the route does with its body (routes that parse JSON apply their own,
  // much lower ceiling through parseBody).
  if (declaredTooLarge(req.headers.get('content-length'), MAX_REQUEST_BYTES)) {
    throw new HttpError(413, PAYLOAD_TOO_LARGE)
  }
  // D39 CSRF guard first — a no-op for GET/HEAD/OPTIONS and for non-browser
  // callers that send no Origin/Referer (header-token same-origin calls pass).
  assertSameOrigin(req)
  const user = await getSessionUser(req)
  if (!user) throw new HttpError(401, 'Authentication required')
  // D45 double-submit token — second layer, after auth so a dead session
  // still answers 401 (clients distinguish "re-sign-in" from "retry"). A
  // rejected request never reaches the rate limiter, so a hostile page
  // cannot burn the victim's per-user API budget with forced 403s.
  assertSameCsrfToken(req)
  // Endpoint-wide budget: every authenticated route funnels through here.
  const rl = await consumeRateLimit(`api:${user.id}`, RATE_LIMITS.api)
  if (!rl.ok) throw new HttpError(429, 'Too many requests — slow down.', rl.retryAfterSec)
  return user
}

/** Revoke one session by jti (idempotent). */
export async function revokeSession(jti: string): Promise<void> {
  await db.sessionRecord.updateMany({
    where: { id: jti, revokedAt: null },
    data: { revokedAt: new Date() },
  })
}

/** Probabilistic cleanup of sessions dead for >7 days (called on sign-in). */
export async function gcSessions(): Promise<void> {
  if (Math.random() > 0.01) return
  const cutoff = new Date(Date.now() - 7 * 24 * 60 * 60 * 1000)
  await db.sessionRecord.deleteMany({
    where: { OR: [{ expiresAt: { lt: cutoff } }, { revokedAt: { lt: cutoff } }] },
  }).catch(() => {})
}

/** Constant-time access-code check against NEXORA_ACCESS_CODE. */
export function accessCodeConfigured(): boolean {
  return Boolean(process.env.NEXORA_ACCESS_CODE?.trim())
}

const DEFAULT_ACCESS_CODE = 'nexora'

function expectedAccessCode(): string {
  // Trim: a whitespace-padded env value would otherwise be permanently
  // unmatchable (verifyAccessCode trims the *provided* code only).
  const code = process.env.NEXORA_ACCESS_CODE?.trim()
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
  // Fail closed in production: refuse to run without a configured token.
  if (process.env.NODE_ENV === 'production') {
    throw new Error('NEXT_INTERNAL_SERVICE_TOKEN must be set in production — refusing to run without a service token.')
  }
  // Development: a random per-install token in a git-ignored file that the
  // connector service reads too (D50). No token value lives in the repository.
  return devServiceToken()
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

export function clientIp(req: NextRequest): string {
  return req.headers.get('x-forwarded-for')?.split(',')[0]?.trim() ?? 'local'
}

export class HttpError extends Error {
  status: number
  /** For 429s: seconds the client must wait (emitted as Retry-After). */
  retryAfterSec?: number
  constructor(status: number, message: string, retryAfterSec?: number) {
    super(message)
    this.status = status
    this.retryAfterSec = retryAfterSec
  }
}

/** Both partners belong to one organization. Partner roster is small and trusted. */
export async function orgPartnerIds(): Promise<string[]> {
  const users = await db.user.findMany({ select: { id: true } })
  return users.map(u => u.id)
}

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
export function maskForViewer<T extends { notes?: string | null; notesAr?: string | null; ownerId?: string }>(
  record: T,
  viewerId: string
): T {
  if (record.ownerId !== viewerId && ('notes' in record || 'notesAr' in record)) {
    return { ...record, notes: undefined, notesAr: undefined }
  }
  return record
}

export function jsonError(status: number, message: string, retryAfterSec?: number) {
  const headers = new Headers()
  if (status === 429 && retryAfterSec) headers.set('Retry-After', String(retryAfterSec))
  // D75: a 413 may be sent while the client is still sending its body. The
  // connection is then closed rather than reused — a client that kept it
  // would have its next request reset.
  if (status === 413) headers.set('Connection', 'close')
  return Response.json({ error: message }, { status, headers })
}

export function handleError(e: unknown, req?: NextRequest) {
  if (e instanceof HttpError) return jsonError(e.status, e.message, e.retryAfterSec)
  // A body that is not JSON is the caller's mistake (400), not a server
  // failure: routes that still call req.json() directly get the same answer
  // as the shared parser (src/lib/body.ts) and stay out of the error buffer.
  if (e instanceof SyntaxError && req?.bodyUsed && req.method !== 'GET') return jsonError(400, 'Invalid JSON body')
  console.error('[nexora:api]', e)
  // Handled 500s feed the Mission Control error ring buffer (D30).
  // Unhandled ones are captured by src/instrumentation.ts onRequestError.
  // Fire-and-forget + swallowed inside — tracking must never break the response.
  void recordMcError({
    kind: 'API',
    path: req?.nextUrl?.pathname ?? 'api:unknown',
    message: e instanceof Error ? `${e.name}: ${e.message}` : String(e),
    method: req?.method,
    status: 500,
  }).catch(() => {})
  return jsonError(500, 'Internal server error')
}
