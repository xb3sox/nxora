import { NextRequest } from 'next/server'
import { db } from '@/lib/db'

/**
 * NEXORA session model.
 * The deployment serves two business partners. Sign-in resolves the current
 * partner from a signed-ish session cookie (httpOnly). All permission checks
 * are enforced server-side here — never in the UI alone.
 */

export const SESSION_COOKIE = 'nexora_uid'

export async function getSessionUser(req: NextRequest) {
  const uid = req.cookies.get(SESSION_COOKIE)?.value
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
