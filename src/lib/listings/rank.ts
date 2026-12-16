/**
 * Best-first order and one plain reason line for matches with a Haraj ad
 * (D69). Pure and deterministic: no network, no database, no AI (R7).
 *
 * Presentation only — the engine's score, its reasons and what is stored are
 * not touched. Read from fields the viewer already has (R1): the two
 * opportunities of the pair.
 *
 * Order, first difference decides:
 *  1. price — at or under the want's budget, then over it, then a price with
 *     no budget to compare, then no price;
 *  2. city — the same known city before anything else;
 *  3. amount — the bigger saving first (under budget), the smaller excess
 *     first (over budget), the lower price first (no budget);
 *  4. the newer ad first.
 */
import { formatMoney } from '@/lib/money'
import { toAsciiDigits } from '@/lib/listings/haraj-url'
import { isHarajSourced, normalizeArabic } from '@/lib/listings/fit'

type Record_ = Record<string, unknown>

/* ---------------------------------- cities --------------------------------- */

/**
 * Major Saudi cities: one key, its Arabic spellings and English names. A
 * fixed table — a city that is not here simply does not count.
 */
const CITIES: Record<string, string[]> = {
  // No bare "رياض": "رياض الخبراء" is another town.
  riyadh: ['الرياض', 'riyadh'],
  jeddah: ['جدة', 'جده', 'jeddah', 'jiddah', 'jedda'],
  makkah: ['مكة', 'مكه', 'makkah', 'mecca', 'makka'],
  // "مدينة" alone is the common noun ("مدينة الرياض"), so the article is required.
  madinah: ['المدينة', 'المدينة المنورة', 'madinah', 'medina', 'madina'],
  dammam: ['الدمام', 'دمام', 'dammam'],
  khobar: ['الخبر', 'khobar', 'alkhobar'],
  taif: ['الطائف', 'طائف', 'taif'],
  tabuk: ['تبوك', 'tabuk', 'tabouk'],
  buraydah: ['بريدة', 'buraydah', 'buraidah', 'buraida'],
  abha: ['أبها', 'abha'],
  hail: ['حائل', 'حايل', 'hail', 'hayil'],
  jizan: ['جازان', 'جيزان', 'jizan', 'jazan'],
  najran: ['نجران', 'najran'],
  jubail: ['الجبيل', 'جبيل', 'jubail'],
  yanbu: ['ينبع', 'yanbu'],
  ahsa: ['الأحساء', 'الاحساء', 'أحساء', 'الحسا', 'الهفوف', 'ahsa', 'alahsa', 'hasa', 'hofuf'],
  'khamis-mushait': ['خميس مشيط', 'khamis mushait', 'khamis mushayt'],
  qassim: ['القصيم', 'قصيم', 'qassim', 'qaseem'],
}

/** Words of a place text: Arabic-normalised, lower-cased, split on anything that is not a letter or digit. */
const placeWords = (text: string) => normalizeArabic(toAsciiDigits(text)).split(/[^\p{L}\p{N}]+/u).filter(Boolean)

const CITY_ALIASES: Array<{ key: string; words: string[] }> = Object.entries(CITIES)
  .flatMap(([key, names]) => names.map(name => ({ key, words: placeWords(name) })))

/** Before a city name these make it a road or a district ("طريق مكة", "حي الرياض"), in the normalised form. */
const NAMED_AFTER_BEFORE = new Set(['طريق', 'شارع', 'حي', 'street', 'road', 'st'])
/** After a city name these make it a road ("Hail Street"). */
const NAMED_AFTER_AFTER = new Set(['street', 'road', 'st'])
/** The parts of a location: "حي الرياض، جدة" and "King Fahd Road, Riyadh" are two parts each. */
const placeParts = (text: string) => text.split(/[,،;|/\n]+|\s[-–—]\s/u)

/**
 * The known cities a free-text location names, as whole words ("Riyadh /
 * Dammam" names two). A road or a district named after a city is not the
 * city: "طريق مكة", "حي الرياض", "Hail Street" name none. The words are read
 * inside one part of the location, so "King Fahd Road, Riyadh" is Riyadh.
 */
export function cityKeys(location: unknown): Set<string> {
  const keys = new Set<string>()
  if (typeof location !== 'string') return keys
  for (const part of placeParts(location)) {
    const ws = placeWords(part)
    for (const { key, words } of CITY_ALIASES) {
      for (let i = 0; i + words.length <= ws.length; i++) {
        if (!words.every((w, j) => ws[i + j] === w)) continue
        if (NAMED_AFTER_BEFORE.has(ws[i - 1] ?? '') || NAMED_AFTER_AFTER.has(ws[i + words.length] ?? '')) continue
        keys.add(key)
        break
      }
    }
  }
  return keys
}

/** True when both locations name one known city. */
export function sameCity(a: unknown, b: unknown): boolean {
  const other = cityKeys(b)
  return [...cityKeys(a)].some(k => other.has(k))
}

/* ----------------------------------- fit ----------------------------------- */

/** What the order and the reason line are made of — computed, never stored. */
export interface HarajFit {
  /** The seller's asking price in minor units; null when not given. */
  priceCents: number | null
  /** Budget minus price in minor units (R2): positive = under budget, negative = over; null when either is unknown or the currencies differ. */
  savingCents: number | null
  currency: string
  sameCity: boolean
  /** Creation time of the (newest) Haraj ad of the pair, ms. */
  adAt: number
}

const amount = (v: unknown) => (typeof v === 'number' && Number.isInteger(v) && v > 0 ? v : null)
const time = (v: unknown) => {
  const t = v instanceof Date ? v.getTime() : typeof v === 'string' ? Date.parse(v) : NaN
  return Number.isFinite(t) ? t : 0
}

/** The fit of a pair with a Haraj-sourced side; null for any other pair. */
export function harajFit(a: Record_, b: Record_): HarajFit | null {
  const ads = [a, b].filter(isHarajSourced)
  if (ads.length === 0) return null
  const buyer = a.category === 'BUYER' ? a : b.category === 'BUYER' ? b : null
  const seller = a.category === 'SELLER' ? a : b.category === 'SELLER' ? b : null
  const priceCents = seller ? amount(seller.budgetCents) : null
  const budget = buyer ? amount(buyer.budgetCents) : null
  const sameCurrency = !!buyer && !!seller && typeof buyer.currency === 'string' && buyer.currency === seller.currency
  return {
    priceCents,
    savingCents: priceCents !== null && budget !== null && sameCurrency ? budget - priceCents : null,
    currency: typeof seller?.currency === 'string' ? seller.currency : 'SAR',
    sameCity: sameCity(a.location, b.location),
    adAt: Math.max(...ads.map(o => time(o.createdAt))),
  }
}

/** 0 within budget · 1 over budget · 2 price without a budget · 3 no price. */
const tier = (f: HarajFit) => (f.savingCents !== null ? (f.savingCents >= 0 ? 0 : 1) : f.priceCents !== null ? 2 : 3)

/** Best first (negative when `x` goes before `y`). */
export function compareHarajFit(x: HarajFit, y: HarajFit): number {
  const [tx, ty] = [tier(x), tier(y)]
  if (tx !== ty) return tx - ty
  if (x.sameCity !== y.sameCity) return x.sameCity ? -1 : 1
  // Tiers 0 and 1: the larger (budget − price) first; tier 2: the lower price first.
  if (tx <= 1 && x.savingCents !== y.savingCents) return y.savingCents! - x.savingCents!
  if (tx === 2 && x.priceCents !== y.priceCents) return x.priceCents! - y.priceCents!
  return y.adAt - x.adAt
}

/**
 * Put the rows that have a fit best first WITHOUT moving any other row: the
 * positions held by Haraj rows stay Haraj rows, in best-first order. Rows are
 * compared only inside one group (`groupOf`, e.g. the match status).
 */
export function orderHarajBestFirst<T>(rows: T[], fitOf: (row: T) => HarajFit | null | undefined, groupOf: (row: T) => string = () => ''): T[] {
  const out = [...rows]
  const slots = new Map<string, number[]>()
  rows.forEach((row, i) => {
    if (!fitOf(row)) return
    const group = groupOf(row)
    slots.set(group, [...(slots.get(group) ?? []), i])
  })
  for (const indexes of slots.values()) {
    const sorted = indexes
      .map(i => rows[i])
      .map((row, at) => ({ row, at }))
      .sort((p, q) => compareHarajFit(fitOf(p.row)!, fitOf(q.row)!) || p.at - q.at)
    indexes.forEach((i, n) => { out[i] = sorted[n].row })
  }
  return out
}

/* ------------------------------- reason line ------------------------------- */

const TEXT = {
  under: { en: '{amount} under budget', ar: 'أقل من الميزانية بـ {amount}' },
  at: { en: 'at budget', ar: 'بسعر الميزانية' },
  over: { en: '{amount} over budget', ar: 'أعلى من الميزانية بـ {amount}' },
  noPrice: { en: 'price not listed', ar: 'السعر غير مذكور' },
  sameCity: { en: 'same city', ar: 'نفس المدينة' },
} as const

/**
 * One short line that says why the ad is placed where it is:
 * "SAR 12,500 under budget · same city". Amounts go through `formatMoney`
 * (integer minor units, R2). A price with no budget to compare is shown as it is.
 */
export function harajReason(fit: HarajFit, lang: 'en' | 'ar'): string {
  const money = (cents: number) => formatMoney(cents, fit.currency, lang)
  const parts: string[] = []
  if (fit.savingCents !== null) {
    // The amount goes in through a function: as a replacement string, "$&" in it would be read as a pattern.
    const { savingCents } = fit
    if (savingCents > 0) parts.push(TEXT.under[lang].replace('{amount}', () => money(savingCents)))
    else if (savingCents === 0) parts.push(TEXT.at[lang])
    else parts.push(TEXT.over[lang].replace('{amount}', () => money(-savingCents)))
  } else if (fit.priceCents !== null) {
    parts.push(money(fit.priceCents))
  } else {
    parts.push(TEXT.noPrice[lang])
  }
  if (fit.sameCity) parts.push(TEXT.sameCity[lang])
  return parts.join(' · ')
}
