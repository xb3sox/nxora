import { NextRequest, NextResponse } from 'next/server'
import { db } from '@/lib/db'
import { requireUser, handleError, HttpError } from '@/lib/session'
import { audit } from '@/lib/audit'
import { publishRefresh } from '@/lib/events-bus'

import { z } from 'zod'
import { parseBody, optionalText, optionalAmount, optionalCurrency, optionalEnum, minorUnits } from '@/lib/body'

/** Ledger entry types accepted by POST (the DB type column is a plain string). */
const LEDGER_TYPES = ['EXPECTED', 'EARNED', 'PAYMENT', 'PAYOUT', 'ADJUSTMENT', 'NOTE'] as const

const AppendEntry = z.object({
  type: z.enum(LEDGER_TYPES, { error: 'Invalid ledger type' }),
  amount: optionalAmount('Invalid amount'),
  currency: optionalCurrency,
  note: optionalText,
})

const SetSplits = z.object({
  splits: z.array(
    z.object({
      userId: z.string({ error: 'Invalid split partner' }).min(1, { error: 'Invalid split partner' }),
      // Whole percents only (the column is Int): 50.5 is refused, never rounded.
      percent: z.number({ error: 'Invalid percent' }).int({ error: 'Invalid percent' }).min(0, { error: 'Invalid percent' }).max(100, { error: 'Invalid percent' }),
      basis: optionalEnum(['collected', 'earned'], 'Invalid commission basis'),
    }, { error: 'Splits required' }),
    { error: 'Splits required' },
  ).min(1, { error: 'Splits required' }),
})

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
    const body = await parseBody(req, AppendEntry)
    // One deal at a time: the limits below read the ledger and then write to
    // it, so two entries for the same deal must not interleave.
    const { entry, type, amountCents } = await oneAtATime(id, async () => {
      const deal = await db.deal.findUnique({
        where: { id },
        include: { participants: true, agreements: true, ledger: true },
      })
      if (!deal) throw new HttpError(404, 'Not found')
      const participates = deal.ownerId === user.id || deal.participants.some(p => p.userId === user.id)
      if (!participates) throw new HttpError(404, 'Not found')

      const type = body.type
      // One currency per deal: mixed-currency entries would be summed as if equal.
      if (body.currency && body.currency !== deal.currency) {
        throw new HttpError(400, 'Ledger currency must match the deal currency')
      }
      const amountCents = body.amount == null || body.amount === '' ? 0 : minorUnits(body.amount, 'Invalid amount')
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

      const sum = (t: string) => deal.ledger.filter(e => e.type === t).reduce((s, e) => s + e.amountCents, 0)
      // Collection invariant (mirrors the MC ledger-integrity probe): total
      // payments may never exceed the earned commission pool. Collecting money
      // that was never earned is economically meaningless and would break the
      // commission basis math.
      if (type === 'PAYMENT' && sum('PAYMENT') + amountCents > sum('EARNED')) {
        throw new HttpError(409, 'Collection would exceed the earned commission pool')
      }
      // Payout invariant (D70): partners are never paid more than the deal
      // earned — the same pool `outstandingCents` is measured against.
      if (type === 'PAYOUT' && sum('PAYOUT') + amountCents > sum('EARNED')) {
        throw new HttpError(409, 'Payout would exceed the earned commission pool')
      }

      const entry = await db.ledgerEntry.create({
        data: {
          dealId: id,
          type,
          amountCents: type === 'NOTE' ? 0 : amountCents,
          currency: deal.currency,
          note: body.note?.trim() || null,
          actorId: user.id,
        },
      })
      return { entry, type, amountCents }
    })
    await audit(user.id, 'ledger.append', 'LedgerEntry', entry.id, { dealId: id, type, amountCents })
    publishRefresh('*', ['deals'])
    return NextResponse.json({ entry }, { status: 201 })
  } catch (e) { return handleError(e, req) }
}

/**
 * PUT /api/deals/[id]/ledger — set the commission agreement split (owner only).
 *
 * The submitted splits ARE the agreement: everything is validated first, then
 * the deal's whole agreement set is replaced in one transaction (D51), so the
 * stored total can never exceed 100% and a refused request changes nothing.
 */
export async function PUT(req: NextRequest, ctx: { params: Promise<{ id: string }> }) {
  try {
    const user = await requireUser(req)
    const { id } = await ctx.params
    const deal = await db.deal.findUnique({ where: { id }, include: { participants: true } })
    // Same answer for "does not exist" and "not yours to see".
    if (!deal || !(deal.ownerId === user.id || deal.participants.some(p => p.userId === user.id))) throw new HttpError(404, 'Not found')
    if (deal.ownerId !== user.id) throw new HttpError(403, 'Only the deal owner can set commission agreements')

    const { splits } = await parseBody(req, SetSplits)
    const userIds = splits.map(s => s.userId)
    if (new Set(userIds).size !== userIds.length) throw new HttpError(400, 'Duplicate split partner')
    const total = splits.reduce((sum, s) => sum + s.percent, 0)
    if (total > 100) throw new HttpError(400, 'Commission percentages exceed 100%')
    const users = await db.user.findMany({ where: { id: { in: userIds } }, select: { id: true, name: true } })
    if (users.length !== userIds.length) throw new HttpError(400, 'Invalid split partner')
    const nameOf = new Map(users.map(u => [u.id, u.name]))

    // A split partner must be able to SEE the deal they are owed a share of.
    // Deal visibility gates on owner OR DealParticipant — without this row a
    // non-owner split partner gets a 404 on their own entitlement.
    const newParticipants = splits.filter(s => !deal.participants.some(p => p.userId === s.userId))

    await db.$transaction([
      db.commissionAgreement.deleteMany({ where: { dealId: id } }),
      db.commissionAgreement.createMany({
        data: splits.map(s => ({ dealId: id, userId: s.userId, percent: s.percent, basis: s.basis ?? 'collected', status: 'ACTIVE' })),
      }),
      ...newParticipants.map(s =>
        db.dealParticipant.upsert({
          where: { dealId_userId: { dealId: id, userId: s.userId } },
          create: { dealId: id, userId: s.userId, role: 'CONTRIBUTOR', sharePercent: s.percent },
          update: { sharePercent: s.percent },
        }),
      ),
      // The agreement change itself is recorded in the ledger for auditability.
      db.ledgerEntry.create({
        data: {
          dealId: id,
          type: 'AGREEMENT',
          amountCents: 0,
          currency: deal.currency,
          note: `Commission split: ${splits.map(s => percentLabel(s.percent, nameOf.get(s.userId))).join(', ')}`,
          actorId: user.id,
        },
      }),
    ])
    await audit(user.id, 'agreement.set', 'CommissionAgreement', id, { splits })
    publishRefresh('*', ['deals'])
    return NextResponse.json({ ok: true })
  } catch (e) { return handleError(e, req) }
}

/** Runs `work` after any earlier call for the same key has finished (one
 *  server process, one SQLite file: an in-process queue is enough). */
const queues = new Map<string, Promise<unknown>>()
function oneAtATime<T>(key: string, work: () => Promise<T>): Promise<T> {
  const run = (queues.get(key) ?? Promise.resolve()).then(work, work)
  const tail = run.catch(() => {})
  queues.set(key, tail)
  void tail.then(() => { if (queues.get(key) === tail) queues.delete(key) })
  return run
}

function percentLabel(p: number, name: string | undefined) {
  return `${name ?? 'partner'} ${p}%`
}
