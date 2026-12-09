import { NextRequest, NextResponse } from 'next/server'
import { db } from '@/lib/db'
import { requireUser, handleError, HttpError } from '@/lib/session'
import { audit } from '@/lib/audit'
import { publishRefresh } from '@/lib/events-bus'

/** Ledger entry types accepted by POST (the DB type column is a plain string). */
const LEDGER_TYPES = ['EXPECTED', 'EARNED', 'PAYMENT', 'PAYOUT', 'ADJUSTMENT', 'NOTE']

/**
 * POST /api/deals/[id]/ledger — append an immutable ledger entry.
 * Allowed types: EXPECTED | EARNED | PAYMENT | PAYOUT | ADJUSTMENT | NOTE.
 * PAYOUT = money actually paid out to partners (distinct from PAYMENT =
 * collected from the counterparty). Entries are never updated or deleted.
 * Historical integrity is absolute.
 */
export async function POST(req: NextRequest, ctx: { params: Promise<{ id: string }> }) {
  try {
    const user = await requireUser(req)
    const { id } = await ctx.params
    const deal = await db.deal.findUnique({
      where: { id },
      include: { participants: true, agreements: true, ledger: true },
    })
    if (!deal) throw new HttpError(404, 'Not found')
    const participates = deal.ownerId === user.id || deal.participants.some(p => p.userId === user.id)
    if (!participates) throw new HttpError(404, 'Not found')

    const body = await req.json()
    const type = body.type
    if (!LEDGER_TYPES.includes(type)) {
      throw new HttpError(400, 'Invalid ledger type')
    }
    const amountCents = Math.round(parseFloat(body.amount ?? 0) * 100)
    if (!Number.isFinite(amountCents)) throw new HttpError(400, 'Invalid amount')
    if (type !== 'NOTE' && amountCents === 0) throw new HttpError(400, 'Amount required')
    // Direction rule: money-flow types are strictly positive — a negative
    // PAYMENT/PAYOUT would silently un-collect/un-settle a deal. Only
    // ADJUSTMENT may be negative (that is its purpose as a correction type).
    if (type !== 'ADJUSTMENT' && amountCents < 0) {
      throw new HttpError(400, 'Amount must be positive')
    }

    // Commission agreement required before EARNED entries (explicit split).
    if (type === 'EARNED' && deal.agreements.length === 0) {
      throw new HttpError(409, 'Define a commission agreement before recording earned commissions')
    }

    // Collection invariant (mirrors the MC ledger-integrity probe): total
    // payments may never exceed the earned commission pool. Collecting money
    // that was never earned is economically meaningless and would break the
    // commission basis math.
    if (type === 'PAYMENT') {
      const earned = deal.ledger.filter(e => e.type === 'EARNED').reduce((s, e) => s + e.amountCents, 0)
      const paid = deal.ledger.filter(e => e.type === 'PAYMENT').reduce((s, e) => s + e.amountCents, 0)
      if (paid + amountCents > earned) {
        throw new HttpError(409, 'Collection would exceed the earned commission pool')
      }
    }

    const entry = await db.ledgerEntry.create({
      data: {
        dealId: id,
        type,
        amountCents: type === 'NOTE' ? 0 : amountCents,
        currency: body.currency ?? deal.currency,
        note: body.note?.trim() || null,
        actorId: user.id,
      },
    })
    await audit(user.id, 'ledger.append', 'LedgerEntry', entry.id, { dealId: id, type, amountCents })
    publishRefresh('*', ['deals'])
    return NextResponse.json({ entry }, { status: 201 })
  } catch (e) { return handleError(e, req) }
}

/** PUT /api/deals/[id]/ledger — set commission agreement split (owner only). */
export async function PUT(req: NextRequest, ctx: { params: Promise<{ id: string }> }) {
  try {
    const user = await requireUser(req)
    const { id } = await ctx.params
    const deal = await db.deal.findUnique({ where: { id }, include: { participants: { include: { user: { select: { name: true } } } }, agreements: true } })
    // Same answer for "does not exist" and "not yours to see".
    if (!deal || !(deal.ownerId === user.id || deal.participants.some(p => p.userId === user.id))) throw new HttpError(404, 'Not found')
    if (deal.ownerId !== user.id) throw new HttpError(403, 'Only the deal owner can set commission agreements')

    const body = await req.json()
    const splits: Array<{ userId: string; percent: number; basis?: string }> = body.splits
    if (!Array.isArray(splits) || splits.length === 0) throw new HttpError(400, 'Splits required')
    const total = splits.reduce((s, x) => s + Number(x.percent || 0), 0)
    if (total > 100) throw new HttpError(400, 'Commission percentages exceed 100%')

    await db.commissionAgreement.deleteMany({ where: { dealId: id, status: 'DRAFT' } })
    for (const s of splits) {
      const percent = Math.round(Number(s.percent))
      if (!Number.isFinite(percent) || percent < 0 || percent > 100) throw new HttpError(400, 'Invalid percent')
      await db.commissionAgreement.upsert({
        where: { dealId_userId: { dealId: id, userId: s.userId } },
        create: { dealId: id, userId: s.userId, percent, basis: s.basis ?? 'collected', status: 'ACTIVE' },
        update: { percent, basis: s.basis ?? 'collected', status: 'ACTIVE' },
      })
      // A split partner must be able to SEE the deal they are owed a share of.
      // Deal visibility gates on owner OR DealParticipant — without this upsert
      // a non-owner split partner gets a 404 on their own entitlement.
      if (!deal.participants.some(p => p.userId === s.userId)) {
        await db.dealParticipant.upsert({
          where: { dealId_userId: { dealId: id, userId: s.userId } },
          create: { dealId: id, userId: s.userId, role: 'CONTRIBUTOR', sharePercent: percent },
          update: { sharePercent: percent },
        })
      }
    }

    // Agreement change itself is recorded in the ledger for auditability.
    await db.ledgerEntry.create({
      data: {
        dealId: id,
        type: 'AGREEMENT',
        amountCents: 0,
        currency: deal.currency,
        note: `Commission split: ${splits.map(s => `${percentLabel(s.percent, deal.participants.find(p => p.userId === s.userId)?.user?.name ?? s.userId)}`).join(', ')}`,
        actorId: user.id,
      },
    })
    await audit(user.id, 'agreement.set', 'CommissionAgreement', id, { splits })
    publishRefresh('*', ['deals'])
    return NextResponse.json({ ok: true })
  } catch (e) { return handleError(e, req) }
}

function percentLabel(p: number, name: string | undefined) {
  return `${name ?? 'partner'} ${p}%`
}
