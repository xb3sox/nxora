import { NextRequest } from 'next/server'
import { requireUser, handleError } from '@/lib/session'
import { visibleDeals } from '@/lib/list-queries'
import { toCsv, csvMajor, csvFilename, csvResponse, csvStatusLabel } from '@/lib/csv'
import { biText, type Lang } from '@/lib/i18n'

/**
 * GET /api/deals/export?lang= — the visible deal list as CSV (B2). Same auth
 * and the same owner-or-participant scoping as GET /api/deals (one shared
 * helper — never a second copy of the rules; the list route takes no filters,
 * so neither does the export). UTF-8 with BOM so Excel renders Arabic;
 * RFC-4180 escaping; dated attachment filename. Settlement progress = ledger
 * sums (PAYMENT = collected from the counterparty, EARNED = confirmed
 * commission), the same math the deal detail route reports.
 */

/** Column headers — the export format spec, bilingual per the requesting
 *  language (`lang=ar` localizes headers and the biText name picks). */
const H = {
  titleEn: { en: 'Title (EN)', ar: 'العنوان (إنجليزي)' },
  titleAr: { en: 'Title (AR)', ar: 'العنوان (عربي)' },
  status: { en: 'Status', ar: 'الحالة' },
  value: { en: 'Value', ar: 'القيمة' },
  currency: { en: 'Currency', ar: 'العملة' },
  counterparty: { en: 'Counterparty', ar: 'الطرف المقابل' },
  owner: { en: 'Owner', ar: 'المالك' },
  collected: { en: 'Collected', ar: 'المُحصَّل' },
  earned: { en: 'Earned', ar: 'المكتسَب' },
  created: { en: 'Created', ar: 'تاريخ الإنشاء' },
  closed: { en: 'Closed', ar: 'تاريخ الإغلاق' },
} as const

const headerRow = (lang: Lang) => [
  H.titleEn[lang], H.titleAr[lang], H.status[lang], H.value[lang], H.currency[lang],
  H.counterparty[lang], H.owner[lang], H.collected[lang], H.earned[lang],
  H.created[lang], H.closed[lang],
]

export async function GET(req: NextRequest) {
  try {
    const user = await requireUser(req)
    const lang: Lang = req.nextUrl.searchParams.get('lang') === 'ar' ? 'ar' : 'en'

    const deals = await visibleDeals(user.id)

    const csv = toCsv([
      headerRow(lang),
      ...deals.map((d) => {
        // Settlement progress from the append-only ledger — integer sums only.
        const collected = d.ledger.filter((e) => e.type === 'PAYMENT').reduce((s, e) => s + e.amountCents, 0)
        const earned = d.ledger.filter((e) => e.type === 'EARNED').reduce((s, e) => s + e.amountCents, 0)
        return [
          d.title,
          d.titleAr ?? '',
          csvStatusLabel(d.status, lang),
          csvMajor(d.valueCents),
          d.currency,
          biText(lang, d.counterparty, d.counterpartyAr) ?? '',
          biText(lang, d.owner?.name, d.owner?.nameAr) ?? '',
          csvMajor(collected),
          csvMajor(earned),
          d.createdAt.toISOString(),
          d.closedAt ? d.closedAt.toISOString() : '',
        ]
      }),
    ])

    return csvResponse(csvFilename('deals'), csv)
  } catch (e) { return handleError(e, req) }
}
