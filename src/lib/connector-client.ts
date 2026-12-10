import { timingSafeEqual } from 'crypto'
import { HttpError, internalServiceToken } from '@/lib/session'

/**
 * Typed client for the connector mini-service (WhatsApp/Telegram bridge).
 * Runs server-side only. All calls carry the shared internal token; the
 * service URL + token come from env with dev defaults so the app boots even
 * before .env is populated.
 */

export const CONNECTOR_URL = process.env.CONNECTOR_SERVICE_URL ?? 'http://localhost:3031'
// Token: shared fail-closed source (session.ts) — env var, else the per-install dev token file (D50); production refuses to run without NEXT_INTERNAL_SERVICE_TOKEN.
// Read at each use, never at module load: `next build` imports this module to collect route config and must not need the secret (D62).

function headers(extra?: Record<string, string>): Record<string, string> {
  return { 'x-internal-token': internalServiceToken(), ...(extra ?? {}) }
}

/** Internal-token check for routes that receive calls FROM the service (constant-time). */
export function assertInternalToken(req: Request): void {
  const token = req.headers.get('x-internal-token') ?? ''
  const a = Buffer.from(token)
  const b = Buffer.from(internalServiceToken())
  if (!token || a.length !== b.length || !timingSafeEqual(a, b)) {
    throw new HttpError(401, 'Invalid internal service token')
  }
}

async function request(path: string, init?: RequestInit, timeoutMs = 8000): Promise<Response> {
  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), timeoutMs)
  try {
    return await fetch(`${CONNECTOR_URL}${path}`, {
      ...init,
      headers: headers(
        init?.body ? { 'Content-Type': 'application/json', ...(init?.headers as Record<string, string>) } : init?.headers as Record<string, string>
      ),
      signal: controller.signal,
      cache: 'no-store',
    })
  } finally {
    clearTimeout(timer)
  }
}

/** JSON call. Throws HttpError(503) when the service is unreachable. */
export async function connectorJson<T>(path: string, init?: RequestInit, timeoutMs?: number): Promise<T> {
  // Fail closed as itself: a missing production token must surface as that error, not be relabelled "offline" by the catch below.
  internalServiceToken()
  let res: Response
  try {
    res = await request(path, init, timeoutMs)
  } catch {
    throw new HttpError(503, 'Connector service is offline')
  }
  const data = (await res.json().catch(() => ({}))) as T & { error?: string }
  if (!res.ok) throw new HttpError(res.status, data?.error ?? `Connector request failed (${res.status})`)
  return data
}

/** Fire-and-forget call — never throws to the caller. */
export function connectorNotify(path: string, init?: RequestInit): void {
  void request(path, init)
    .then((res) => {
      if (!res.ok) console.error('[nexora:connector]', path, res.status)
    })
    .catch((e) => console.error('[nexora:connector]', path, e instanceof Error ? e.message : e))
}

const HEALTH_TTL_MS = 10_000
let lastHealth: { ok: boolean; at: number } | null = null
let healthInflight: Promise<boolean> | null = null

function probeHealth(timeoutMs: number): Promise<boolean> {
  healthInflight ??= request('/health', undefined, timeoutMs)
    .then((res) => res.ok, () => false)
    .then((ok) => { lastHealth = { ok, at: Date.now() }; healthInflight = null; return ok })
  return healthInflight
}

/**
 * Liveness probe for UI-facing endpoints, stale-while-revalidate: once a result
 * exists it is returned at once and refreshed in the background, so a stalled
 * connector never delays the dashboard or the bell (#16).
 * shortcut: the first call per server process still waits up to timeoutMs; upgrade to a boot-time probe if cold starts matter.
 */
export async function connectorHealthy(timeoutMs = 1500): Promise<boolean> {
  if (!lastHealth) return probeHealth(timeoutMs)
  if (Date.now() - lastHealth.at > HEALTH_TTL_MS) void probeHealth(timeoutMs)
  return lastHealth.ok
}
