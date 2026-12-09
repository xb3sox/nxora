import { NextRequest, NextResponse } from 'next/server'
import { db } from '@/lib/db'
import { requireUser, handleError, HttpError, canSee, orgPartnerIds } from '@/lib/session'
import { audit } from '@/lib/audit'
import { publishRefresh } from '@/lib/events-bus'
import { parseDraftJson } from '@/lib/inbox-draft'
import { POST as createOpportunity } from '@/app/api/opportunities/route'

/** Fields the partner may edit before confirming (everything else comes from the draft). */
const EDITABLE = [
  'title', 'category', 'budget', 'currency', 'contactId',
  'description', 'requirements', 'offer', 'location', 'timeline',
] as const

/**
 * POST /api/inbox/[id]/opportunity — one-tap "create opportunity from this
 * capture" (#35). Owner-only: another partner's capture is 404 (R1).
 *
 * The stored AI draft supplies the defaults; the body carries the partner's
 * confirmed (possibly edited) values, which win. Creation is delegated to
 * POST /api/opportunities so validation, the R2 minor-unit conversion
 * (`Math.round(parse * 100)`), audit, refresh and match recompute stay in ONE
 * place. The extraction Evidence is never touched: it stays AI_EXTRACTED +
 * UNVERIFIED until a human verifies it (R4).
 */
export async function POST(req: NextRequest, ctx: { params: Promise<{ id: string }> }) {
  try {
    const user = await requireUser(req)
    const { id } = await ctx.params
    const item = await db.inboxItem.findUnique({ where: { id } })
    if (!item || item.ownerId !== user.id) throw new HttpError(404, 'Not found')
    if (item.status === 'ARCHIVED') throw new HttpError(409, 'Capture is archived')

    const body = (await req.json().catch(() => ({}))) as Record<string, unknown>
    if (!body || typeof body !== 'object' || Array.isArray(body)) throw new HttpError(400, 'Invalid body')

    const evidence = await db.evidence.findFirst({
      where: { subjectType: 'INBOX', subjectId: id, origin: 'AI_EXTRACTED' },
      orderBy: { createdAt: 'desc' },
      select: { id: true, content: true },
    })
    const draft = parseDraftJson(evidence?.content)
    const o = draft?.opportunity

    // Default contact: the capture's linked person, only when this partner can see it.
    let defaultContactId: string | null = null
    if (item.contactId) {
      const contact = await db.contact.findUnique({
        where: { id: item.contactId },
        select: { id: true, ownerId: true, visibility: true },
      })
      if (contact && canSee(contact, user.id, await orgPartnerIds())) defaultContactId = contact.id
    }

    const payload: Record<string, unknown> = {
      title: o?.title ?? item.subject ?? null,
      category: o?.category ?? undefined,
      budget: o?.budget ?? null,
      currency: o?.currency ?? undefined,
      contactId: defaultContactId,
      description: draft?.summary ?? null,
      requirements: o?.requirements ?? null,
      offer: o?.offer ?? null,
      location: o?.location ?? null,
      timeline: o?.timeline ?? null,
      // Channel key (whatsapp / email / voice …) — rendered by sourceLabel.
      source: item.channel.toLowerCase(),
      priority: 'MEDIUM',
      visibility: 'PRIVATE',
    }
    for (const k of EDITABLE) if (k in body) payload[k] = body[k]
    if (payload.budget === '') payload.budget = null

    // Same session, same headers (origin + CSRF attestations) — only the
    // body and path change, so the delegated route authorises identically.
    const headers = new Headers(req.headers)
    headers.delete('content-length')
    headers.set('content-type', 'application/json')
    const res = await createOpportunity(
      new NextRequest(new URL('/api/opportunities', req.url), {
        method: 'POST',
        headers,
        body: JSON.stringify(payload),
      })
    )
    if (res.status !== 201) return res
    const { opportunity } = (await res.json()) as { opportunity: { id: string; title: string } }

    if (item.status !== 'PROCESSED') {
      await db.inboxItem.update({ where: { id }, data: { status: 'PROCESSED' } })
    }
    await audit(user.id, 'inbox.createOpportunity', 'InboxItem', id, {
      opportunityId: opportunity.id,
      evidenceId: evidence?.id ?? null,
    })
    publishRefresh(user.id, ['inbox', 'notifications'])
    return NextResponse.json({ opportunity }, { status: 201 })
  } catch (e) { return handleError(e, req) }
}
