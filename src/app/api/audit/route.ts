import { NextRequest, NextResponse } from 'next/server'
import { db } from '@/lib/db'
import { requireUser, handleError } from '@/lib/session'

/**
 * GET /api/audit — recent audit trail (shared, activity-level).
 * Meta is redacted to non-sensitive values: private record names/titles
 * written into meta at audit time are stripped before leaving the server —
 * the trail shows WHAT happened and WHO did it, never the contents of
 * records the reader may not be allowed to see.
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
    await requireUser(req)
    const rows = await db.auditLog.findMany({
      orderBy: { createdAt: 'desc' },
      take: 50,
      include: { user: { select: { id: true, name: true, nameAr: true, hue: true } } },
    })
    return NextResponse.json({
      entries: rows.map(r => ({ ...r, meta: redactMeta(r.meta) })),
    })
  } catch (e) { return handleError(e, req) }
}
