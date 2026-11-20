/**
 * Decimal-safe money helpers. All amounts are integer minor units
 * (halalas for SAR, cents otherwise). Never use floats for money.
 */

const CURRENCY_SYMBOLS: Record<string, string> = {
  SAR: 'SAR',
  USD: '$',
  EUR: '€',
  AED: 'AED',
  KWD: 'KWD',
  GBP: '£',
}

/** Arabic-script symbols — used for ar locale so the currency never mixes scripts
 *  with Arabic-Indic digits (ر.س ٤٬٠٠٠, never SAR ٤٬٠٠٠). */
const CURRENCY_SYMBOLS_AR: Record<string, string> = {
  SAR: 'ر.س',
  AED: 'د.إ',
  KWD: 'د.ك',
}

/**
 * Format a major-unit amount (SAR 4250.00, not halalas). Whole amounts stay
 * clean (4,250,000); fractional amounts always carry a consistent two-digit
 * fraction (26,562.50) — never a lone halala digit. Shared by static money
 * rendering AND animated CountUp frames (intermediate spring values included).
 */
export function formatMajor(major: number, locale = 'en'): string {
  const hasFraction = Math.round(major * 100) % 100 !== 0
  return major.toLocaleString(locale === 'ar' ? 'ar-SA' : 'en-US', {
    minimumFractionDigits: hasFraction ? 2 : 0,
    maximumFractionDigits: 2,
  })
}

export function formatMoney(cents: number, currency = 'SAR', locale = 'en'): string {
  let symbol = CURRENCY_SYMBOLS[currency] ?? currency
  if (locale === 'ar') symbol = CURRENCY_SYMBOLS_AR[currency] ?? symbol
  const formatted = formatMajor(cents / 100, locale)
  if (symbol.length > 1) return `${symbol} ${formatted}`
  return `${symbol}${formatted}`
}

/**
 * Display label for a currency code in selection/annotation contexts (NOT
 * money amounts — use formatMoney there): Arabic-script symbols in AR
 * (SAR → ر.س), the ISO code otherwise.
 */
export function currencyLabel(code: string, locale: 'en' | 'ar' = 'en'): string {
  return locale === 'ar' ? CURRENCY_SYMBOLS_AR[code] ?? code : code
}

/** Exact percentage of integer amount (banker-safe: floor to minor unit). */
export function percentOf(amountCents: number, percent: number): number {
  return Math.floor((amountCents * percent) / 100)
}
