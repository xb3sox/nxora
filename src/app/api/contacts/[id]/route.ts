import { NextRequest, NextResponse } from 'next/server'
import { db } from '@/lib/db'
import { requireUser, canSee, orgPartnerIds, handleError, HttpError, maskForViewer } from '@/lib/session'
import { audit } from '@/lib/audit'
import { publishRefresh } from '@/lib/events-bus'
import { assertLinkable, scrubLinked, visibleRefs } from '@/lib/related'
import { z } from 'zod'
import { parseBody, requiredText, optionalText, optionalId, optionalEnum, strictEnum, INVALID_BODY } from '@/lib/body'
import { LANGUAGES, VISIBILITIES } from '@/lib/enums'

const TEXT_FIELDS = ['title', 'email', 'phone', 'city', 'notes'] as const

const UpdateContact = z.object({
  name: requiredText('Name is required').optional(),
  title: optionalText,
  email: optionalText,
  phone: optionalText,
  city: optionalText,
  notes: optionalText,
  companyId: optionalId(),
  tags: z.array(z.string({ error: INVALID_BODY }), { error: INVALID_BODY }).nullish(),
  language: optionalEnum(LANGUAGES, 'Invalid language'),
  visibility: strictEnum(VISIBILITIES, 'Invalid visibility'),
})

async function loadVisibleContact(id: string, userId: string) {
  const partners = await orgPartnerIds()
  const contact = await db.contact.findUnique({
    where: { id },
    include: {
      company: true,
      owner: { select: { id: true, name: true, nameAr: true, hue: true } },
    },
  })
  if (!contact || !canSee(contact, userId, partners)) {
    throw new HttpError(404, 'Not found')
  }
  return { contact, partners }
}

/** GET /api/contacts/[id] — detail incl. relationships and relationship paths. */
export async function GET(req: NextRequest, ctx: { params: Promise<{ id: string }> }) {
  try {
    const user = await requireUser(req)
    const { id } = await ctx.params
    const { contact } = await loadVisibleContact(id, user.id)

    const rels = await db.relationship.findMany({
      where: { OR: [{ fromContactId: id }, { toContactId: id }] },
      orderBy: { strength: 'desc' },
    })
    const contactIds = [...new Set(rels.flatMap(r => [r.fromContactId, r.toContactId]))]
    const refs = await visibleRefs(user.id)
    const related = (await db.contact.findMany({
      where: { id: { in: contactIds }, OR: [{ ownerId: user.id }, { visibility: 'SHARED' }] },
      select: { id: true, name: true, nameAr: true, title: true, titleAr: true, companyId: true, company: { select: { id: true, name: true, nameAr: true } } },
    })).map(r => scrubLinked(r, refs))
    const nameOf = (cid: string) => related.find(r => r.id === cid)
    const edges = rels
      .map(r => ({ ...r, from: nameOf(r.fromContactId), to: nameOf(r.toContactId) }))
      .filter(r => r.from && r.to) // never leak existence of hidden contacts

    const opportunities = await db.opportunity.findMany({
      where: { contactId: id, OR: [{ ownerId: user.id }, { visibility: 'SHARED' }] },
      select: { id: true, title: true, titleAr: true, status: true, category: true },
    })

    return NextResponse.json({
      contact: scrubLinked(maskForViewer(contact, user.id), refs),
      relationships: edges,
      opportunities,
    })
  } catch (e) { return handleError(e, req) }
}

/** PATCH /api/contacts/[id] — owner-only edit; visibility change is audited. */
export async function PATCH(req: NextRequest, ctx: { params: Promise<{ id: string }> }) {
  try {
    const user = await requireUser(req)
    const { id } = await ctx.params
    const { contact } = await loadVisibleContact(id, user.id)
    if (contact.ownerId !== user.id) throw new HttpError(403, 'Only the owner can edit this contact')
    const body = await parseBody(req, UpdateContact)

    const data: Record<string, unknown> = {}
    if (body.name !== undefined) data.name = body.name
    for (const k of TEXT_FIELDS) {
      if (k in body) data[k] = body[k]?.trim() ?? null
    }
    if ('companyId' in body) {
      await assertLinkable('COMPANY', body.companyId, user.id, contact.companyId)
      data.companyId = body.companyId || null
    }
    if ('tags' in body) data.tags = JSON.stringify(body.tags ?? [])
    if ('language' in body) data.language = body.language === 'AR' ? 'AR' : 'EN'
    if (body.visibility !== undefined) data.visibility = body.visibility
    const updated = await db.contact.update({ where: { id }, data })
    await audit(user.id, 'contact.update', 'Contact', id, { changed: Object.keys(data), visibility: updated.visibility })
    publishRefresh('*', ['contacts'])
    return NextResponse.json({ contact: updated })
  } catch (e) { return handleError(e, req) }
}

/** DELETE /api/contacts/[id] — owner-only, audited. */
export async function DELETE(req: NextRequest, ctx: { params: Promise<{ id: string }> }) {
  try {
    const user = await requireUser(req)
    const { id } = await ctx.params
    const { contact } = await loadVisibleContact(id, user.id)
    if (contact.ownerId !== user.id) throw new HttpError(403, 'Only the owner can delete this contact')
    await db.relationship.deleteMany({ where: { OR: [{ fromContactId: id }, { toContactId: id }] } })
    // Introductions are meaningless without their contacts (FK is RESTRICT) — remove them with the contact.
    await db.introduction.deleteMany({ where: { OR: [{ targetContactId: id }, { viaContactId: id }] } })
    await db.contact.delete({ where: { id } })
    await audit(user.id, 'contact.delete', 'Contact', id, { name: contact.name })
    publishRefresh('*', ['contacts'])
    return NextResponse.json({ ok: true })
  } catch (e) { return handleError(e, req) }
}
