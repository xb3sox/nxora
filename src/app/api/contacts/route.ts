import { NextRequest, NextResponse } from 'next/server'
import { db } from '@/lib/db'
import { requireUser, canSee, orgPartnerIds, handleError, maskForViewer } from '@/lib/session'
import { audit } from '@/lib/audit'
import { publishRefresh } from '@/lib/events-bus'
import { assertLinkable, scrubLinked, visibleRefs } from '@/lib/related'
import { z } from 'zod'
import { parseBody, requiredText, optionalText, optionalId, optionalEnum, INVALID_BODY } from '@/lib/body'
import { LANGUAGES, VISIBILITIES } from '@/lib/enums'

const CreateContact = z.object({
  name: requiredText('Name is required'),
  title: optionalText,
  email: optionalText,
  phone: optionalText,
  city: optionalText,
  notes: optionalText,
  companyId: optionalId(),
  tags: z.array(z.string({ error: INVALID_BODY }), { error: INVALID_BODY }).nullish(),
  language: optionalEnum(LANGUAGES, 'Invalid language'),
  visibility: optionalEnum(VISIBILITIES, 'Invalid visibility'),
})

/** Aliases are stored as a JSON string array — parse defensively for search. */
function parseAliases(raw: string | null | undefined): string[] {
  try {
    const parsed: unknown = JSON.parse(raw || '[]')
    return Array.isArray(parsed) ? parsed.filter((v): v is string => typeof v === 'string') : []
  } catch {
    return []
  }
}

/**
 * GET /api/contacts?q=&tag=
 * Permission-aware list: PRIVATE records visible to owner only,
 * SHARED records visible to the partner group. Private notes masked.
 */
export async function GET(req: NextRequest) {
  try {
    const user = await requireUser(req)
    const partners = await orgPartnerIds()
    const q = req.nextUrl.searchParams.get('q')?.trim().toLowerCase()
    const tag = req.nextUrl.searchParams.get('tag')?.trim()

    const rows = await db.contact.findMany({
      where: {
        OR: [{ ownerId: user.id }, { visibility: 'SHARED' }],
      },
      include: { company: { select: { id: true, name: true, nameAr: true } }, owner: { select: { id: true, name: true, nameAr: true, hue: true } } },
      orderBy: { updatedAt: 'desc' },
    })

    const refs = await visibleRefs(user.id)
    let visible = rows.filter(r => canSee(r, user.id, partners)).map(r => scrubLinked(r, refs))
    if (q) {
      visible = visible.filter(r =>
        [r.name, r.title, r.email, r.phone, r.city, r.company?.name, ...parseAliases(r.aliases)]
          .filter(Boolean)
          .some(v => String(v).toLowerCase().includes(q))
      )
    }
    if (tag) visible = visible.filter(r => (JSON.parse(r.tags || '[]') as string[]).includes(tag))

    // Semantic last activity (register #12): the newest of the user's own
    // captures from this person, opportunities they are the counterpart of
    // (visible ones only), and the record's own edit. Owner-scoped by design —
    // a capture is the capturing partner's private signal, so each partner
    // sees their own truth on a shared contact card (privacy boundaries both
    // directions).
    const ids = visible.map(r => r.id)
    const noCaptures = [] as Array<{ contactId: string | null; _max: { receivedAt: Date | null }; _count: { _all: number } }>
    const noOpps = [] as Array<{ contactId: string | null; _max: { updatedAt: Date | null }; _count: { _all: number } }>
    const noTasks = [] as Array<{ relatedId: string | null; _count: { _all: number } }>
    const [captures, opps, taskCounts] = ids.length
      ? await Promise.all([
          db.inboxItem.groupBy({
            by: ['contactId'],
            _max: { receivedAt: true },
            _count: { _all: true },
            where: { contactId: { in: ids }, ownerId: user.id },
          }),
          db.opportunity.groupBy({
            by: ['contactId'],
            _max: { updatedAt: true },
            _count: { _all: true },
            where: { contactId: { in: ids }, OR: [{ ownerId: user.id }, { visibility: 'SHARED' }] },
          }),
          db.task.groupBy({
            by: ['relatedId'],
            _count: { _all: true },
            where: { relatedType: 'CONTACT', relatedId: { in: ids }, OR: [{ assigneeId: user.id }, { createdById: user.id }] },
          }),
        ])
      : ([noCaptures, noOpps, noTasks] as const)
    const lastCapture = new Map(captures.map(c => [c.contactId as string, c._max.receivedAt as Date]))
    const lastOpp = new Map(opps.map(o => [o.contactId as string, o._max.updatedAt as Date]))
    const captureCountBy = new Map(captures.map(c => [c.contactId as string, c._count._all]))
    const opportunityCountBy = new Map(opps.map(o => [o.contactId as string, o._count._all]))
    const taskCountBy = new Map(taskCounts.map(t => [t.relatedId as string, t._count._all]))

    // Mask private notes for non-owners (defense in depth beyond SELECT scoping).
    const safe = visible.map(r => {
      const capAt = lastCapture.get(r.id) ?? null
      const oppAt = lastOpp.get(r.id) ?? null
      const newest = Math.max(capAt?.getTime() ?? 0, oppAt?.getTime() ?? 0, r.updatedAt.getTime())
      const lastActivityKind: 'capture' | 'opportunity' | 'edit' =
        newest === capAt?.getTime() ? 'capture' : newest === oppAt?.getTime() ? 'opportunity' : 'edit'
      return {
        ...maskForViewer(r, user.id),
        lastActivityAt: new Date(newest).toISOString(),
        lastActivityKind,
        captureCount: captureCountBy.get(r.id) ?? null,
        opportunityCount: opportunityCountBy.get(r.id) ?? null,
        taskCount: taskCountBy.get(r.id) ?? null,
      }
    })
    return NextResponse.json({ contacts: safe })
  } catch (e) { return handleError(e, req) }
}

/** POST /api/contacts — create with minimal mandatory fields. */
export async function POST(req: NextRequest) {
  try {
    const user = await requireUser(req)
    const body = await parseBody(req, CreateContact)
    await assertLinkable('COMPANY', body.companyId, user.id)
    const contact = await db.contact.create({
      data: {
        name: body.name,
        title: body.title?.trim() || null,
        email: body.email?.trim() || null,
        phone: body.phone?.trim() || null,
        city: body.city?.trim() || null,
        companyId: body.companyId || null,
        tags: JSON.stringify(body.tags ?? []),
        notes: body.notes?.trim() || null,
        language: body.language === 'AR' ? 'AR' : 'EN',
        ownerId: user.id,
        visibility: body.visibility === 'SHARED' ? 'SHARED' : 'PRIVATE',
      },
    })
    await audit(user.id, 'contact.create', 'Contact', contact.id, { name: contact.name, visibility: contact.visibility })
    publishRefresh('*', ['contacts'])
    return NextResponse.json({ contact }, { status: 201 })
  } catch (e) { return handleError(e, req) }
}
