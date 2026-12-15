/**
 * Haraj listing pointer (D67). The only thing NEXORA keeps about where a
 * collected listing lives is its public URL, exactly one of
 *   https://haraj.com.sa/<id>/<slug>/   as Haraj publishes it, or
 *   https://haraj.com.sa/<id>/          when the slug had to be dropped.
 * The slug repeats the seller's title, so it is dropped when it holds a
 * phone-number-like digit run (same rules as for titles, percent-decoded). The numeric id is the listing's identity and
 * the de-duplication key — a slug that changes later is still the same listing.
 *
 * Pure and dependency-free: imported by the collector, i18n and the UI.
 */

export const HARAJ_ORIGIN = 'https://haraj.com.sa'

const LISTING_URL = /^https:\/\/haraj\.com\.sa\/(\d{6,15})(?:\/([^/?#\s"'<>\\]{0,200}))?\/?$/
const POINTER_URL = /^https:\/\/haraj\.com\.sa\/(\d{6,15})\/(?:[^/?#\s"'<>\\]{1,200}\/)?$/

const ARABIC_DIGITS = /[٠-٩۰-۹]/g
/** Arabic-Indic and Persian digits read as ASCII digits. */
export const toAsciiDigits = (s: string) =>
  s.replace(ARABIC_DIGITS, d => String(d.charCodeAt(0) - (d.charCodeAt(0) >= 0x06f0 ? 0x06f0 : 0x0660)))

/** Longest digit count of any phone form below (E.164 allows 15). */
const MAX_PHONE_DIGITS = 15
/**
 * The digits of a phone number, however they were grouped:
 *  - `0` + 8–9 digits        05x mobile, 01x landline
 *  - `00` + 8–13 digits      international with the 00 prefix (00966…)
 *  - `5x` + 7 digits         mobile without its 0 (x is not 2: "5 2012 2013" is two model years)
 *  - `966` [0] + 9 digits    Saudi number without a `+`
 *  - `9200` + 5, `800` + 7   unified and toll-free numbers
 */
const PHONE_DIGITS = /^(?:0\d{8,9}|00\d{8,13}|5[013-9]\d{7}|9660?[1-9]\d{8}|9200\d{5}|800\d{7})$/
/** What may stand between two groups of one number: anything that is not a letter or a digit (tatweel counts as a separator). */
const ONLY_SEPARATORS = /^(?:[^\p{L}\p{N}]|\u0640)*$/u

/**
 * Text with phone-number-like digit runs removed (Arabic-Indic digits are
 * read as digits and come back as ASCII).
 *
 * Digits are counted ACROSS separators: groups of digits with nothing but
 * non-alphanumeric characters between them (any number of spaces, no-break
 * spaces, dashes, dots, slashes, underscores, commas, brackets, tatweel…) are
 * read as one number, and removed when they add up to a phone form
 * (`PHONE_DIGITS`), or to 8–15 digits after a `+`. A letter directly before
 * or after the number does not protect it. Then any unbroken run of 7+
 * digits goes too.
 *
 * What stays: numbers that are not phone-shaped however they are grouped —
 * a model year, two years, a price, an area ("كامري 2015 2016",
 * "2015 25000 ريال"). Not covered: a number broken up by letters or words,
 * and foreign numbers written without `+` or `00`.
 */
export function stripPhoneRuns(raw: string): string {
  const text = toAsciiDigits(raw)
  const groups = [...text.matchAll(/\d+/g)].map(m => ({ start: m.index, end: m.index + m[0].length, digits: m[0] }))
  const cuts: Array<[number, number]> = []
  for (let i = 0; i < groups.length; ) {
    const plus = /\+[\s(]{0,2}$/.test(text.slice(Math.max(0, groups[i].start - 3), groups[i].start))
    let digits = ''
    let last = -1
    let lastAfterPlus = -1
    for (let j = i; j < groups.length; j++) {
      if (j > i && !ONLY_SEPARATORS.test(text.slice(groups[j - 1].end, groups[j].start))) break
      digits += groups[j].digits
      if (digits.length > MAX_PHONE_DIGITS) break
      if (PHONE_DIGITS.test(digits)) last = j
      if (plus && digits.length >= 8) lastAfterPlus = j
    }
    if (last < 0) last = lastAfterPlus
    if (last < 0) { i++; continue }
    let start = groups[i].start
    let end = groups[last].end
    const before = /[+(][\s+(]*$/.exec(text.slice(0, start))
    if (before) {
      start = before.index
      if (before[0].includes('(') && text[end] === ')') end++
    }
    cuts.push([start, end])
    i = last + 1
  }
  let out = ''
  let at = 0
  for (const [start, end] of cuts) {
    out += `${text.slice(at, start)} `
    at = end
  }
  return (out + text.slice(at)).replace(/\+?\d{7,}/g, ' ')
}

/**
 * Control and invisible characters: C0 controls and DEL, zero-width and
 * direction marks (U+200B–200F, U+061C), bidi embeddings, overrides and
 * isolates (U+202A–202E, U+2066–2069). They can reorder or hide what a
 * reader sees, and a line break would start a line of its own in a message.
 */
const CONTROL_CHARS = /[\u0000-\u001f\u007f\u061c\u200b-\u200f\u202a-\u202e\u2066-\u2069]/g
/**
 * Anything a chat app would turn into a link: `http(s)://…`, `www.…`, a bare
 * `domain.tld/…` ("bit.ly/x"), and a bare domain under a common ending
 * ("shop.com"). A decimal ("2.5"), a size ("256/512") or "V.I.P" is none of these.
 */
const LINK_LIKE = new RegExp([
  String.raw`(?:https?:\/\/|www\.)\S+`,
  String.raw`(?<![\p{L}\p{N}.-])(?:[a-z0-9-]+\.)+[a-z]{2,}\/\S*`,
  String.raw`(?<![\p{L}\p{N}.-])(?:[a-z0-9-]+\.)+(?:com|net|org|info|biz|sa|co|io|me|ly|cc|tk|xyz|app|link|site|online|shop|store|top|live|club)(?![\p{L}\p{N}-])`,
].join('|'), 'giu')

/**
 * Text taken from an ad, safe to show and to put in a message: control and
 * direction characters and link-like tokens become a space. The one place for
 * this — the collector's `sanitizeTitle` and the ready message both use it.
 */
export function stripLinksAndControls(raw: string): string {
  return raw.replace(CONTROL_CHARS, ' ').replace(LINK_LIKE, ' ')
}

/** True when the text holds a phone-number-like digit run (`stripPhoneRuns` would remove something). */
export function hasPhoneRun(text: string): boolean {
  const ascii = toAsciiDigits(text)
  return stripPhoneRuns(ascii) !== ascii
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
  let readable = slug
  try { readable = decodeURIComponent(slug) } catch { /* judged as written */ }
  const keepSlug = slug !== '' && !hasPhoneRun(readable) && !hasPhoneRun(slug)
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
