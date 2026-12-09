import { NextRequest, NextResponse } from 'next/server'
import { Prisma } from '@prisma/client'
import { db } from '@/lib/db'
import { requireUser, handleError } from '@/lib/session'
import { decodeCursor, keysetBefore, pageLimit, windowResult } from '@/lib/cursor'

/**
 * GET /api/audit — audit trail (shared, activity-level), cursor-paginated
 * (register #9): ?limit= (default 50, max 100) + ?cursor= from the previous
 * response. Before pagination this endpoint hard-capped at 50 — older
 * history was unreachable; now the whole trail is walkable.
 * Meta is redacted to non-sensitive values: private record names/titles
 * written into meta at audit time are stripped before leaving the server —
 * the trail shows WHAT happened and WHO did it, never the contents of
 * records the reader may not be allowed to see. Rows written by the other
 * partner carry no meta and no entityId at all (D49).
 */
const SENSITIVE_META_KEYS = new Set(['name', 'title', 'a', 'b', 'changed'])

function redactMeta(raw: string | null): Record<string, unknown> {
  if (!raw) return {}
  try {
    const parsed = JSON.parse(raw)
    if (typeof parsed !== 'object' || parsed === null) return {}
    const out: Record<string, unknown> = {}
    for (const [k, v] of Object.entries(parsed)) {
      if (!SENSITIVE_META_KEYS.has(k)) out[k] = v
    }
    return out
  } catch {
    return {}
  }
}

export async function GET(req: NextRequest) {
  try {
    const user = await requireUser(req)
    const sp = req.nextUrl.searchParams
    const limit = pageLimit(sp.get('limit'), 50, 100)
    const where: Prisma.AuditLogWhereInput = {}
    const keyset = keysetBefore('createdAt', decodeCursor(sp.get('cursor')))
    if (keyset) where.AND = [keyset as Prisma.AuditLogWhereInput]

    const [rows, total] = await Promise.all([
      db.auditLog.findMany({
        where,
        orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
        take: limit + 1,
        include: { user: { select: { id: true, name: true, nameAr: true, hue: true } } },
      }),
      db.auditLog.count(),
    ])
    const { page, nextCursor } = windowResult(rows, limit, (r) => r.createdAt.getTime())
    return NextResponse.json({
      // The reader's own rows keep their (redacted) detail. The other partner's
      // rows show only WHO did WHAT to which kind of record: no meta and no
      // record id, since either can describe a record the reader cannot see.
      entries: page.map(r => r.userId === user.id
        ? { ...r, meta: redactMeta(r.meta) }
        : { ...r, entityId: null, meta: {} }),
      nextCursor,
      total,
    })
  } catch (e) { return handleError(e, req) }
}
