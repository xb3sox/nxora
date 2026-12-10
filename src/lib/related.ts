import { db } from '@/lib/db'
import { canSee, orgPartnerIds, HttpError } from '@/lib/session'

/**
 * Validate that an entity link (task.relatedId, deal.opportunityId, …)
 * points at a record the user is allowed to reference. Defense in depth:
 * the UI only offers visible options, but the API must not trust it.
 */
export async function visibleRelatedId(
  type: string,
  id: string,
  userId: string
): Promise<boolean> {
  try {
    if (type === 'OPPORTUNITY') {
      const partners = await orgPartnerIds()
      const opp = await db.opportunity.findUnique({ where: { id } })
      return !!opp && canSee(opp, userId, partners)
    }
    if (type === 'CONTACT') {
      const partners = await orgPartnerIds()
      const contact = await db.contact.findUnique({
        where: { id },
        select: { ownerId: true, visibility: true },
      })
      return !!contact && canSee(contact, userId, partners)
    }
    if (type === 'COMPANY') {
      const partners = await orgPartnerIds()
      const company = await db.company.findUnique({
        where: { id },
        select: { ownerId: true, visibility: true },
      })
      return !!company && canSee(company, userId, partners)
    }
    if (type === 'DEAL') {
      const deal = await db.deal.findUnique({
        where: { id },
        select: { participants: { select: { userId: true } } },
      })
      return !!deal && deal.participants.some((p) => p.userId === userId)
    }
    if (type === 'INBOX') {
      const item = await db.inboxItem.findUnique({
        where: { id },
        select: { ownerId: true },
      })
      return !!item && item.ownerId === userId
    }
    return false
  } catch {
    return false
  }
}

/**
 * Refuse a contact/company link the caller may not reference (400). An
 * unchanged link is always allowed, so editing a record never fails just
 * because the other partner has since un-shared what it points at.
 */
export async function assertLinkable(
  type: 'CONTACT' | 'COMPANY',
  id: unknown,
  userId: string,
  current?: string | null,
): Promise<void> {
  if (!id || id === current) return
  if (typeof id !== 'string' || !(await visibleRelatedId(type, id, userId))) {
    throw new HttpError(400, 'Invalid related record')
  }
}

/** Ids of every contact and company this user may see (own, or SHARED). */
export interface VisibleRefs {
  contacts: Set<string>
  companies: Set<string>
}

export async function visibleRefs(userId: string): Promise<VisibleRefs> {
  // Same rule as canSee(): every user is an org partner.
  const where = { OR: [{ ownerId: userId }, { visibility: 'SHARED' }] }
  const [contacts, companies] = await Promise.all([
    db.contact.findMany({ where, select: { id: true } }),
    db.company.findMany({ where, select: { id: true } }),
  ])
  return {
    contacts: new Set(contacts.map((c) => c.id)),
    companies: new Set(companies.map((c) => c.id)),
  }
}

type Linked = { id?: string } | null | undefined

/**
 * Drop the linked `contact` and `company` objects the viewer may not see.
 * A record can outlive the visibility of what it links to (the other partner
 * un-shares a contact, or a shared contact belongs to a private company), so
 * the link is checked again on every read. Fails closed: a linked object
 * without an `id` is dropped. Foreign-key ids are left as they are.
 */
export function scrubLinked<T>(record: T, refs: VisibleRefs): T {
  if (!record || typeof record !== 'object') return record
  if (Array.isArray(record)) return record.map((r) => scrubLinked(r, refs)) as T
  const out = { ...record } as Record<string, unknown>
  const contact = out.contact as Linked
  if (contact) {
    out.contact = contact.id && refs.contacts.has(contact.id) ? scrubLinked(contact, refs) : null
  }
  const company = out.company as Linked
  if (company && !(company.id && refs.companies.has(company.id))) out.company = null
  return out as T
}
