/**
 * Haraj listing collector — the database half (D67).
 *
 * Reads the wants a listing may fit, and stores the listings that do as
 * SHARED SELLER opportunities built from existing columns only (no schema
 * change). `source` holds the listing URL: it is the pointer the UI links to,
 * and its numeric listing id keeps a rerun from storing a listing twice.
 */
import { db } from '@/lib/db'
import { audit } from '@/lib/audit'
import { canSee, orgPartnerIds } from '@/lib/session'
import { recomputeMatchesForPartners } from '@/lib/match-service'
import { HARAJ_ORIGIN } from '@/lib/listings/haraj-url'
import { keepFitting, listingOpportunity, newListings, type Listing, type Want } from '@/lib/listings/haraj'

/** AuditLog action of one collector run (append-only, R3). */
export const LISTING_COLLECT_ACTION = 'listing.collect'

/** Open wants the collecting user may see (R1): own or SHARED BUYER opportunities. */
export async function openWants(ownerId: string): Promise<Want[]> {
  const partners = await orgPartnerIds()
  const rows = await db.opportunity.findMany({
    where: { category: 'BUYER', status: 'OPEN', OR: [{ ownerId }, { visibility: 'SHARED' }] },
  })
  return rows.filter(o => canSee(o, ownerId, partners))
}

export interface StoreResult { fitting: number; created: number }

/**
 * Keep what fits a want, drop what is already stored, create the rest, then
 * run the normal match recompute — which also raises the bell notice for
 * every new pair (D58). Everything that does not fit is discarded here.
 */
export async function storeFittingListings(ownerId: string, listings: Listing[], wants: Want[]): Promise<StoreResult> {
  const fitting = keepFitting(listings, wants)
  if (fitting.length === 0) return { fitting: 0, created: 0 }
  const stored = await db.opportunity.findMany({
    where: { source: { startsWith: `${HARAJ_ORIGIN}/` } },
    select: { source: true },
  })
  const fresh = newListings(fitting, stored.map(o => o.source))
  for (const listing of fresh) {
    const opportunity = await db.opportunity.create({ data: { ...listingOpportunity(listing), ownerId } })
    await audit(ownerId, 'opportunity.create', 'Opportunity', opportunity.id, { auto: true, source: 'haraj', visibility: 'SHARED' })
  }
  if (fresh.length > 0) await recomputeMatchesForPartners()
  return { fitting: fitting.length, created: fresh.length }
}
