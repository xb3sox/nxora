import { NextRequest, NextResponse } from 'next/server'
import { db } from '@/lib/db'
import { requireUser, canSee, orgPartnerIds, handleError } from '@/lib/session'
import { audit } from '@/lib/audit'
import { publishRefresh } from '@/lib/events-bus'
import { z } from 'zod'
import { parseBody, requiredText, optionalText, optionalEnum } from '@/lib/body'
import { VISIBILITIES } from '@/lib/enums'

const CreateCompany = z.object({
  name: requiredText('Name is required'),
  industry: optionalText,
  location: optionalText,
  website: optionalText,
  visibility: optionalEnum(VISIBILITIES, 'Invalid visibility'),
})

/** GET /api/companies — visible companies with contact counts. */
export async function GET(req: NextRequest) {
  try {
    const user = await requireUser(req)
    const partners = await orgPartnerIds()
    const rows = await db.company.findMany({
      include: {
        owner: { select: { id: true, name: true, nameAr: true, hue: true } },
        contacts: { select: { id: true, name: true, nameAr: true, title: true, titleAr: true, visibility: true, ownerId: true } },
      },
      orderBy: { name: 'asc' },
    })
    const visible = rows
      .filter(r => canSee(r, user.id, partners))
      .map(r => ({
        ...r,
        contacts: r.contacts.filter(c => canSee(c, user.id, partners)),
      }))
    return NextResponse.json({ companies: visible })
  } catch (e) { return handleError(e, req) }
}

/** POST /api/companies */
export async function POST(req: NextRequest) {
  try {
    const user = await requireUser(req)
    const body = await parseBody(req, CreateCompany)
    const company = await db.company.create({
      data: {
        name: body.name,
        industry: body.industry?.trim() || null,
        location: body.location?.trim() || null,
        website: body.website?.trim() || null,
        ownerId: user.id,
        visibility: body.visibility === 'PRIVATE' ? 'PRIVATE' : 'SHARED',
      },
    })
    await audit(user.id, 'company.create', 'Company', company.id, { name: company.name })
    publishRefresh('*', ['contacts'])
    return NextResponse.json({ company }, { status: 201 })
  } catch (e) { return handleError(e, req) }
}
