import { NextRequest, NextResponse } from 'next/server'
import { z } from 'zod'
import { Prisma } from '@prisma/client'
import { db } from '@/lib/db'
import { requireUser, canSee, orgPartnerIds, handleError, HttpError } from '@/lib/session'
import { audit } from '@/lib/audit'
import { parseBody, requiredText, optionalText } from '@/lib/body'
import { EVIDENCE_SUBJECT_TYPES } from '@/lib/enums'

const CreateEvidence = z.object({
  content: requiredText('Content is required'),
  subjectType: z.enum(EVIDENCE_SUBJECT_TYPES, { error: 'Invalid subject type' }),
  // Anything that is not the id of a subject the author can see is a 404 below.
  subjectId: z.unknown().optional(),
  kind: optionalText,
  sourceRef: optionalText,
})

/**
 * GET /api/evidence?subjectType=&subjectId=
 * Evidence is filtered by the VISIBILITY OF ITS SUBJECT. Evidence attached to
 * a PRIVATE opportunity/contact/deal is never exposed to the other partner —
 * no indirect discovery of private information through evidence.
 */
export async function GET(req: NextRequest) {
  try {
    const user = await requireUser(req)
    const partners = await orgPartnerIds()
    const sp = req.nextUrl.searchParams
    const subjectType = sp.get('subjectType')
    const subjectId = sp.get('subjectId')

    const where: Prisma.EvidenceWhereInput = {}
    if (subjectType && subjectId) {
      where.subjectType = subjectType
      where.subjectId = subjectId
    }
    const rows = await db.evidence.findMany({ where, orderBy: { createdAt: 'desc' }, take: 200 })

    // Subject-based visibility check.
    const visible = await filterBySubjectAccess(rows, user.id, partners)
    return NextResponse.json({ evidence: visible })
  } catch (e) { return handleError(e, req) }
}

async function filterBySubjectAccess(
  rows: Array<{ id: string; subjectType: string; subjectId: string; ownerId?: string }>,
  userId: string,
  partners: string[]
) {
  const subjectKeys = [...new Set(rows.map(r => `${r.subjectType}:${r.subjectId}`))]
  const allowed = new Set<string>()

  for (const key of subjectKeys) {
    const [type, id] = key.split(':')
    let record: { ownerId: string; visibility: string } | null = null
    switch (type) {
      case 'OPPORTUNITY':
        record = await db.opportunity.findUnique({ where: { id }, select: { ownerId: true, visibility: true } })
        break
      case 'CONTACT':
        record = await db.contact.findUnique({ where: { id }, select: { ownerId: true, visibility: true } })
        break
      case 'COMPANY':
        record = await db.company.findUnique({ where: { id }, select: { ownerId: true, visibility: true } })
        break
      case 'DEAL': {
        const deal = await db.deal.findUnique({
          where: { id },
          select: { ownerId: true, participants: { select: { userId: true } } },
        })
        if (deal) {
          const participates = deal.ownerId === userId || deal.participants.some(p => p.userId === userId)
          if (participates) allowed.add(key)
        }
        continue
      }
      case 'INBOX': {
        const inbox = await db.inboxItem.findUnique({ where: { id }, select: { ownerId: true } })
        if (inbox) {
          record = { ownerId: inbox.ownerId, visibility: 'PRIVATE' } // inbox items are owner-scoped
        }
        break
      }
      default:
        break
    }
    if (record && canSee(record, userId, partners)) allowed.add(key)
  }

  return rows.filter(r => allowed.has(`${r.subjectType}:${r.subjectId}`))
}

/** POST /api/evidence — attach user-provided evidence to an accessible subject. */
export async function POST(req: NextRequest) {
  try {
    const user = await requireUser(req)
    const partners = await orgPartnerIds()
    const body = await parseBody(req, CreateEvidence)
    const subjectId = body.subjectId
    if (typeof subjectId !== 'string' || !subjectId) throw new HttpError(404, 'Subject not found')

    // The author must be able to see the subject they attach evidence to.
    const probe = await filterBySubjectAccess(
      [{ id: 'probe', subjectType: body.subjectType, subjectId }],
      user.id,
      partners
    )
    if (probe.length === 0) throw new HttpError(404, 'Subject not found')

    const evidence = await db.evidence.create({
      data: {
        subjectType: body.subjectType,
        subjectId,
        kind: body.kind ?? 'note',
        content: body.content,
        sourceRef: body.sourceRef?.trim() || null,
        origin: 'USER_PROVIDED',
        status: 'UNVERIFIED',
        createdBy: user.id,
      },
    })
    await audit(user.id, 'evidence.create', 'Evidence', evidence.id, { subjectType: body.subjectType, subjectId })
    return NextResponse.json({ evidence }, { status: 201 })
  } catch (e) { return handleError(e, req) }
}
