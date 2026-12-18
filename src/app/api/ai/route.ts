import { NextRequest, NextResponse } from 'next/server'
import { db } from '@/lib/db'
import { requireUser, canSee, orgPartnerIds, handleError, maskForViewer } from '@/lib/session'
import { audit } from '@/lib/audit'
import ZAI from 'z-ai-web-dev-sdk'
import { scrubLinked, visibleRefs } from '@/lib/related'
import { z } from 'zod'
import { parseBody, requiredText, INVALID_BODY } from '@/lib/body'

/**
 * POST /api/ai — Nexora AI assistant.
 *
 * Mandatory controls implemented here:
 *  1. Permission-aware: context is built ONLY from records the requester may see.
 *  2. Facts vs assumptions: system prompt enforces citing internal evidence and
 *     distinguishing facts from inference. Never fabricates missing information.
 *  3. No consequential external actions are taken autonomously.
 *  4. Confidential private records of the other partner never reach the provider.
 *
 * Response modes:
 *  - body.stream === true → token stream (text/plain; the client renders incrementally)
 *  - otherwise            → JSON { answer } (backward compatible)
 */

interface ChatTurn { role: 'user' | 'assistant'; content: string }

/** The client sends its last 4 turns; the server keeps the last 6. */
const MAX_HISTORY_TURNS = 12
const MAX_TURN_CHARS = 16_000

const AiChat = z.object({
  // Bounded like a history turn, so an accepted message can never make the
  // follow-up request invalid when the client sends it back as history.
  message: requiredText('Message required').max(MAX_TURN_CHARS, { error: 'Message too long' }),
  // Conversation turns are user/assistant only and bounded: the history is
  // forwarded to the model verbatim, so a client must not be able to add a
  // system message (it would compete with the permission-aware prompt below)
  // or an unbounded amount of text (the 64 KB body ceiling bounds the whole).
  history: z.array(
    z.object({
      role: z.enum(['user', 'assistant'], { error: INVALID_BODY }),
      // A long turn (an assistant answer can exceed the limit) is shortened,
      // not refused: refusing it would break every later turn of the chat.
      content: z.string({ error: INVALID_BODY }).transform((c) => c.slice(0, MAX_TURN_CHARS)),
    }, { error: INVALID_BODY }),
    { error: INVALID_BODY },
  ).max(MAX_HISTORY_TURNS, { error: INVALID_BODY }).optional(),
  stream: z.boolean({ error: INVALID_BODY }).optional(),
  lang: z.enum(['ar', 'en'], { error: INVALID_BODY }).optional(),
})

export async function POST(req: NextRequest) {
  try {
    const user = await requireUser(req)
    const partners = await orgPartnerIds()
    const body = await parseBody(req, AiChat)
    const message: string = body.message
    const history: ChatTurn[] = body.history?.slice(-6) ?? []
    // The client sends the UI language; the answer follows the UI, not the
    // message's language (an AR interface asked in English answers in AR).
    // Absent lang (older clients / curl) falls back to message-language —
    // backwards compatible.
    const uiLang: 'ar' | 'en' | null = body.lang ?? null

    // ---- Permission-aware context assembly ----
    const [contacts, opportunities, deals, tasks] = await Promise.all([
      db.contact.findMany({
        where: { OR: [{ ownerId: user.id }, { visibility: 'SHARED' }] },
        include: { company: { select: { id: true, name: true } } },
        take: 60,
      }),
      db.opportunity.findMany({
        where: { OR: [{ ownerId: user.id }, { visibility: 'SHARED' }] },
        take: 60,
      }),
      db.deal.findMany({
        where: { OR: [{ ownerId: user.id }, { participants: { some: { userId: user.id } } }] },
        take: 30,
      }),
      db.task.findMany({ where: { assigneeId: user.id, status: 'OPEN' }, take: 20 }),
    ])

    const refs = await visibleRefs(user.id)
    const visibleContacts = contacts.filter(c => canSee(c, user.id, partners)).map(c => scrubLinked(maskForViewer(c, user.id), refs))
      .map(c => ({ name: c.name, role: c.title ?? null, company: c.company?.name ?? null, city: c.city, owner: c.ownerId === user.id ? 'you' : 'shared' }))
    const visibleOpps = opportunities.filter(o => canSee(o, user.id, partners))
      .map(o => ({ title: o.title, category: o.category, status: o.status, priority: o.priority, budget: o.budgetCents ? o.budgetCents / 100 : null, currency: o.currency, location: o.location, owner: o.ownerId === user.id ? 'you' : 'shared' }))
    const visibleDeals = deals.map(d => ({ title: d.title, value: d.valueCents / 100, currency: d.currency, status: d.status, counterparty: d.counterparty }))
    const openTasks = tasks.map(t => ({ title: t.title, due: t.dueAt, priority: t.priority }))

    const context = [
      '=== ACCESSIBLE DATA (the ONLY business facts you may use) ===',
      `Contacts (${visibleContacts.length}): ${JSON.stringify(visibleContacts.slice(0, 40))}`,
      `Opportunities (${visibleOpps.length}): ${JSON.stringify(visibleOpps.slice(0, 40))}`,
      `Deals: ${JSON.stringify(visibleDeals)}`,
      `Open tasks for ${user.name}: ${JSON.stringify(openTasks)}`,
      '=== END DATA ===',
      'Rules:',
      '- Use ONLY the data above for business facts. If something is missing, say what is missing.',
      '- Distinguish facts (from data) vs assumptions (clearly labeled).',
      '- Never invent people, companies, numbers, or opportunities.',
      '- Never recommend executing financial transactions or approvals autonomously; suggest as next steps requiring human approval.',
      '- If asked about data you cannot see (e.g., private records of the other partner), state that access is restricted.',
      uiLang === 'ar'
        ? '- Reply in Arabic regardless of the language of the user message. Be concise and structured.'
        : uiLang === 'en'
          ? '- Reply in English. Be concise and structured.'
          : '- Reply in the language of the user message (Arabic or English). Be concise and structured.',
      '- When replying in Arabic, write all numbers (counts, amounts, percentages, dates) using Arabic-Indic digits (٠١٢٣٤٥٦٧٨٩), e.g. ٥ فرص، ١٣٬٢٠٠٬٠٠٠ ريال.',
    ].join('\n')

    await audit(user.id, 'ai.query', 'NexoraAI', undefined, { chars: message.length })

    const zai = await ZAI.create()
    const completion = await zai.chat.completions.create({
      messages: [
        {
          role: 'system',
          content:
            `You are Nexora AI, the assistant of ${user.name}, a business partner at NEXORA — an intelligent business network platform. ` +
            'You help with relationship intelligence, opportunity matching, follow-ups and deal questions. ' + context,
        },
        ...history,
        { role: 'user', content: message },
      ],
      ...(body.stream ? { stream: true } : {}),
    })

    // ---- Non-streaming (legacy) mode ----
    if (!body.stream) {
      const answer =
        completion && 'choices' in completion
          ? (completion.choices?.[0]?.message?.content ?? 'I could not process that. Please try again.')
          : 'I could not process that. Please try again.'
      return NextResponse.json({ answer })
    }

    // ---- Streaming mode: the SDK resolves to the raw SSE body —
    //      parse OpenAI-format deltas and re-emit plain text chunks. ----
    const upstream = completion as unknown as ReadableStream<Uint8Array>
    if (!(upstream && typeof upstream.getReader === 'function')) {
      return NextResponse.json({ error: 'Stream unavailable' }, { status: 502 })
    }

    const decoder = new TextDecoder()
    const encoder = new TextEncoder()
    const stream = new ReadableStream<Uint8Array>({
      async start(controller) {
        const reader = upstream.getReader()
        let buffer = ''
        let emitted = false
        try {
          for (;;) {
            const { done, value } = await reader.read()
            if (done) break
            buffer += decoder.decode(value, { stream: true })
            const lines = buffer.split('\n')
            buffer = lines.pop() ?? ''
            for (const raw of lines) {
              const line = raw.trim()
              if (!line.startsWith('data:')) continue
              const payload = line.slice(5).trim()
              if (!payload || payload === '[DONE]') continue
              try {
                const chunk = JSON.parse(payload)
                const delta: string | undefined =
                  chunk?.choices?.[0]?.delta?.content ?? chunk?.choices?.[0]?.message?.content
                if (delta) {
                  controller.enqueue(encoder.encode(delta))
                  emitted = true
                }
              } catch {
                // Partial JSON line — the remainder arrives with the next read.
              }
            }
          }
          if (!emitted) controller.enqueue(encoder.encode('I could not process that. Please try again.'))
          controller.close()
        } catch {
          // Mid-stream failure — close with whatever streamed; client keeps partial answer.
          try { controller.close() } catch { /* already closed */ }
        }
      },
    })

    return new Response(stream, {
      headers: {
        'Content-Type': 'text/plain; charset=utf-8',
        'Cache-Control': 'no-cache, no-transform',
        'X-Accel-Buffering': 'no',
      },
    })
  } catch (e) { return handleError(e, req) }
}
