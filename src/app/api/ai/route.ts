import { NextRequest, NextResponse } from 'next/server'
import { db } from '@/lib/db'
import { requireUser, canSee, orgPartnerIds, handleError } from '@/lib/session'
import { audit } from '@/lib/audit'
import ZAI from 'z-ai-web-dev-sdk'

/**
 * POST /api/ai — Nexora AI assistant.
 *
 * Mandatory controls implemented here:
 *  1. Permission-aware: context is built ONLY from records the requester may see.
 *  2. Facts vs assumptions: system prompt enforces citing internal evidence and
 *     distinguishing facts from inference. Never fabricates missing information.
 *  3. No consequential external actions are taken autonomously.
 *  4. Confidential private records of the other partner never reach the provider.
 */

interface ChatTurn { role: 'user' | 'assistant'; content: string }

export async function POST(req: NextRequest) {
  try {
    const user = await requireUser(req)
    const partners = await orgPartnerIds()
    const body = await req.json()
    const message: string = body?.message?.trim()
    const history: ChatTurn[] = Array.isArray(body?.history) ? body.history.slice(-6) : []
    if (!message) return NextResponse.json({ error: 'Message required' }, { status: 400 })

    // ---- Permission-aware context assembly ----
    const [contacts, opportunities, deals, tasks] = await Promise.all([
      db.contact.findMany({
        where: { OR: [{ ownerId: user.id }, { visibility: 'SHARED' }] },
        include: { company: { select: { name: true } } },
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

    const visibleContacts = contacts.filter(c => canSee(c, user.id, partners))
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
      '- Reply in the language of the user message (Arabic or English). Be concise and structured.',
    ].join('\n')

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
    })

    const answer = completion.choices[0]?.message?.content ?? 'I could not process that. Please try again.'
    await audit(user.id, 'ai.query', 'NexoraAI', undefined, { chars: message.length })
    return NextResponse.json({ answer })
  } catch (e) { return handleError(e) }
}
