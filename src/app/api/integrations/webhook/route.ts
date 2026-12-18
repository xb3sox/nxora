import { NextRequest, NextResponse } from 'next/server'
import { db } from '@/lib/db'
import { handleError, HttpError, clientIp, jsonError } from '@/lib/session'
import { consumeRateLimit, RATE_LIMITS } from '@/lib/rate-limit'
import { audit } from '@/lib/audit'
import { publishRefresh } from '@/lib/events-bus'
import { processInBackground } from '@/lib/extract'
import { queueTriage } from '@/lib/ai/triage'
import { reconcileChannelContact } from '@/lib/contact-sync'
import { stripStoragePath } from '@/lib/capture-files'
import { assertLinkable } from '@/lib/related'
import { z } from 'zod'
import { parseBody, requiredText, INVALID_BODY } from '@/lib/body'

/**
 * POST /api/integrations/webhook  (Authorization: Bearer nxt_… — header only;
 * the ?token= query param is rejected since #11: URLs leak into access logs)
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
 *   senderRef    string   optional — stable channel id (WA JID / TG user id);
 *                         used to reconcile the sender into People (D19)
 *   subject      string   optional
 *   originalRef  string   optional — idempotency key (wa:msg:…, email:…)
 *   receivedAt   string   optional — ISO timestamp
 *
 * No session cookie needed — the token IS the credential (per partner).
 * Never duplicates: replays with the same originalRef return the original item.
 */

const CHANNELS = ['MANUAL', 'WHATSAPP', 'TELEGRAM', 'VOICE', 'EMAIL', 'DOCUMENT'] as const

/** The same ceiling a document upload keeps as capture text (api/inbox/document). */
const MAX_CONTENT_CHARS = 40_000
/** Label fields (sender, subject, idempotency key): far above any real value. */
const MAX_LABEL_CHARS = 500
/** Room for a 40,000-character content in any script plus the label fields (D68). */
const MAX_WEBHOOK_BYTES = 256 * 1024

const label = () => z.string({ error: INVALID_BODY }).max(MAX_LABEL_CHARS, { error: INVALID_BODY }).nullish()

/**
 * Request body. The webhook is called by automations, so it is validated for
 * TYPE only where the handler was lenient before: an unknown channel VALUE
 * still stores as MANUAL (the documented default), while a field of the wrong
 * type is the caller's mistake and answers 400 — it used to answer 500.
 *
 * D68: `content` is capped — it used to be unbounded and was stored whole,
 * then sent to the model by the extraction pipeline.
 */
const WebhookCapture = z.object({
  content: requiredText('content is required').max(MAX_CONTENT_CHARS, {
    error: `content is too large (max ${MAX_CONTENT_CHARS} characters)`,
  }),
  channel: z.string({ error: INVALID_BODY }).nullish(),
  senderName: label(),
  senderInfo: label(),
  senderRef: label(),
  subject: label(),
  originalRef: label(),
  // assertLinkable answers 400 for anything that is not a visible contact id.
  contactId: z.unknown().optional(),
  // ISO string or epoch milliseconds; '' / null / absent = now.
  receivedAt: z.union([z.string(), z.number()], { error: 'Invalid date' })
    .refine(v => v === '' || !Number.isNaN(new Date(v).getTime()), { error: 'Invalid date' })
    .nullish(),
})

async function userFromToken(req: NextRequest) {
  // Header only (#11): a ?token= query credential leaks into access logs and proxies.
  const token = req.headers.get('authorization')?.match(/^Bearer\s+(.+)$/i)?.[1]
  if (!token) {
    throw new HttpError(401, req.nextUrl.searchParams.has('token')
      ? 'Query-string tokens are no longer accepted — send Authorization: Bearer <token>'
      : 'Missing webhook token')
  }
  const user = await db.user.findUnique({ where: { webhookToken: token } })
  if (!user) throw new HttpError(401, 'Invalid webhook token')
  return user
}

/** The channel allowlist; anything else (absent included) stores as MANUAL. */
function channelOf(value: string | null | undefined): (typeof CHANNELS)[number] {
  return CHANNELS.find((c) => c === value) ?? 'MANUAL'
}

export async function POST(req: NextRequest) {
  try {
    // D20 — bounded per IP before token validation. Automation platforms
    // (n8n / Make / Zapier) often share egress IPs, so the budget is generous;
    // it exists to bound abuse, not to throttle legitimate flows.
    const rl = await consumeRateLimit(`webhook:${clientIp(req)}`, RATE_LIMITS.webhook)
    if (!rl.ok) return jsonError(429, 'Too many requests — slow down.', rl.retryAfterSec)
    const user = await userFromToken(req)
    const body = await parseBody(req, WebhookCapture, { maxBytes: MAX_WEBHOOK_BYTES })

    const channel = channelOf(body.channel)

    if (body.originalRef) {
      const dupe = await db.inboxItem.findFirst({
        where: { ownerId: user.id, originalRef: body.originalRef },
      })
      if (dupe) {
        return NextResponse.json({ item: stripStoragePath(dupe), deduplicated: true }, { status: 200 })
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
    await audit(user.id, 'inbox.capture', 'InboxItem', item.id, { channel, via: 'webhook' })

    // D19 — channels are the source of truth: reconcile the sender against
    // People and link the capture to the matched/created contact.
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

    processInBackground(item.id, user.id)
    queueTriage(item.id, user.id)
    publishRefresh(user.id, ['inbox', 'notifications', 'contacts'])
    return NextResponse.json({ item: stripStoragePath(contactId ? { ...item, contactId } : item), processing: true }, { status: 201 })
  } catch (e) { return handleError(e, req) }
}
