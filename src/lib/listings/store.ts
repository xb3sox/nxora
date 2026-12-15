/**
 * Haraj listing collector — the database half (D67, D68).
 *
 * Reads the open opportunities a listing may fit, and stores the listings
 * that do as SHARED opportunities built from existing columns only (no schema
 * change): a for-sale ad as a SELLER, a wanted ad as a BUYER. `source` holds
 * the listing URL: it is the pointer the UI links to, and its numeric listing
 * id — also kept in the create's audit row — keeps a rerun from storing a
 * listing twice, or again after a partner deleted it.
 */
import { db } from '@/lib/db'
import { canSee, orgPartnerIds } from '@/lib/session'
import { recomputeMatchesForPartners } from '@/lib/match-service'
import { HARAJ_ORIGIN, harajListingId } from '@/lib/listings/haraj-url'
import { keepFitting, listingOpportunity, newListings, type Listing, type Want } from '@/lib/listings/haraj'

/** AuditLog action of one collector run (append-only, R3). */
export const LISTING_COLLECT_ACTION = 'listing.collect'

/**
 * Open opportunities the collecting user may see (R1), both sides: BUYER
 * opportunities are what for-sale ads are fitted against, SELLER
 * opportunities what wanted ads are fitted against. Own or SHARED only.
 */
export async function openCounterparts(ownerId: string): Promise<Want[]> {
  const partners = await orgPartnerIds()
  const rows = await db.opportunity.findMany({
    where: { category: { in: ['BUYER', 'SELLER'] }, status: 'OPEN', OR: [{ ownerId }, { visibility: 'SHARED' }] },
  })
  return rows.filter(o => canSee(o, ownerId, partners))
}

export interface StoreResult {
  /** Listings of this run that fit something (stored or not yet). */
  fitting: number
  /** New opportunities written by this run. */
  created: number
  /** How many of `created` are wanted ads, stored as BUYER opportunities. */
  createdBuyers: number
}

/** AuditLog action / entity of one stored listing — the same as any opportunity create. */
const CREATE_ACTION = 'opportunity.create'
const CREATE_ENTITY = 'Opportunity'
/** Marks a create made by this collector in the audit meta. */
const HARAJ_META = '"source":"haraj"'

/**
 * Listing ids of everything this collector ever stored, as pointer URLs:
 * the opportunities that still exist (by `source`) and the audit rows of
 * collected records (by `meta.listingId`). The audit rows are append-only
 * (R3), so a listing a partner deleted is remembered and not created again.
 * Rows written before the listing id was recorded carry none and cannot be
 * recognised.
 */
async function knownListingSources(): Promise<string[]> {
  const [stored, audited] = await Promise.all([
    db.opportunity.findMany({ where: { source: { startsWith: `${HARAJ_ORIGIN}/` } }, select: { source: true } }),
    db.auditLog.findMany({ where: { action: CREATE_ACTION, entity: CREATE_ENTITY, meta: { contains: HARAJ_META } }, select: { meta: true } }),
  ])
  const sources: string[] = []
  for (const o of stored) if (o.source) sources.push(o.source)
  for (const row of audited) {
    let meta: { auto?: unknown; source?: unknown; listingId?: unknown } | null = null
    try { meta = JSON.parse(row.meta) } catch { continue }
    if (!meta || meta.auto !== true || meta.source !== 'haraj' || typeof meta.listingId !== 'string') continue
    if (/^\d{6,15}$/.test(meta.listingId)) sources.push(`${HARAJ_ORIGIN}/${meta.listingId}/`)
  }
  return sources
}

/**
 * Keep what fits (a stored opportunity on the other side, or another ad of
 * this run), drop what is already known (stored now, or stored once and
 * deleted since), create the rest, then run the normal match recompute —
 * which also raises the bell notice for every new pair (D58). Everything that
 * does not fit is discarded here.
 *
 * Each create is one transaction that first looks for the listing id again:
 * the read above and the creates are not one step, so a listing another run
 * stored in between is skipped rather than stored twice. The audit row
 * (create-only, R3) is written in the same transaction, because it is what
 * remembers the listing id after a delete.
 */
export async function storeFittingListings(ownerId: string, listings: Listing[], counterparts: Want[]): Promise<StoreResult> {
  const fitting = keepFitting(listings, counterparts)
  if (fitting.length === 0) return { fitting: 0, created: 0, createdBuyers: 0 }
  const fresh = newListings(fitting, await knownListingSources(), counterparts)
  let created = 0
  let createdBuyers = 0
  for (const listing of fresh) {
    const listingId = harajListingId(listing.url)
    if (!listingId) continue
    const data = listingOpportunity(listing)
    const stored = await db.$transaction(async tx => {
      const existing = await tx.opportunity.findFirst({ where: { source: { startsWith: `${HARAJ_ORIGIN}/${listingId}/` } }, select: { id: true } })
      if (existing) return false
      const opportunity = await tx.opportunity.create({ data: { ...data, ownerId } })
      await tx.auditLog.create({
        data: {
          userId: ownerId,
          action: CREATE_ACTION,
          entity: CREATE_ENTITY,
          entityId: opportunity.id,
          meta: JSON.stringify({ auto: true, source: 'haraj', visibility: 'SHARED', listingId }),
        },
      })
      return true
    })
    if (!stored) continue
    created++
    if (data.category === 'BUYER') createdBuyers++
  }
  if (created > 0) await recomputeMatchesForPartners()
  return { fitting: fitting.length, created, createdBuyers }
}
