import { NextRequest, NextResponse } from 'next/server'
import { db } from '@/lib/db'
import { requireUser, handleError, HttpError } from '@/lib/session'
import { audit } from '@/lib/audit'
import { processInBackground } from '@/lib/extract'
import { publishRefresh } from '@/lib/events-bus'
import { queueTriage } from '@/lib/ai/triage'
import ZAI from 'z-ai-web-dev-sdk'
import type { CreateChatCompletionVisionBody, VisionMessage } from 'z-ai-web-dev-sdk'
import { assertLinkable } from '@/lib/related'
import { z } from 'zod'
import { parseBody, optionalText } from '@/lib/body'
import { base64BodyLimit } from '@/lib/body-limit'

/**
 * POST /api/inbox/image — image ingestion with AI vision description.
 * Cookie-authenticated. Accepts { imageBase64, mimeType?, caption?,
 * senderName?, originalRef? } (JSON, base64 possibly as a data: URL).
 *
 * The z-ai SDK exposes a vision chat capability (`chat.completions.createVision`
 * with image_url content items and data: URLs — verified against the SDK's own
 * CLI implementation). The caption plus the AI description become the preserved
 * capture content; the original image bytes are NOT stored in the database —
 * the description and the sender/ref are the traceable record. If vision fails,
 * the item is still captured with an honest "[image received — description
 * pending]" placeholder and the failure is logged. Idempotent on originalRef.
 */
const ImageCapture = z.object({
  imageBase64: z.string({ error: 'imageBase64 is required' }).min(1, { error: 'imageBase64 is required' }),
  mimeType: optionalText,
  caption: optionalText,
  fileName: optionalText,
  senderName: optionalText,
  senderInfo: optionalText,
  originalRef: optionalText,
  contactId: z.unknown().optional(),
  receivedAt: z.union([z.string(), z.number()], { error: 'Invalid date' })
    .refine(v => v === '' || !Number.isNaN(new Date(v).getTime()), { error: 'Invalid date' })
    .nullish(),
})

const MAX_IMAGE_BYTES = 10 * 1024 * 1024 // 10 MB
/** The same image as base64 JSON — the body is refused (413) beyond this, before it is buffered (D68). */
const MAX_BODY_BYTES = base64BodyLimit(MAX_IMAGE_BYTES)
const MIME_ALLOW = ['image/jpeg', 'image/png', 'image/webp', 'image/gif'] as const

function stripDataUrl(b64: string): { base64: string; mime: string | null } {
  const m = b64.match(/^data:([^;,]+);base64,([\s\S]+)$/)
  if (m) return { mime: m[1], base64: m[2] }
  return { mime: null, base64: b64.replace(/^base64,/, '') }
}

const VISION_PROMPT =
  'Describe this image factually for a business inbox record: what it shows, any visible text ' +
  '(documents, prices, names, numbers — transcribe the key text verbatim), and the language of ' +
  'the text. Two to five sentences. Never invent details you cannot see. The image may contain ' +
  'Arabic or English text.'

export async function POST(req: NextRequest) {
  try {
    const user = await requireUser(req)
    const body = await parseBody(req, ImageCapture, { maxBytes: MAX_BODY_BYTES })
    const imageBase64 = body.imageBase64

    const { base64, mime } = stripDataUrl(imageBase64)
    const approxBytes = Math.floor(base64.length * 0.75)
    if (approxBytes > MAX_IMAGE_BYTES) throw new HttpError(413, 'Image too large (max 10 MB)')
    const effectiveMime = (mime ?? body?.mimeType ?? 'image/jpeg').split(';')[0].trim()
    if (!MIME_ALLOW.includes(effectiveMime as (typeof MIME_ALLOW)[number])) {
      throw new HttpError(415, 'Unsupported image type (jpeg, png, webp, gif only)')
    }

    if (body.originalRef) {
      const dupe = await db.inboxItem.findFirst({
        where: { ownerId: user.id, originalRef: body.originalRef },
      })
      if (dupe) return NextResponse.json({ item: dupe, deduplicated: true }, { status: 200 })
    }

    // 1. Best-effort vision description. The capture must never depend on it.
    let description = '[image received — description pending]'
    try {
      const zai = await ZAI.create()
      const message: VisionMessage = {
        role: 'user',
        content: [
          { type: 'text', text: VISION_PROMPT },
          { type: 'image_url', image_url: { url: `data:${effectiveMime};base64,${base64}` } },
        ],
      }
      // The SDK's vision endpoint accepts the body without an explicit model
      // (same as its CLI); the type marks `model` required, so assert the shape.
      const res = await zai.chat.completions.createVision({
        messages: [message],
        thinking: { type: 'disabled' },
      } as CreateChatCompletionVisionBody)
      const text = (res.choices?.[0]?.message?.content ?? '').trim()
      if (text) description = text
    } catch (e) {
      console.error('[nexora:image] vision failed:', e instanceof Error ? e.message : e)
    }

    // 2. Capture into the unified pipeline (caption + description preserved).
    const caption = body.caption?.trim() ?? ''
    const content = caption ? `${caption}\n\n[image description] ${description}` : `[image description] ${description}`

    await assertLinkable('CONTACT', body.contactId, user.id)

    const item = await db.inboxItem.create({
      data: {
        channel: 'WHATSAPP',
        senderName: body.senderName?.trim() || user.name,
        senderInfo: body.senderInfo?.trim() || `image (${effectiveMime})`,
        subject: null,
        content,
        originalRef: body.originalRef?.trim() || `image:${Date.now()}`,
        contactId: typeof body.contactId === 'string' && body.contactId ? body.contactId : null,
        ownerId: user.id,
        receivedAt: body.receivedAt ? new Date(body.receivedAt) : new Date(),
      },
    })
    await audit(user.id, 'inbox.capture', 'InboxItem', item.id, {
      channel: 'WHATSAPP',
      imageBytes: approxBytes,
      mime: effectiveMime,
      vision: description !== '[image received — description pending]',
    })
    processInBackground(item.id, user.id)
    queueTriage(item.id, user.id)
    publishRefresh(user.id, ['inbox', 'notifications'])
    return NextResponse.json({ item, description }, { status: 201 })
  } catch (e) { return handleError(e, req) }
}
