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

/**
 * Largest amount the Int money columns hold (signed 32-bit, D51):
 * 2,147,483,647 minor units = 21,474,836.47 major units. Anything larger is
 * refused at the API boundary with a 400 instead of failing in the database.
 */
export const MAX_MINOR_UNITS = 2_147_483_647
export const MAX_MAJOR_LABEL = '21,474,836.47'

const DECIMAL = /^[+-]?(\d+\.?\d*|\.\d+)(e[+-]?\d+)?$/i

/**
 * Boundary conversion: a major-unit amount as sent by a client (number or
 * numeric string) to integer minor units. Null when it is not a finite
 * decimal number. The only place a non-integer amount is ever touched.
 */
export function toMinorUnits(input: unknown): number | null {
  let major: number
  if (typeof input === 'number') major = input
  else if (typeof input === 'string' && DECIMAL.test(input.trim())) major = Number(input.trim())
  else return null
  if (!Number.isFinite(major)) return null
  const cents = Math.round(major * 100)
  return Object.is(cents, -0) ? 0 : cents
}

/** True when a minor-unit amount fits the Int money columns (either sign). */
export function fitsMinorUnits(cents: number): boolean {
  return Number.isSafeInteger(cents) && Math.abs(cents) <= MAX_MINOR_UNITS
}
