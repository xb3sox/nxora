import { NextRequest } from 'next/server'
import { requireUser, handleError } from '@/lib/session'
import { visibleOpportunities } from '@/lib/list-queries'
import { toCsv, csvMajor, csvFilename, csvResponse, csvStatusLabel } from '@/lib/csv'
import { makeT, biText, sourceLabel, type Lang } from '@/lib/i18n'

/**
 * GET /api/opportunities/export?q=&status=&category=&lang= — the visible list
 * as CSV (B2). Same auth, same visibility scoping and the same filters as
 * GET /api/opportunities (one shared helper — never a second copy of the
 * rules). UTF-8 with BOM so Excel renders Arabic; RFC-4180 escaping; dated
 * attachment filename. Seed-scale lists: all visible rows, no pagination.
 */

/** Column headers — the export format spec, bilingual per the requesting
 *  language (`lang=ar` localizes headers and the biText name picks). */
const H = {
  titleEn: { en: 'Title (EN)', ar: 'العنوان (إنجليزي)' },
  titleAr: { en: 'Title (AR)', ar: 'العنوان (عربي)' },
  status: { en: 'Status', ar: 'الحالة' },
  value: { en: 'Value', ar: 'القيمة' },
  currency: { en: 'Currency', ar: 'العملة' },
  contact: { en: 'Contact', ar: 'جهة الاتصال' },
  company: { en: 'Company', ar: 'الشركة' },
  owner: { en: 'Owner', ar: 'المالك' },
  created: { en: 'Created', ar: 'تاريخ الإنشاء' },
  updated: { en: 'Updated', ar: 'آخر تحديث' },
  visibility: { en: 'Visibility', ar: 'الظهور' },
  source: { en: 'Source', ar: 'المصدر' },
} as const

const headerRow = (lang: Lang) => [
  H.titleEn[lang], H.titleAr[lang], H.status[lang], H.value[lang], H.currency[lang],
  H.contact[lang], H.company[lang], H.owner[lang], H.created[lang], H.updated[lang],
  H.visibility[lang], H.source[lang],
]

export async function GET(req: NextRequest) {
  try {
    const user = await requireUser(req)
    const sp = req.nextUrl.searchParams
    const lang: Lang = sp.get('lang') === 'ar' ? 'ar' : 'en'
    const t = makeT(lang)

    const rows = await visibleOpportunities(user.id, {
      q: sp.get('q'),
      status: sp.get('status'),
      category: sp.get('category'),
    })

    const csv = toCsv([
      headerRow(lang),
      ...rows.map((r) => [
        r.title,
        r.titleAr ?? '',
        csvStatusLabel(r.status, lang),
        csvMajor(r.budgetCents),
        r.currency,
        biText(lang, r.contact?.name, r.contact?.nameAr) ?? '',
        biText(lang, r.contact?.company?.name, r.contact?.company?.nameAr) ?? '',
        biText(lang, r.owner?.name, r.owner?.nameAr) ?? '',
        r.createdAt.toISOString(),
        r.updatedAt.toISOString(),
        t(r.visibility === 'SHARED' ? 'shared' : 'private'),
        sourceLabel(r.source, lang),
      ]),
    ])

    return csvResponse(csvFilename('opportunities'), csv)
  } catch (e) { return handleError(e, req) }
}
