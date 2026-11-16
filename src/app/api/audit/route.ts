import { NextRequest, NextResponse } from 'next/server'
import { db } from '@/lib/db'
import { requireUser, handleError } from '@/lib/session'

/** GET /api/audit — recent audit trail (both partners see the shared trail). */
export async function GET(req: NextRequest) {
  try {
    await requireUser(req)
    const rows = await db.auditLog.findMany({
      orderBy: { createdAt: 'desc' },
      take: 50,
      include: { user: { select: { id: true, name: true, hue: true } } },
    })
    return NextResponse.json({ entries: rows })
  } catch (e) { return handleError(e) }
}
