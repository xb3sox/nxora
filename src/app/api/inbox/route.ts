import { NextRequest, NextResponse } from 'next/server'
import { z } from 'zod'
import { Prisma } from '@prisma/client'
import { db } from '@/lib/db'
import { requireUser, handleError } from '@/lib/session'
import { audit } from '@/lib/audit'
import { publishRefresh } from '@/lib/events-bus'
import { processInBackground } from '@/lib/extract'
import { queueTriage } from '@/lib/ai/triage'
import { reconcileChannelContact } from '@/lib/contact-sync'
import { decodeCursor, keysetBefore, pageLimit, windowResult } from '@/lib/cursor'
import { stripStoragePath } from '@/lib/capture-files'
import { assertLinkable, scrubLinked, visibleRefs } from '@/lib/related'
import { parseBody, requiredText, optionalText, optionalEnum } from '@/lib/body'
import { CAPTURE_CHANNELS } from '@/lib/prefs'

const CreateCapture = z.object({
  content: requiredText('Content is required'),
  channel: optionalEnum(CAPTURE_CHANNELS, 'Invalid channel'),
  senderName: optionalText,
  senderInfo: optionalText,
  senderRef: z.unknown().optional(),
  subject: optionalText,
  originalRef: optionalText,
  // assertLinkable answers 400 for anything that is not a visible contact id.
  contactId: z.unknown().optional(),
  // ISO string or epoch milliseconds; '' / 0 / null / absent = now.
  receivedAt: z.union([z.string(), z.number()], { error: 'Invalid date' })
    .refine(v => v === '' || !Number.isNaN(new Date(v).getTime()), { error: 'Invalid date' })
    .nullish(),
})

/**
 * GET /api/inbox — unified inbox, cursor-paginated (register #9).
 * Captures are owner-scoped: a partner's inbox never exposes another partner's
 * captures, regardless of how the item was received.
 *
 * Query: ?status=ALL|NEW|PROCESSED|ARCHIVED (NEW also covers PROCESSING),
 * ?limit= (default 50, max 100), ?cursor= from a previous response.
 * Status counts always reflect the WHOLE inbox (groupBy), never the loaded
 * window — filter tabs and `pending` stay exact under pagination.
 */
export async function GET(req: NextRequest) {
  try {
    const user = await requireUser(req)
    const sp = req.nextUrl.searchParams
    const status = sp.get('status')
    const limit = pageLimit(sp.get('limit'), 50, 100)

    const where: Prisma.InboxItemWhereInput = { ownerId: user.id }
    if (status && status !== 'ALL') {
      where.status = status === 'NEW' ? { in: ['NEW', 'PROCESSING'] } : status
    }
    const keyset = keysetBefore('receivedAt', decodeCursor(sp.get('cursor')))
    if (keyset) where.AND = [keyset as Prisma.InboxItemWhereInput]

    const rows = await db.inboxItem.findMany({
      where,
      include: { contact: { select: { id: true, name: true, nameAr: true } } },
      orderBy: [{ receivedAt: 'desc' }, { id: 'desc' }],
      take: limit + 1,
    })
    const { page, nextCursor } = windowResult(rows, limit, (r) => r.receivedAt.getTime())

    // Whole-inbox status counts — exact regardless of the loaded window.
    const grouped = await db.inboxItem.groupBy({
      by: ['status'],
      where: { ownerId: user.id },
      _count: { _all: true },
    })
    const countOf = (s: string) => grouped.find(g => g.status === s)?._count._all ?? 0
    const pending = countOf('NEW') + countOf('PROCESSING')
    const counts = {
      ALL: grouped.reduce((n, g) => n + g._count._all, 0),
      NEW: pending,
      PROCESSED: countOf('PROCESSED'),
      ARCHIVED: countOf('ARCHIVED'),
    }

    // Honest verified state: an inbox capture is "verified" when its AI-extracted
    // evidence has a human VERIFIED verdict. Derived from evidence, never faked.
    // Per-row render flag → computed for the page window only.
    const ids = page.map(r => r.id)
    const verifiedEvidence = ids.length
      ? await db.evidence.findMany({
          where: { subjectType: 'INBOX', subjectId: { in: ids }, status: 'VERIFIED' },
          select: { subjectId: true },
        })
      : []
    const verifiedIds = new Set(verifiedEvidence.map(e => e.subjectId))
    // stripStoragePath: the disk pointer is server-internal; the client renders
    // fileName/fileMime/fileSizeBytes only (D42).
    const refs = await visibleRefs(user.id)
    const items = page.map(r => stripStoragePath(scrubLinked({ ...r, verified: verifiedIds.has(r.id) }, refs)))
    return NextResponse.json({ items, pending, counts, nextCursor })
  } catch (e) { return handleError(e, req) }
}

/**
 * POST /api/inbox — capture. Idempotent on originalRef per owner:
 * duplicate webhooks/retries never duplicate records.
 * Every accepted capture enters the automatic pipeline immediately:
 * CAPTURE → EXTRACT → EVIDENCE (zero manual steps).
 */
export async function POST(req: NextRequest) {
  try {
    const user = await requireUser(req)
    const body = await parseBody(req, CreateCapture)
    const channel = body.channel ?? 'MANUAL'

    if (body.originalRef) {
      const dupe = await db.inboxItem.findFirst({
        where: { ownerId: user.id, originalRef: body.originalRef },
      })
      if (dupe) {
        // Idempotent replay — return the original record, create nothing.
        return NextResponse.json({ item: dupe, deduplicated: true }, { status: 200 })
      }
    }

    await assertLinkable('CONTACT', body.contactId, user.id)

    const item = await db.inboxItem.create({
      data: {
        channel,
        senderName: body.senderName?.trim() || 'Unknown sender',
        senderInfo: body.senderInfo?.trim() || null,
        subject: body.subject?.trim() || null,
        content: body.content,
        originalRef: body.originalRef?.trim() || null,
        contactId: typeof body.contactId === 'string' && body.contactId ? body.contactId : null,
        ownerId: user.id,
        receivedAt: body.receivedAt ? new Date(body.receivedAt) : new Date(),
      },
    })
    await audit(user.id, 'inbox.capture', 'InboxItem', item.id, { channel })

    // D19 — channels are the source of truth: a WhatsApp/Telegram sender is
    // reconciled against People automatically (match by stable channel ref or
    // phone; create PRIVATE when allowed) and the capture links to them.
    let contactId = item.contactId
    if (!contactId && (channel === 'WHATSAPP' || channel === 'TELEGRAM')) {
      contactId = await reconcileChannelContact({
        ownerId: user.id,
        channel,
        senderName: item.senderName,
        senderInfo: item.senderInfo,
        senderRef: typeof body.senderRef === 'string' ? body.senderRef : null,
      })
      if (contactId) {
        await db.inboxItem.update({ where: { id: item.id }, data: { contactId } })
      }
    }

    // Automatic processing — the response returns immediately; the AI
    // extraction + evidence record land a few seconds later.
    processInBackground(item.id, user.id)
    queueTriage(item.id, user.id)
    publishRefresh(user.id, ['inbox', 'notifications', 'contacts'])
    return NextResponse.json({ item: contactId ? { ...item, contactId } : item, processing: true }, { status: 201 })
  } catch (e) { return handleError(e, req) }
}
