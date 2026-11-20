import { NextRequest, NextResponse } from 'next/server'
import { db } from '@/lib/db'
import { requireUser, canSee, orgPartnerIds, handleError, HttpError } from '@/lib/session'
import { audit } from '@/lib/audit'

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

    // Mask private notes for non-owners (defense in depth beyond SELECT scoping).
    const safe = visible.map(r => ({
      ...r,
      notes: r.ownerId === user.id ? r.notes : undefined,
    }))
    return NextResponse.json({ contacts: safe })
  } catch (e) { return handleError(e) }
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
    return NextResponse.json({ contact }, { status: 201 })
  } catch (e) { return handleError(e) }
}
