import { NextRequest, NextResponse } from 'next/server'
import { db } from '@/lib/db'
import { requireUser, handleError } from '@/lib/session'
import { processInboxItem } from '@/lib/extract'

/**
 * POST /api/inbox/process — sweep the inbox and AI-process every NEW item
 * (retries items whose automatic processing failed or was interrupted).
 * Items are processed sequentially with a small stagger so a batch sweep
 * never bursts into the AI provider's rate limits; the response reports
 * what was queued.
 */
export async function POST(req: NextRequest) {
  try {
    const user = await requireUser(req)
    const items = await db.inboxItem.findMany({
      where: { ownerId: user.id, status: 'NEW' },
      select: { id: true },
      orderBy: { receivedAt: 'asc' },
      take: 10,
    })
    void (async () => {
      for (const it of items) {
        await processInboxItem(it.id, user.id)
        if (items.length > 1) await new Promise((r) => setTimeout(r, 1500))
      }
    })().catch(() => {})
    return NextResponse.json({ queued: items.length })
  } catch (e) { return handleError(e, req) }
}
