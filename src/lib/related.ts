import { db } from '@/lib/db'
import { canSee, orgPartnerIds } from '@/lib/session'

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
