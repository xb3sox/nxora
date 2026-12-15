/**
 * Haraj listing collector — the database half (D67, D68).
 *
 * Reads the open opportunities a listing may fit, and stores the listings
 * that do as SHARED opportunities built from existing columns only (no schema
 * change): a for-sale ad as a SELLER, a wanted ad as a BUYER. `source` holds
 * the listing URL: it is the pointer the UI links to, and its numeric listing
 * id keeps a rerun from storing a listing twice.
 */
import { db } from '@/lib/db'
import { audit } from '@/lib/audit'
import { canSee, orgPartnerIds } from '@/lib/session'
import { recomputeMatchesForPartners } from '@/lib/match-service'
import { HARAJ_ORIGIN } from '@/lib/listings/haraj-url'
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

/**
 * Keep what fits (a stored opportunity on the other side, or another ad of
 * this run), drop what is already stored, create the rest, then run the normal
 * match recompute — which also raises the bell notice for every new pair
 * (D58). Everything that does not fit is discarded here.
 */
export async function storeFittingListings(ownerId: string, listings: Listing[], counterparts: Want[]): Promise<StoreResult> {
  const fitting = keepFitting(listings, counterparts)
  if (fitting.length === 0) return { fitting: 0, created: 0, createdBuyers: 0 }
  const stored = await db.opportunity.findMany({
    where: { source: { startsWith: `${HARAJ_ORIGIN}/` } },
    select: { source: true },
  })
  const fresh = newListings(fitting, stored.map(o => o.source), counterparts)
  let createdBuyers = 0
  for (const listing of fresh) {
    const data = listingOpportunity(listing)
    const opportunity = await db.opportunity.create({ data: { ...data, ownerId } })
    if (data.category === 'BUYER') createdBuyers++
    await audit(ownerId, 'opportunity.create', 'Opportunity', opportunity.id, { auto: true, source: 'haraj', visibility: 'SHARED' })
  }
  if (fresh.length > 0) await recomputeMatchesForPartners()
  return { fitting: fitting.length, created: fresh.length, createdBuyers }
}
