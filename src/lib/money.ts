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

export function formatMoney(cents: number, currency = 'SAR', locale = 'en'): string {
  const major = cents / 100
  const symbol = CURRENCY_SYMBOLS[currency] ?? currency
  const formatted = major.toLocaleString(locale === 'ar' ? 'ar-SA' : 'en-US', {
    minimumFractionDigits: 0,
    maximumFractionDigits: 2,
  })
  if (symbol.length > 1) return `${symbol} ${formatted}`
  return `${symbol}${formatted}`
}

/** Exact percentage of integer amount (banker-safe: floor to minor unit). */
export function percentOf(amountCents: number, percent: number): number {
  return Math.floor((amountCents * percent) / 100)
}
