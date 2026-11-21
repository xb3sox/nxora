import { z } from 'zod'
import { generateText, Output } from 'ai'
import { db } from '@/lib/db'
import { publishRefresh } from '@/lib/events-bus'
import { zaiModel } from './provider'

/**
 * NEXORA agent triage layer.
 *
 * Every ingested message can be triaged by an AI agent: it classifies the
 * message (kind, urgency), produces a short neutral summary, lists named
 * entities and suggests next actions. Triage is informational — it never
 * verifies facts and never changes ownership or visibility. Like extraction
 * (src/lib/extract.ts), it degrades gracefully: on any failure the capture
 * still lands in the inbox, just without triage metadata.
 */

export const triageSchema = z.object({
  kind: z.enum(['inquiry', 'opportunity', 'intro', 'fyi', 'other']),
  urgency: z.enum(['low', 'medium', 'high']),
  summary: z.string().min(1).max(500),
  entities: z.array(z.string().min(1).max(120)).max(12),
  suggestedActions: z.array(z.string().min(1).max(200)).max(6),
})

export type TriageResult = z.infer<typeof triageSchema>

const SYSTEM_PROMPT =
  'You are the NEXORA triage agent. Classify one incoming business message for a Gulf-based ' +
  'two-partner firm. Reply with STRICT JSON only (no markdown) matching exactly: ' +
  '{"kind": "inquiry"|"opportunity"|"intro"|"fyi"|"other", "urgency": "low"|"medium"|"high", ' +
  '"summary": string, "entities": string[], "suggestedActions": string[]}. ' +
  'Definitions — inquiry: a question or request toward us; opportunity: a concrete deal, buyer, ' +
  'seller, investment or partnership signal; intro: an introduction or referral; fyi: purely ' +
  'informational; other: everything else. urgency high = time-sensitive commercial signal or an ' +
  'explicit deadline; medium = actionable this week; low = everything else. ' +
  'The message may be Arabic or English (sometimes mixed). Write the summary and suggested ' +
  'actions in the same language as the message body; keep entity names as written. ' +
  'Never invent facts. Maximum 5 entities and 3 suggested actions.'

function buildUserPrompt(content: string, langHint?: string | null): string {
  const hint =
    langHint === 'AR'
      ? ' (the sender language is Arabic — answer in Arabic)'
      : langHint === 'EN'
        ? ' (the sender language is English — answer in English)'
        : ''
  return `Message:\n"""\n${content.slice(0, 6000)}\n"""${hint}\nReturn the JSON object now.`
}

/**
 * Triage a single message. Returns null on ANY failure (model error, invalid
 * JSON, validation) — callers must treat triage as best-effort metadata.
 */
export async function triageMessage(content: string, langHint?: string | null): Promise<TriageResult | null> {
  if (!content.trim()) return null
  try {
    const result = await generateText({
      model: zaiModel(),
      system: SYSTEM_PROMPT,
      prompt: buildUserPrompt(content, langHint),
      output: Output.object({ schema: triageSchema }),
      maxRetries: 1,
      abortSignal: AbortSignal.timeout(45_000),
    })
    const out = result.output
    if (!out) return null
    const parsed = triageSchema.safeParse(out)
    return parsed.success ? parsed.data : null
  } catch (e) {
    console.error('[nexora:triage]', e instanceof Error ? e.message : e)
    return null
  }
}

/**
 * Fire-and-forget triage for capture routes. Loads the item, detects the
 * sender language hint, stores the result in `InboxItem.triage` and — for
 * high-urgency items — resets status to NEW so it stays in the attention
 * queue. Never throws, never changes any other pipeline behavior
 * (CAPTURE -> EXTRACT -> EVIDENCE remains untouched).
 */
export async function triageInBackground(itemId: string, userId: string): Promise<void> {
  try {
    const item = await db.inboxItem.findUnique({
      where: { id: itemId },
      select: { id: true, ownerId: true, content: true, status: true, contactId: true, triage: true },
    })
    if (!item || item.ownerId !== userId || item.triage) return
    if (item.status === 'ARCHIVED') return

    const contact = item.contactId
      ? await db.contact.findUnique({ where: { id: item.contactId }, select: { language: true } })
      : null

    const result = await triageMessage(item.content, contact?.language ?? null)
    if (!result) return

    // Re-check before persisting: the capture may have been deleted while the
    // AI call was in flight (fire-and-forget + user DELETE race) — updating a
    // dead subject throws P2025 and pollutes the log.
    const stillExists = await db.inboxItem.findUnique({ where: { id: itemId }, select: { id: true } })
    if (!stillExists) return

    await db.inboxItem.update({
      where: { id: itemId },
      data: {
        triage: JSON.stringify(result),
        // High urgency keeps the item visible in the NEW queue for triage.
        // Do not touch any other status transition.
        ...(result.urgency === 'high' && item.status !== 'NEW' ? { status: 'NEW' } : {}),
      },
    })
    // Triage can flip status back to NEW — the row and bell must follow.
    publishRefresh(userId, ['inbox', 'notifications'])
  } catch (e) {
    console.error('[nexora:triage]', itemId, e instanceof Error ? e.message : e)
  }
}

/** Non-blocking wrapper for capture routes — never blocks the response. */
export function queueTriage(itemId: string, userId: string): void {
  void triageInBackground(itemId, userId)
}
