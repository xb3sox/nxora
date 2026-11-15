import { NextRequest, NextResponse } from 'next/server'
import { db } from '@/lib/db'
import { requireUser, handleError, HttpError } from '@/lib/session'
import { audit } from '@/lib/audit'
import ZAI from 'z-ai-web-dev-sdk'

/**
 * POST /api/inbox/[id]/extract — AI structured extraction.
 * Extracted information is stored as UNVERIFIED Evidence.
 * AI confidence is NOT verification.
 */
export async function POST(req: NextRequest, ctx: { params: Promise<{ id: string }> }) {
  try {
    const user = await requireUser(req)
    const { id } = await ctx.params
    const item = await db.inboxItem.findUnique({ where: { id } })
    if (!item || item.ownerId !== user.id) throw new HttpError(404, 'Not found')

    const zai = await ZAI.create()
    const completion = await zai.chat.completions.create({
      messages: [
        {
          role: 'system',
          content:
            'You are NEXORA extraction engine. Extract structured business information from the message. ' +
            'Return STRICT JSON only, no markdown: {"summary": string, "person": {"name": string|null, "company": string|null, "role": string|null}, ' +
            '"opportunity": {"title": string|null, "category": "BUYER"|"SELLER"|"INVESTOR"|"PARTNERSHIP"|"INTERMEDIARY"|null, "budget": number|null, "currency": string|null, "location": string|null, "timeline": string|null, "requirements": string|null, "offer": string|null}, ' +
            '"tasks": [{"title": string, "priority": "LOW"|"MEDIUM"|"HIGH"|"URGENT"}], "confidence": number}. ' +
            'The message may be in Arabic or English. Use null for anything not present. Never invent facts.',
        },
        { role: 'user', content: item.content },
      ],
    })
    const raw = completion.choices[0]?.message?.content ?? '{}'
    let parsed: Record<string, unknown>
    try {
      parsed = JSON.parse(raw.replace(/^```json\s*|```\s*$/g, ''))
    } catch {
      parsed = { summary: raw, confidence: 40 }
    }

    // Evidence is UNVERIFIED until a human reviews it.
    const evidence = await db.evidence.create({
      data: {
        subjectType: 'INBOX',
        subjectId: item.id,
        kind: item.channel === 'VOICE' ? 'transcription' : 'message',
        content: JSON.stringify(parsed),
        sourceRef: item.originalRef ?? `inbox:${item.id}`,
        origin: 'AI_EXTRACTED',
        status: 'UNVERIFIED',
        confidence: typeof parsed.confidence === 'number' ? Math.round(parsed.confidence as number) : null,
        createdBy: user.id,
      },
    })
    await db.inboxItem.update({ where: { id }, data: { status: 'PROCESSED' } })
    await audit(user.id, 'inbox.extract', 'Evidence', evidence.id, { confidence: evidence.confidence })
    return NextResponse.json({ evidence, parsed })
  } catch (e) { return handleError(e) }
}
