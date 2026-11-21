import { NextRequest, NextResponse } from 'next/server'
import { db } from '@/lib/db'
import { requireUser, handleError, HttpError } from '@/lib/session'
import { audit } from '@/lib/audit'
import { publishRefresh } from '@/lib/events-bus'
import { processInboxItem } from '@/lib/extract'

/**
 * POST /api/inbox/[id]/extract — (re)run AI extraction on a captured item.
 * Normally redundant: every capture is processed automatically. This remains
 * as an explicit retry / re-analysis path. Result is UNVERIFIED Evidence —
 * AI confidence is NOT verification.
 */
export async function POST(req: NextRequest, ctx: { params: Promise<{ id: string }> }) {
  try {
    const user = await requireUser(req)
    const { id } = await ctx.params
    const item = await db.inboxItem.findUnique({ where: { id } })
    if (!item || item.ownerId !== user.id) throw new HttpError(404, 'Not found')

    await processInboxItem(id, user.id)

    const evidence = await db.evidence.findFirst({
      where: { subjectType: 'INBOX', subjectId: id, origin: 'AI_EXTRACTED' },
      orderBy: { createdAt: 'desc' },
    })
    const processed = await db.inboxItem.findUnique({ where: { id }, select: { status: true } })
    await audit(user.id, 'inbox.extract', 'Evidence', evidence?.id ?? id, { rerun: true })
    publishRefresh(user.id, ['inbox'])
    return NextResponse.json({ evidence, status: processed?.status })
  } catch (e) { return handleError(e, req) }
}
