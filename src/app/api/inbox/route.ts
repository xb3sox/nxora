import { NextRequest, NextResponse } from 'next/server'
import { db } from '@/lib/db'
import { requireUser, handleError, HttpError } from '@/lib/session'
import { audit } from '@/lib/audit'
import { publishRefresh } from '@/lib/events-bus'
import { processInBackground } from '@/lib/extract'
import { queueTriage } from '@/lib/ai/triage'
import { reconcileChannelContact } from '@/lib/contact-sync'

/**
 * GET /api/inbox — unified inbox.
 * Captures are owner-scoped: a partner's inbox never exposes another partner's
 * captures, regardless of how the item was received.
 */
export async function GET(req: NextRequest) {
  try {
    const user = await requireUser(req)
    const status = req.nextUrl.searchParams.get('status')
    const rows = await db.inboxItem.findMany({
      where: { ownerId: user.id },
      include: { contact: { select: { id: true, name: true, nameAr: true } } },
      orderBy: { receivedAt: 'desc' },
    })
    const visible = status && status !== 'ALL' ? rows.filter(r => r.status === status) : rows
    const pending = rows.filter(r => r.status === 'NEW' || r.status === 'PROCESSING').length
    // Honest verified state: an inbox capture is "verified" when its AI-extracted
    // evidence has a human VERIFIED verdict. Derived from evidence, never faked.
    const ids = rows.map(r => r.id)
    const verifiedEvidence = ids.length
      ? await db.evidence.findMany({
          where: { subjectType: 'INBOX', subjectId: { in: ids }, status: 'VERIFIED' },
          select: { subjectId: true },
        })
      : []
    const verifiedIds = new Set(verifiedEvidence.map(e => e.subjectId))
    const items = visible.map(r => ({ ...r, verified: verifiedIds.has(r.id) }))
    return NextResponse.json({ items, pending })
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
    const body = await req.json()
    if (!body?.content?.trim()) throw new HttpError(400, 'Content is required')
    const channel = ['MANUAL', 'WHATSAPP', 'TELEGRAM', 'VOICE', 'EMAIL', 'DOCUMENT'].includes(body.channel) ? body.channel : 'MANUAL'

    if (body.originalRef) {
      const dupe = await db.inboxItem.findFirst({
        where: { ownerId: user.id, originalRef: body.originalRef },
      })
      if (dupe) {
        // Idempotent replay — return the original record, create nothing.
        return NextResponse.json({ item: dupe, deduplicated: true }, { status: 200 })
      }
    }

    const item = await db.inboxItem.create({
      data: {
        channel,
        senderName: body.senderName?.trim() || 'Unknown sender',
        senderInfo: body.senderInfo?.trim() || null,
        subject: body.subject?.trim() || null,
        content: body.content.trim(),
        originalRef: body.originalRef?.trim() || null,
        contactId: body.contactId || null,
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
