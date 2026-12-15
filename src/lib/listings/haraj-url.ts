/**
 * Haraj listing pointer (D67). The only thing NEXORA keeps about where a
 * collected listing lives is its public URL, exactly one of
 *   https://haraj.com.sa/<id>/<slug>/   as Haraj publishes it, or
 *   https://haraj.com.sa/<id>/          when the slug had to be dropped.
 * The slug repeats the seller's title, so it is dropped when it holds a
 * phone-number-like digit run. The numeric id is the listing's identity and
 * the de-duplication key — a slug that changes later is still the same listing.
 *
 * Pure and dependency-free: imported by the collector, i18n and the UI.
 */

export const HARAJ_ORIGIN = 'https://haraj.com.sa'

const LISTING_URL = /^https:\/\/haraj\.com\.sa\/(\d{6,15})(?:\/([^/?#\s"'<>\\]{0,200}))?\/?$/
const POINTER_URL = /^https:\/\/haraj\.com\.sa\/(\d{6,15})\/(?:[^/?#\s"'<>\\]{1,200}\/)?$/

const ARABIC_DIGITS = /[٠-٩۰-۹]/g
const toAsciiDigits = (s: string) =>
  s.replace(ARABIC_DIGITS, d => String(d.charCodeAt(0) - (d.charCodeAt(0) >= 0x06f0 ? 0x06f0 : 0x0660)))

/**
 * Text with phone-number-like digit runs removed (Arabic-Indic digits are
 * read as digits and come back as ASCII):
 *  - any unbroken run of 7+ digits, with or without a leading `+`;
 *  - digit groups joined by single spaces / dashes / dots that add up to 9+
 *    digits and start the way a phone number does (`+`, `0`, `5`, `966`).
 * Short numbers a buyer needs (model year, engine size, area) stay.
 */
export function stripPhoneRuns(raw: string): string {
  let s = toAsciiDigits(raw).replace(/\+?\d{7,}/g, ' ')
  s = s.replace(/(?:\+|\b)(?:\d[ .\-]?){8,}\d/g, run => {
    const digits = run.replace(/\D/g, '')
    return /^\+/.test(run) || /^(0|5|966)/.test(digits) ? ' ' : run
  })
  return s
}

/** Numeric listing id of a Haraj listing URL (published or stored), else null. */
export function harajListingId(url: unknown): string | null {
  return typeof url === 'string' ? LISTING_URL.exec(url.trim())?.[1] ?? null : null
}

/** The pointer to store for a listing URL as Haraj publishes it, or null when it is not one. */
export function pointerHarajUrl(url: unknown): string | null {
  if (typeof url !== 'string') return null
  const m = LISTING_URL.exec(url.trim())
  if (!m) return null
  const slug = m[2] ?? ''
  const words = toAsciiDigits(slug).replace(/_/g, ' ')
  const keepSlug = slug !== '' && stripPhoneRuns(words) === words
  return keepSlug ? `${HARAJ_ORIGIN}/${m[1]}/${slug}/` : `${HARAJ_ORIGIN}/${m[1]}/`
}

/**
 * The stored Opportunity.source when it is a Haraj pointer, else null. Strict
 * on purpose: `source` is user-editable free text and this value is rendered
 * as a link — only an https URL on haraj.com.sa of the pointer shape is ever
 * turned into an href.
 */
export function harajListingUrl(source: string | null | undefined): string | null {
  if (!source) return null
  const s = source.trim()
  return POINTER_URL.test(s) ? s : null
}
