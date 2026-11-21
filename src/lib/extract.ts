import { db } from '@/lib/db'
import { audit } from '@/lib/audit'
import { publishRefresh } from '@/lib/events-bus'
import ZAI from 'z-ai-web-dev-sdk'

/**
 * NEXORA structured-extraction engine.
 *
 * Every capture — manual, webhook, WhatsApp bridge, email forwarder, voice
 * transcript or uploaded document — flows through the same pipeline:
 * CAPTURE → EXTRACT → EVIDENCE. Extracted information is stored as UNVERIFIED
 * Evidence: AI confidence is informational, never verification. A human still
 * confirms facts in the Evidence view.
 */

const SYSTEM_PROMPT =
  'You are NEXORA extraction engine. Extract structured business information from the message. ' +
  'Return STRICT JSON only, no markdown: {"contentAr": string|null, "summary": string, "person": {"name": string|null, "company": string|null, "role": string|null}, ' +
  '"opportunity": {"title": string|null, "category": "BUYER"|"SELLER"|"INVESTOR"|"PARTNERSHIP"|"INTERMEDIARY"|null, "budget": number|null, "currency": string|null, "location": string|null, "timeline": string|null, "requirements": string|null, "offer": string|null}, ' +
  '"tasks": [{"title": string, "priority": "LOW"|"MEDIUM"|"HIGH"|"URGENT"}], "confidence": number}. ' +
  'The message may be in Arabic or English. ALWAYS write every JSON field value in English (proper nouns may keep their original spelling); ' +
  'if the message itself is in another language (e.g. Arabic), set "contentAr" to that original text verbatim, otherwise "contentAr" must be null. ' +
  'Use null for anything not present. Never invent facts.'

function stripFence(raw: string): string {
  return raw.replace(/^```json\s*|```\s*$/g, '').trim()
}

/** Normalize model confidence to the 0..100 integer scale (informational only). */
function normalizeConfidence(value: unknown): number | null {
  if (typeof value !== 'number' || !isFinite(value)) return null
  const pct = value > 0 && value <= 1 ? value * 100 : value
  return Math.max(0, Math.min(100, Math.round(pct)))
}

/**
 * Run AI extraction for one inbox item and persist the result as UNVERIFIED
 * evidence. Safe to call fire-and-forget from capture routes; it flips the
 * item NEW → PROCESSING → PROCESSED and never throws to the caller.
 */
export async function processInboxItem(itemId: string, userId: string): Promise<void> {
  const item = await db.inboxItem.findUnique({ where: { id: itemId } })
  if (!item || item.ownerId !== userId) return
  if (item.status === 'ARCHIVED') return

  try {
    await db.inboxItem.update({ where: { id: itemId }, data: { status: 'PROCESSING' } })
    publishRefresh(userId, ['inbox'])

    const zai = await ZAI.create()
    const completion = await zai.chat.completions.create({
      messages: [
        { role: 'assistant', content: SYSTEM_PROMPT },
        { role: 'user', content: item.content },
      ],
      thinking: { type: 'disabled' },
    })
    const raw = completion.choices[0]?.message?.content ?? '{}'
    let parsed: Record<string, unknown>
    try {
      parsed = JSON.parse(stripFence(raw))
    } catch {
      parsed = { summary: raw, confidence: 40 }
    }

    // The model pins the structured draft to English; the verbatim original
    // text (e.g. an Arabic capture) travels in "contentAr" and is mapped to
    // the Evidence AR mirror column so AR mode can show the original wording.
    const contentAr =
      typeof parsed.contentAr === 'string' && parsed.contentAr.trim()
        ? parsed.contentAr.trim()
        : null
    delete parsed.contentAr

    // Re-check before persisting: the capture may have been deleted while the
    // AI call was in flight (fire-and-forget + user DELETE race) — writing
    // evidence for a dead subject is exactly how orphaned rows happen.
    const stillExists = await db.inboxItem.findUnique({ where: { id: itemId }, select: { id: true } })
    if (!stillExists) return

    const evidence = await db.evidence.create({
      data: {
        subjectType: 'INBOX',
        subjectId: item.id,
        kind: item.channel === 'VOICE' ? 'transcription' : 'message',
        content: JSON.stringify(parsed),
        contentAr,
        sourceRef: item.originalRef ?? `inbox:${item.id}`,
        origin: 'AI_EXTRACTED',
        status: 'UNVERIFIED',
        // Some models emit confidence as a 0..1 fraction — normalize to 0..100.
        confidence: normalizeConfidence(parsed.confidence),
        createdBy: userId,
      },
    })
    await db.inboxItem.update({ where: { id: itemId }, data: { status: 'PROCESSED' } })
    // Draft ready — refresh the owner's inbox row AND the notification bell.
    publishRefresh(userId, ['inbox', 'notifications'])
    await audit(userId, 'inbox.extract', 'Evidence', evidence.id, {
      confidence: evidence.confidence,
      channel: item.channel,
    })
  } catch (err) {
    // Extraction is best-effort: the original capture is always preserved.
    // Leave the item NEW so the process-pending pass can retry it later.
    console.error('[nexora:extract]', itemId, err)
    const current = await db.inboxItem.findUnique({ where: { id: itemId }, select: { status: true } })
    if (current?.status === 'PROCESSING') {
      await db.inboxItem.update({ where: { id: itemId }, data: { status: 'NEW' } })
      publishRefresh(userId, ['inbox'])
    }
  }
}

/** Fire-and-forget wrapper for capture routes — never blocks the response. */
export function processInBackground(itemId: string, userId: string): void {
  void processInboxItem(itemId, userId).catch((e) => console.error('[nexora:extract]', itemId, e))
}
