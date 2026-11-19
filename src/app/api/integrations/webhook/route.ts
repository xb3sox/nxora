import { NextRequest, NextResponse } from 'next/server'
import { db } from '@/lib/db'
import { handleError, HttpError } from '@/lib/session'
import { audit } from '@/lib/audit'
import { processInBackground } from '@/lib/extract'
import { queueTriage } from '@/lib/ai/triage'

/**
 * POST /api/integrations/webhook  (Authorization: Bearer nxt_… preferred;
 * ?token=nxt_… query param still accepted for backward compatibility)
 *
 * The universal ingestion endpoint — the one door every external source knocks
 * on: n8n / Make / Zapier flows, WhatsApp bridge apps (e.g. WhatsApp Business
 * API via a self-hosted gateway), email forwarders (IMAP/SMTP bots), CRM
 * exporters, calendar bots, OCR pipelines. Everything lands in the same
 * automatic pipeline as manual capture: CAPTURE → EXTRACT → EVIDENCE.
 *
 * Body (JSON):
 *   content      string   required — the message/document text
 *   channel      string   optional — WHATSAPP | TELEGRAM | EMAIL | DOCUMENT | VOICE | MANUAL (default MANUAL)
 *   senderName   string   optional
 *   senderInfo   string   optional — phone / email / account
 *   subject      string   optional
 *   originalRef  string   optional — idempotency key (wa:msg:…, email:…)
 *   receivedAt   string   optional — ISO timestamp
 *
 * No session cookie needed — the token IS the credential (per partner).
 * Never duplicates: replays with the same originalRef return the original item.
 */

const CHANNELS = ['MANUAL', 'WHATSAPP', 'TELEGRAM', 'VOICE', 'EMAIL', 'DOCUMENT'] as const

async function userFromToken(req: NextRequest) {
  // Bearer header is the preferred transport — tokens in the URL query leak
  // into access logs and proxies. The query param stays for legacy callers.
  const bearer = req.headers.get('authorization')?.match(/^Bearer\s+(.+)$/i)?.[1]
  const urlToken = req.nextUrl.searchParams.get('token')
  const token = bearer ?? urlToken
  if (!token) throw new HttpError(401, 'Missing webhook token')
  const user = await db.user.findUnique({ where: { webhookToken: token } })
  if (!user) throw new HttpError(401, 'Invalid webhook token')
  return user
}

export async function POST(req: NextRequest) {
  try {
    const user = await userFromToken(req)
    const body = await req.json().catch(() => null)
    if (!body?.content?.trim()) throw new HttpError(400, 'content is required')

    const channel = CHANNELS.includes(body.channel) ? body.channel : 'MANUAL'

    if (body.originalRef) {
      const dupe = await db.inboxItem.findFirst({
        where: { ownerId: user.id, originalRef: body.originalRef },
      })
      if (dupe) {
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
    await audit(user.id, 'inbox.capture', 'InboxItem', item.id, { channel, via: 'webhook' })
    processInBackground(item.id, user.id)
    queueTriage(item.id, user.id)
    return NextResponse.json({ item, processing: true }, { status: 201 })
  } catch (e) { return handleError(e) }
}
