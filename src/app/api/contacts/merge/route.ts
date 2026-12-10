import { NextRequest, NextResponse } from 'next/server'
import { db } from '@/lib/db'
import { requireUser, canSee, orgPartnerIds, handleError, HttpError } from '@/lib/session'
import { audit } from '@/lib/audit'
import { publishRefresh } from '@/lib/events-bus'

/** Defensive JSON string[] parse — tags/aliases are stored as JSON arrays. */
function parseStringArray(raw: string | null | undefined): string[] {
  try {
    const parsed: unknown = JSON.parse(raw || '[]')
    return Array.isArray(parsed) ? parsed.filter((v): v is string => typeof v === 'string') : []
  } catch {
    return []
  }
}

/** Union of two JSON string arrays, primary order first, deduped case-insensitively. */
function unionDedupe(a: string[], b: string[]): string[] {
  const seen = new Set<string>()
  const out: string[] = []
  for (const value of [...a, ...b]) {
    const v = value.trim()
    if (!v) continue
    const key = v.toLowerCase()
    if (seen.has(key)) continue
    seen.add(key)
    out.push(v)
  }
  return out
}

/** Fill gaps, never overwrite: keep the first value that is present and non-empty. */
function pickStr(a: string | null | undefined, b: string | null | undefined): string | null {
  if (a && a.trim()) return a
  if (b && b.trim()) return b
  return null
}

/**
 * Notes fold: primary empty → secondary's; both present → primary's followed by
 * the secondary's under an attribution marker. notesAr folds independently but
 * the marker names the secondary person the same way.
 */
function mergeNotes(
  primaryNote: string | null | undefined,
  secondaryNote: string | null | undefined,
  secondaryName: string
): string | null {
  const a = primaryNote && primaryNote.trim() ? primaryNote : null
  const b = secondaryNote && secondaryNote.trim() ? secondaryNote : null
  if (a && b) return `${a}\n\n— Merged notes from ${secondaryName} —\n${b}`
  return a ?? b
}

/**
 * POST /api/contacts/merge — fold one contact into another (owner-only, transactional).
 * The primary survives; the secondary is deleted after every linked record is
 * reassigned to the primary and both names are kept as aliases.
 */
export async function POST(req: NextRequest) {
  try {
    const user = await requireUser(req)
    const body = await req.json()
    const primaryId = typeof body?.primaryId === 'string' ? body.primaryId : ''
    const secondaryId = typeof body?.secondaryId === 'string' ? body.secondaryId : ''
    if (!primaryId || !secondaryId) throw new HttpError(400, 'primaryId and secondaryId are required')
    if (primaryId === secondaryId) throw new HttpError(400, 'A contact cannot be merged with itself')

    const outcome = await db.$transaction(async (tx) => {
      const [primary, secondary] = await Promise.all([
        tx.contact.findUnique({ where: { id: primaryId } }),
        tx.contact.findUnique({ where: { id: secondaryId } }),
      ])
      // Same answer for "does not exist" and "not yours to see".
      const partners = await orgPartnerIds()
      if (!primary || !secondary || !canSee(primary, user.id, partners) || !canSee(secondary, user.id, partners)) {
        throw new HttpError(404, 'Not found')
      }
      if (primary.ownerId !== user.id || secondary.ownerId !== user.id) {
        throw new HttpError(403, 'Both contacts must be yours to merge them')
      }

      // a. Count the linked records before reassignment (audit + response).
      const [opportunities, captures, tasks, evidence] = await Promise.all([
        tx.opportunity.count({ where: { contactId: secondaryId } }),
        tx.inboxItem.count({ where: { contactId: secondaryId } }),
        tx.task.count({ where: { relatedType: 'CONTACT', relatedId: secondaryId } }),
        tx.evidence.count({ where: { subjectType: 'CONTACT', subjectId: secondaryId } }),
      ])

      // b. Reassign everything linked to the secondary (no owner filter — the
      //    person is the same, referential integrity wins).
      await tx.opportunity.updateMany({ where: { contactId: secondaryId }, data: { contactId: primaryId } })
      await tx.inboxItem.updateMany({ where: { contactId: secondaryId }, data: { contactId: primaryId } })
      await tx.task.updateMany({
        where: { relatedType: 'CONTACT', relatedId: secondaryId },
        data: { relatedId: primaryId },
      })
      await tx.evidence.updateMany({
        where: { subjectType: 'CONTACT', subjectId: secondaryId },
        data: { subjectId: primaryId },
      })

      // c. Relationships — retarget edges to the primary; collapse self-loops
      //    and parallel duplicates (strongest edge wins, ties keep the
      //    existing primary edge).
      const secEdges = await tx.relationship.findMany({
        where: { OR: [{ fromContactId: secondaryId }, { toContactId: secondaryId }] },
      })
      const priEdges = await tx.relationship.findMany({
        where: { OR: [{ fromContactId: primaryId }, { toContactId: primaryId }] },
      })
      // far endpoint → the edge currently linking it to the primary
      const primaryEdgeByOther = new Map<string, { id: string; strength: number }>()
      for (const edge of priEdges) {
        const other = edge.fromContactId === primaryId ? edge.toContactId : edge.fromContactId
        if (other === primaryId) continue // pre-existing self-loop — not this merge's concern
        primaryEdgeByOther.set(other, { id: edge.id, strength: edge.strength })
      }
      let movedEdgeCount = 0
      for (const edge of secEdges) {
        const other = edge.fromContactId === secondaryId ? edge.toContactId : edge.fromContactId
        const retarget = edge.fromContactId === secondaryId ? { fromContactId: primaryId } : { toContactId: primaryId }
        if (other === primaryId) {
          // Self-loop — both endpoints just became one person.
          await tx.relationship.delete({ where: { id: edge.id } })
          continue
        }
        const existing = primaryEdgeByOther.get(other)
        if (!existing) {
          await tx.relationship.update({ where: { id: edge.id }, data: retarget })
          primaryEdgeByOther.set(other, { id: edge.id, strength: edge.strength })
          movedEdgeCount++
        } else if (edge.strength > existing.strength) {
          // Secondary edge is strictly stronger — keep it, drop the weaker.
          await tx.relationship.delete({ where: { id: existing.id } })
          await tx.relationship.update({ where: { id: edge.id }, data: retarget })
          primaryEdgeByOther.set(other, { id: edge.id, strength: edge.strength })
          movedEdgeCount++
        } else {
          // Existing primary edge is stronger (or tied) — keep it, fold the edge away.
          await tx.relationship.delete({ where: { id: edge.id } })
        }
      }

      // d. Introductions — retarget both endpoints, then collapse duplicates.
      const movedIntroCount = await tx.introduction.count({
        where: { OR: [{ targetContactId: secondaryId }, { viaContactId: secondaryId }] },
      })
      await tx.introduction.updateMany({ where: { targetContactId: secondaryId }, data: { targetContactId: primaryId } })
      await tx.introduction.updateMany({ where: { viaContactId: secondaryId }, data: { viaContactId: primaryId } })
      const intros = await tx.introduction.findMany({
        // Both endpoints: via-side retargets can also collide with existing rows.
        where: { OR: [{ targetContactId: primaryId }, { viaContactId: primaryId }] },
        orderBy: { createdAt: 'desc' },
      })
      const introSeen = new Set<string>()
      const introDeleteIds = new Set<string>()
      for (const intro of intros) {
        if (intro.targetContactId === intro.viaContactId) {
          introDeleteIds.add(intro.id) // self-introductions are meaningless
          continue
        }
        const key = `${intro.targetContactId}|${intro.viaContactId}|${intro.opportunityId ?? ''}`
        if (introSeen.has(key)) introDeleteIds.add(intro.id) // older duplicate — newest kept
        else introSeen.add(key)
      }
      if (introDeleteIds.size > 0) {
        await tx.introduction.deleteMany({ where: { id: { in: [...introDeleteIds] } } })
      }

      // e. Field merge on the primary — fill gaps, NEVER overwrite.
      const title = pickStr(primary.title, secondary.title)
      const titleAr = pickStr(primary.titleAr, secondary.titleAr)
      const email = pickStr(primary.email, secondary.email)
      const phone = pickStr(primary.phone, secondary.phone)
      const city = pickStr(primary.city, secondary.city)
      const companyId = pickStr(primary.companyId, secondary.companyId)
      const language = primary.language?.trim() ? primary.language : secondary.language
      const notes = mergeNotes(primary.notes, secondary.notes, secondary.name)
      const notesAr = mergeNotes(primary.notesAr, secondary.notesAr, secondary.name)
      const tags = unionDedupe(parseStringArray(primary.tags), parseStringArray(secondary.tags))
      const visibility = primary.visibility === 'SHARED' || secondary.visibility === 'SHARED' ? 'SHARED' : 'PRIVATE'
      let droppedExternalRef: string | null = null
      const externalRef = primary.externalRef ? primary.externalRef : secondary.externalRef ?? null
      if (primary.externalRef && secondary.externalRef) droppedExternalRef = secondary.externalRef
      const source = primary.source ?? secondary.source ?? null

      // f. Aliases — keep the folded-in person findable under every former name.
      const primaryNameKey = primary.name.trim().toLowerCase()
      const aliasCandidates = [
        ...parseStringArray(primary.aliases),
        secondary.name,
        ...(secondary.nameAr ? [secondary.nameAr] : []),
        ...parseStringArray(secondary.aliases),
      ]
      const aliases: string[] = []
      const aliasSeen = new Set<string>()
      for (const candidate of aliasCandidates) {
        const alias = candidate.trim()
        if (!alias) continue
        const key = alias.toLowerCase()
        if (key === primaryNameKey || aliasSeen.has(key)) continue
        aliasSeen.add(key)
        aliases.push(alias)
      }

      // g. Delete the secondary BEFORE the primary update: adopting the
      //    secondary's externalRef would collide with @@unique([ownerId,
      //    externalRef]) while that row still exists.
      await tx.contact.delete({ where: { id: secondaryId } })
      const updatedPrimary = await tx.contact.update({
        where: { id: primaryId },
        data: {
          title,
          titleAr,
          email,
          phone,
          city,
          companyId,
          language,
          notes,
          notesAr,
          tags: JSON.stringify(tags),
          visibility,
          externalRef,
          source,
          aliases: JSON.stringify(aliases),
        },
      })

      return {
        updatedPrimary,
        secondary,
        aliases,
        counts: { opportunities, captures, tasks, evidence, relationships: movedEdgeCount, introductions: movedIntroCount },
        droppedExternalRef,
      }
    })

    // h. Audit + refresh broadcast — outside the transaction (audit swallows
    //    its own errors so the merge response never depends on it).
    await audit(user.id, 'contact.merge', 'Contact', primaryId, {
      mergedId: secondaryId,
      mergedName: outcome.secondary.name,
      aliases: outcome.aliases,
      counts: outcome.counts,
      droppedExternalRef: outcome.droppedExternalRef,
    })
    publishRefresh('*', ['contacts', 'opportunities', 'inbox', 'tasks'])

    return NextResponse.json({ contact: outcome.updatedPrimary, counts: outcome.counts })
  } catch (e) { return handleError(e, req) }
}
