import { db } from '@/lib/db'
import { canSee, orgPartnerIds } from '@/lib/session'
import { scrubLinked, visibleRefs } from '@/lib/related'

/**
 * Permission-scoped list queries SHARED by the list routes and the CSV export
 * routes (B2). One helper, two surfaces — the export can never drift from
 * what the list shows. The scoping and filters are the pre-B2 list-route
 * logic verbatim: owner-or-SHARED via `canSee`, then q/status/category.
 */

export interface OpportunityListFilters {
  /** Free-text match over title/description/location (case-insensitive). */
  q?: string | null
  /** Status filter; 'ALL' (or absent) means no status filtering. */
  status?: string | null
  /** Category filter; 'ALL' (or absent) means no category filtering. */
  category?: string | null
}

/**
 * Opportunities visible to `userId`, ordered by updatedAt desc (the list's
 * default order — the export mirrors it). Includes the contact (+ its
 * company), owner and collaborators the list UI renders; the contact's
 * company is export-only data the list payloads simply ignore.
 */
export async function visibleOpportunities(userId: string, filters: OpportunityListFilters = {}) {
  const partners = await orgPartnerIds()
  const rows = await db.opportunity.findMany({
    where: { OR: [{ ownerId: userId }, { visibility: 'SHARED' }] },
    include: {
      contact: {
        select: {
          id: true,
          name: true,
          nameAr: true,
          company: { select: { id: true, name: true, nameAr: true } },
        },
      },
      owner: { select: { id: true, name: true, nameAr: true, hue: true } },
      collaborators: { select: { userId: true, role: true } },
    },
    orderBy: { updatedAt: 'desc' },
  })

  const q = filters.q?.trim().toLowerCase()
  let visible = rows.filter((r) => canSee(r, userId, partners))
  if (q) visible = visible.filter((r) => [r.title, r.description, r.location].filter(Boolean).some((v) => String(v).toLowerCase().includes(q)))
  if (filters.status && filters.status !== 'ALL') visible = visible.filter((r) => r.status === filters.status)
  if (filters.category && filters.category !== 'ALL') visible = visible.filter((r) => r.category === filters.category)
  const refs = await visibleRefs(userId)
  return visible.map((r) => scrubLinked(r, refs))
}

/**
 * Deals visible to `userId` — owned or participated (the deal-room list rule),
 * newest first, with the relations both the board and the export need.
 */
export async function visibleDeals(userId: string) {
  return db.deal.findMany({
    where: {
      OR: [{ ownerId: userId }, { participants: { some: { userId } } }],
    },
    include: {
      participants: { include: { user: { select: { id: true, name: true, nameAr: true, hue: true } } } },
      agreements: { include: { user: { select: { id: true, name: true, nameAr: true, hue: true } } } },
      opportunity: { select: { id: true, title: true, titleAr: true } },
      owner: { select: { id: true, name: true, nameAr: true, hue: true } },
      ledger: { orderBy: { createdAt: 'asc' } },
    },
    orderBy: { createdAt: 'desc' },
  })
}
