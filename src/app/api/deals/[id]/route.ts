import { NextRequest, NextResponse } from 'next/server'
import { db } from '@/lib/db'
import { requireUser, handleError, HttpError } from '@/lib/session'
import { audit } from '@/lib/audit'
import { publishRefresh } from '@/lib/events-bus'
import { percentOf } from '@/lib/money'
import { z } from 'zod'
import { parseBody, requiredText, optionalText, strictEnum } from '@/lib/body'

const UpdateDeal = z.object({
  title: requiredText('Title is required').optional(),
  counterparty: optionalText,
  status: strictEnum(['ACTIVE', 'WON', 'SETTLED', 'LOST'], 'Invalid status'),
})

/** Note of the EXPECTED entry POST /api/deals writes for a deal with a value. */
const AUTO_ENTRY_NOTE = 'Deal created'

async function visibleDeal(id: string, userId: string) {
  const deal = await db.deal.findUnique({
    where: { id },
    include: {
      participants: { include: { user: { select: { id: true, name: true, nameAr: true, hue: true } } } },
      agreements: { include: { user: { select: { id: true, name: true, nameAr: true, hue: true } } } },
      ledger: { orderBy: { createdAt: 'asc' }, include: { actor: { select: { id: true, name: true, nameAr: true } } } },
      opportunity: { select: { id: true, title: true, titleAr: true } },
      owner: { select: { id: true, name: true, nameAr: true, hue: true } },
    },
  })
  if (!deal) throw new HttpError(404, 'Not found')
  const participates = deal.ownerId === userId || deal.participants.some(p => p.userId === userId)
  if (!participates) throw new HttpError(404, 'Not found')
  return deal
}

export async function GET(req: NextRequest, ctx: { params: Promise<{ id: string }> }) {
  try {
    const user = await requireUser(req)
    const { id } = await ctx.params
    const deal = await visibleDeal(id, user.id)

    // Commission math — integer only. PAYOUT entries are money actually paid
    // OUT to partners (distinct from PAYMENT = collected from the counterparty).
    const earnedPool = deal.ledger.filter(e => e.type === 'EARNED').reduce((s, e) => s + e.amountCents, 0)
    const collected = deal.ledger.filter(e => e.type === 'PAYMENT').reduce((s, e) => s + e.amountCents, 0)
    const adjustments = deal.ledger.filter(e => e.type === 'ADJUSTMENT').reduce((s, e) => s + e.amountCents, 0)
    const paidOut = deal.ledger.filter(e => e.type === 'PAYOUT').reduce((s, e) => s + e.amountCents, 0)
    const perUser = deal.agreements.map(a => {
      const basis = a.basis === 'earned' ? earnedPool : collected + adjustments
      return { ...a, entitledCents: percentOf(basis, a.percent) }
    })
    const settledCents = perUser.reduce((s, u) => s + u.entitledCents, 0)

    return NextResponse.json({
      deal,
      commission: {
        earnedPoolCents: earnedPool,
        collectedCents: collected,
        adjustmentsCents: adjustments,
        paidOutCents: paidOut,
        // Exact outstanding payout (may be negative on over-payment; clients
        // floor for display). "Settled" = earned > 0 && paidOut >= earned.
        outstandingCents: earnedPool - paidOut,
        perUser,
        settledCents,
      },
    })
  } catch (e) { return handleError(e, req) }
}

/**
 * PATCH /api/deals/[id] — metadata updates (owner only).
 * Financial history is never overwritten; only the append-only ledger changes.
 */
export async function PATCH(req: NextRequest, ctx: { params: Promise<{ id: string }> }) {
  try {
    const user = await requireUser(req)
    const { id } = await ctx.params
    const deal = await visibleDeal(id, user.id)
    if (deal.ownerId !== user.id) throw new HttpError(403, 'Only the deal owner can edit it')
    const body = await parseBody(req, UpdateDeal)
    const data: Record<string, unknown> = {}
    if (body.title !== undefined) data.title = body.title
    if (body.counterparty !== undefined) data.counterparty = body.counterparty?.trim() || null
    if (body.status !== undefined) {
      data.status = body.status
      if (body.status !== 'ACTIVE') data.closedAt = new Date()
    }
    const updated = await db.deal.update({ where: { id }, data })
    await audit(user.id, 'deal.update', 'Deal', id, { changed: Object.keys(data) })
    publishRefresh('*', ['deals'])
    return NextResponse.json({ deal: updated })
  } catch (e) { return handleError(e, req) }
}

/**
 * DELETE — owner only, for draft mistakes only; audited (R3, D51).
 * Refused with 409 as soon as the deal carries any real financial history:
 * the ledger must be empty or hold nothing but the EXPECTED entry that deal
 * creation wrote itself, and no commission agreement may exist.
 */
export async function DELETE(req: NextRequest, ctx: { params: Promise<{ id: string }> }) {
  try {
    const user = await requireUser(req)
    const { id } = await ctx.params
    const deal = await visibleDeal(id, user.id)
    if (deal.ownerId !== user.id) throw new HttpError(403, 'Only the deal owner can delete it')
    const onlyAutoEntry = deal.ledger.length <= 1 && deal.ledger.every(
      e => e.type === 'EXPECTED' && e.note === AUTO_ENTRY_NOTE && e.amountCents === deal.valueCents,
    )
    if (!onlyAutoEntry || deal.agreements.length > 0) {
      throw new HttpError(409, 'Deal has financial history. Close it instead of deleting — ledger entries are immutable.')
    }
    // One transaction that removes ONLY the auto-created entry it just
    // checked. An entry or agreement appended since the read above still
    // references the deal, so the final delete fails on the foreign key and
    // everything rolls back — history is never swept away with the draft.
    try {
      await db.$transaction([
        db.ledgerEntry.deleteMany({ where: { dealId: id, id: { in: deal.ledger.map(e => e.id) } } }),
        db.dealParticipant.deleteMany({ where: { dealId: id } }),
        db.deal.delete({ where: { id } }),
      ])
    } catch (e) {
      if ((e as { code?: string })?.code === 'P2003') {
        throw new HttpError(409, 'Deal has financial history. Close it instead of deleting — ledger entries are immutable.')
      }
      throw e
    }
    await audit(user.id, 'deal.delete', 'Deal', id, { title: deal.title })
    publishRefresh('*', ['deals'])
    return NextResponse.json({ ok: true })
  } catch (e) { return handleError(e, req) }
}
