/**
 * "Deal done" sheet (D72) — pure helpers: which calls one save makes to the
 * EXISTING deal routes, in order. No network, no state, no ledger rule of its
 * own: every limit (agreement before EARNED, PAYMENT ≤ EARNED, owner-only
 * split and status) is the routes', unchanged.
 *
 *   deal     POST  /api/deals                 only when the deal does not exist yet
 *   split    PUT   /api/deals/[id]/ledger     only when the deal has no commission agreement
 *   earned   POST  /api/deals/[id]/ledger     EARNED for the fee
 *   payment  POST  /api/deals/[id]/ledger     PAYMENT for the same amount, only when "fee received"
 *   won      PATCH /api/deals/[id]            status WON
 *
 * No PAYOUT is ever planned here. Money is not converted here: amounts go out
 * as the typed text and the routes turn them into integer minor units (R2),
 * exactly as the New deal and ledger-entry forms do.
 */

import { fitsMinorUnits, toMinorUnits } from '@/lib/money'

export type DealDoneStep = 'deal' | 'split' | 'earned' | 'payment' | 'won'

/** Who gets the fee when the deal has no agreement yet. */
export type DealDoneSplit = 'ME' | 'HALF'

export interface DealDoneForm {
  /** Sale price in major units, as typed. Used only when the deal is created here. */
  price: string
  /** The fee in major units, as typed. */
  fee: string
  received: boolean
  split: DealDoneSplit
}

export const BLANK_DEAL_DONE: DealDoneForm = { price: '', fee: '', received: false, split: 'ME' }

/** What the deal is created from when it does not exist yet (the accepted-match draft). */
export interface DealDoneDraft {
  opportunityId?: string
  title?: string
  titleAr?: string
  counterparty?: string
  counterpartyAr?: string
  currency?: string
}

/**
 * True when the ledger already holds a fee (an EARNED or PAYMENT entry). The
 * sheet always records the whole fee, so it is offered only for a deal without
 * one; a deal with recorded fees is closed from the detailed ledger.
 */
export function feeAlreadyRecorded(ledger: ReadonlyArray<{ type: string }> | null | undefined): boolean {
  return (ledger ?? []).some(e => e.type === 'EARNED' || e.type === 'PAYMENT')
}

export type DealDoneError = 'price' | 'fee'

/**
 * The first field that stops a save, or null when the form can be sent.
 * Checked with the routes' own boundary conversion (`toMinorUnits`), so a
 * value the routes would refuse is caught before the first call — a refusal
 * midway would leave the earlier steps recorded.
 */
export function dealDoneError(form: DealDoneForm, creatingDeal: boolean): DealDoneError | null {
  if (creatingDeal && form.price.trim() !== '') {
    const price = toMinorUnits(form.price)
    if (price === null || price < 0 || !fitsMinorUnits(price)) return 'price'
  }
  const fee = toMinorUnits(form.fee)
  if (fee === null || fee <= 0 || !fitsMinorUnits(fee)) return 'fee'
  return null
}

export interface DealDoneCall {
  step: DealDoneStep
  method: 'POST' | 'PUT' | 'PATCH'
  /** The path once the deal id is known ('' is passed for the `deal` step, which creates it). */
  path: (dealId: string) => string
  json: Record<string, unknown>
}

export interface DealDonePlanInput {
  form: DealDoneForm
  /** Set when the deal must be created first; null for an existing deal. */
  draft: DealDoneDraft | null
  /** True when the existing deal already has a commission agreement (never true with a draft). */
  hasAgreement: boolean
  userId: string
  /** The other partner, for the 50/50 split; null when there is none (the fee is then 100% the user's). */
  partnerId: string | null
  /** Currency of the existing deal, or of the draft. */
  currency: string
}

/** The calls of one save, in order. Call only when `dealDoneError` is null. */
export function planDealDone({ form, draft, hasAgreement, userId, partnerId, currency }: DealDonePlanInput): DealDoneCall[] {
  const calls: DealDoneCall[] = []
  const ledger = (id: string) => `/api/deals/${id}/ledger`
  const fee = form.fee.trim()
  if (draft) {
    calls.push({
      step: 'deal',
      method: 'POST',
      path: () => '/api/deals',
      json: {
        title: draft.title ?? '',
        titleAr: draft.titleAr || null,
        counterparty: draft.counterparty || null,
        counterpartyAr: draft.counterpartyAr || null,
        value: form.price.trim() || null,
        currency,
        opportunityId: draft.opportunityId || null,
      },
    })
  }
  if (draft || !hasAgreement) {
    const half = form.split === 'HALF' && partnerId !== null && partnerId !== userId
    calls.push({
      step: 'split',
      method: 'PUT',
      path: ledger,
      json: { splits: half ? [{ userId, percent: 50 }, { userId: partnerId, percent: 50 }] : [{ userId, percent: 100 }] },
    })
  }
  calls.push({ step: 'earned', method: 'POST', path: ledger, json: { type: 'EARNED', amount: fee, currency } })
  if (form.received) calls.push({ step: 'payment', method: 'POST', path: ledger, json: { type: 'PAYMENT', amount: fee, currency } })
  calls.push({ step: 'won', method: 'PATCH', path: id => `/api/deals/${id}`, json: { status: 'WON' } })
  return calls
}

export type DealDoneStepState = 'done' | 'failed' | 'pending'
export interface DealDoneProgress { step: DealDoneStep; state: DealDoneStepState }

/**
 * Run the calls one after the other and stop at the first that fails. Nothing
 * is retried: a ledger entry that was written cannot be undone, and a failed
 * call may still have been recorded. `send` performs one call and returns the
 * response body.
 */
export async function runDealDone(
  calls: DealDoneCall[],
  existingDealId: string | null,
  send: (call: { method: DealDoneCall['method']; path: string; json: Record<string, unknown> }) => Promise<unknown>,
): Promise<{ ok: boolean; dealId: string | null; progress: DealDoneProgress[]; error: string | null }> {
  let dealId = existingDealId
  const progress: DealDoneProgress[] = calls.map(c => ({ step: c.step, state: 'pending' }))
  for (let i = 0; i < calls.length; i++) {
    const call = calls[i]
    try {
      const body = await send({ method: call.method, path: call.path(dealId ?? ''), json: call.json })
      if (call.step === 'deal') {
        const id = (body as { deal?: { id?: unknown } } | null)?.deal?.id
        if (typeof id !== 'string' || !id) throw new Error('The deal was not returned')
        dealId = id
      }
      progress[i] = { step: call.step, state: 'done' }
    } catch (e) {
      progress[i] = { step: call.step, state: 'failed' }
      return { ok: false, dealId, progress, error: e instanceof Error ? e.message : String(e) }
    }
  }
  return { ok: true, dealId, progress, error: null }
}
