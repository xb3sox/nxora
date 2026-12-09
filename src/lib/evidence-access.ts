import { db } from '@/lib/db'
import { canSee } from '@/lib/session'

/**
 * Can this user see the record an evidence note is attached to? One rule for
 * every subject type POST /api/evidence accepts: contacts, companies and
 * opportunities follow canSee(); deals are visible to owner + participants;
 * inbox items are owner-only. Unknown types are never visible.
 */
export async function evidenceSubjectVisible(
  subjectType: string,
  subjectId: string,
  userId: string,
  partners: string[],
): Promise<boolean> {
  const pick = { ownerId: true, visibility: true } as const
  switch (subjectType) {
    case 'OPPORTUNITY': {
      const r = await db.opportunity.findUnique({ where: { id: subjectId }, select: pick })
      return !!r && canSee(r, userId, partners)
    }
    case 'CONTACT': {
      const r = await db.contact.findUnique({ where: { id: subjectId }, select: pick })
      return !!r && canSee(r, userId, partners)
    }
    case 'COMPANY': {
      const r = await db.company.findUnique({ where: { id: subjectId }, select: pick })
      return !!r && canSee(r, userId, partners)
    }
    case 'DEAL': {
      const d = await db.deal.findUnique({
        where: { id: subjectId },
        select: { ownerId: true, participants: { select: { userId: true } } },
      })
      return !!d && (d.ownerId === userId || d.participants.some(p => p.userId === userId))
    }
    case 'INBOX': {
      const i = await db.inboxItem.findUnique({ where: { id: subjectId }, select: { ownerId: true } })
      return !!i && i.ownerId === userId
    }
    default:
      return false
  }
}
