import { NextRequest, NextResponse } from 'next/server'
import { db } from '@/lib/db'
import { requireUser, canSee, orgPartnerIds, handleError, HttpError } from '@/lib/session'
import { audit } from '@/lib/audit'
import { publishRefresh } from '@/lib/events-bus'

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

    let visible = rows.filter(r => canSee(r, user.id, partners))
    if (q) {
      visible = visible.filter(r =>
        [r.name, r.title, r.email, r.phone, r.city, r.company?.name]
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
    const noCaptures = [] as Array<{ contactId: string | null; _max: { receivedAt: Date | null } }>
    const noOpps = [] as Array<{ contactId: string | null; _max: { updatedAt: Date | null } }>
    const [captures, opps] = ids.length
      ? await Promise.all([
          db.inboxItem.groupBy({
            by: ['contactId'],
            _max: { receivedAt: true },
            where: { contactId: { in: ids }, ownerId: user.id },
          }),
          db.opportunity.groupBy({
            by: ['contactId'],
            _max: { updatedAt: true },
            where: { contactId: { in: ids }, OR: [{ ownerId: user.id }, { visibility: 'SHARED' }] },
          }),
        ])
      : ([noCaptures, noOpps] as const)
    const lastCapture = new Map(captures.map(c => [c.contactId as string, c._max.receivedAt as Date]))
    const lastOpp = new Map(opps.map(o => [o.contactId as string, o._max.updatedAt as Date]))

    // Mask private notes for non-owners (defense in depth beyond SELECT scoping).
    const safe = visible.map(r => {
      const capAt = lastCapture.get(r.id) ?? null
      const oppAt = lastOpp.get(r.id) ?? null
      const newest = Math.max(capAt?.getTime() ?? 0, oppAt?.getTime() ?? 0, r.updatedAt.getTime())
      const lastActivityKind: 'capture' | 'opportunity' | 'edit' =
        newest === capAt?.getTime() ? 'capture' : newest === oppAt?.getTime() ? 'opportunity' : 'edit'
      return {
        ...r,
        notes: r.ownerId === user.id ? r.notes : undefined,
        lastActivityAt: new Date(newest).toISOString(),
        lastActivityKind,
      }
    })
    return NextResponse.json({ contacts: safe })
  } catch (e) { return handleError(e, req) }
}

/** POST /api/contacts — create with minimal mandatory fields. */
export async function POST(req: NextRequest) {
  try {
    const user = await requireUser(req)
    const body = await req.json()
    if (!body?.name || typeof body.name !== 'string' || !body.name.trim()) {
      throw new HttpError(400, 'Name is required')
    }
    const contact = await db.contact.create({
      data: {
        name: body.name.trim(),
        title: body.title?.trim() || null,
        email: body.email?.trim() || null,
        phone: body.phone?.trim() || null,
        city: body.city?.trim() || null,
        companyId: body.companyId || null,
        tags: JSON.stringify(Array.isArray(body.tags) ? body.tags : []),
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
