/**
 * One-tap message about a Haraj ad to the contact behind the other side of a
 * match (D69). Pure: it only builds text and a `wa.me` link from fields the
 * viewer already has (R1). The app sends nothing and stores nothing — the
 * partner's own WhatsApp opens with the text ready, and the partner sends it.
 */
import { formatMoney } from '@/lib/money'
import { harajListingUrl, stripLinksAndControls, toAsciiDigits } from '@/lib/listings/haraj-url'

type Lang = 'en' | 'ar'

/**
 * A phone number as the international digits `wa.me` expects, or null when it
 * cannot be read as one. Saudi national forms get the country code
 * (05xxxxxxxx / 5xxxxxxxx → 9665xxxxxxxx, 011xxxxxxx → 96611xxxxxxx); a
 * number written with `+`, `00` or `966` is kept. A national form is ASSUMED
 * to be Saudi (D69). Anything else — too short, too long, a local number of
 * an unknown country, or a field that holds more than one number
 * ("… / 2222") — is not guessed.
 */
export function whatsappDigits(phone: unknown): string | null {
  if (typeof phone !== 'string') return null
  const raw = toAsciiDigits(phone).trim()
  // An extension or a second number is not part of this one.
  if (/[a-z؀-ي]/i.test(raw)) return null
  // "0501234567 / 0551234567", "+965 1234 5678 / 2222": which one is not ours to pick.
  if (/\d\D*[/,;|\n]\D*\d/.test(raw)) return null
  let digits = raw.replace(/\D/g, '')
  let international = raw.startsWith('+')
  if (!international && digits.startsWith('00')) { digits = digits.slice(2); international = true }
  if (!international && digits.startsWith('966')) international = true
  if (!international) {
    if (/^0\d{9}$/.test(digits)) return `966${digits.slice(1)}`
    if (/^5\d{8}$/.test(digits)) return `966${digits}`
    return null
  }
  // "+966 (0)5x…": the trunk zero is not dialled after the country code.
  if (digits.startsWith('9660')) digits = `966${digits.slice(4)}`
  if (digits.startsWith('966') && digits.length !== 12) return null
  return /^[1-9]\d{7,14}$/.test(digits) ? digits : null
}

export interface HarajMessageInput {
  lang: Lang
  contactName: string | null
  title: string
  /** Integer minor units (R2); null or 0 = not given, the line is left out. */
  priceCents: number | null
  currency: string
  city: string | null
  url: string
  /** The ad is a "wanted" ad: the contact is the one offering. */
  wanted?: boolean
}

const TEXT = {
  hello: { en: 'Hello {name},', ar: 'السلام عليكم {name}،' },
  helloPlain: { en: 'Hello,', ar: 'السلام عليكم،' },
  forSale: { en: 'I found an ad that fits what you are looking for:', ar: 'وجدت إعلانًا يناسب طلبك:' },
  wanted: { en: 'I found someone asking for what you offer:', ar: 'وجدت طلبًا يناسب عرضك:' },
  price: { en: 'Price: {v}', ar: 'السعر: {v}' },
  city: { en: 'City: {v}', ar: 'المدينة: {v}' },
} as const

/** One line of text taken from an ad: no control or direction characters, no links, single spaces. */
const adLine = (text: string | null | undefined) => stripLinksAndControls(text ?? '').replace(/\s+/g, ' ').trim()
/** Fill a `{slot}`. The value goes in through a function: as a replacement STRING, "$&" or "$'" in it would be read as a pattern. */
const fill = (template: string, slot: string, value: string) => template.replace(slot, () => value)

/**
 * The ready message: greeting, one sentence, title, price (when known), city
 * (when known), link. The title and the city come from the ad, so they are
 * cleaned (`adLine`): the validated Haraj link is the only link in the message.
 */
export function harajMessage(input: HarajMessageInput): string {
  const { lang } = input
  const name = input.contactName?.trim()
  const lines = [
    name ? fill(TEXT.hello[lang], '{name}', name) : TEXT.helloPlain[lang],
    (input.wanted ? TEXT.wanted : TEXT.forSale)[lang],
  ]
  const title = adLine(input.title)
  if (title) lines.push(title)
  if (typeof input.priceCents === 'number' && Number.isInteger(input.priceCents) && input.priceCents > 0) {
    lines.push(fill(TEXT.price[lang], '{v}', formatMoney(input.priceCents, input.currency, lang)))
  }
  const city = adLine(input.city)
  if (city) lines.push(fill(TEXT.city[lang], '{v}', city))
  lines.push(input.url)
  return lines.join('\n')
}

/** `https://wa.me/<digits>?text=…` — opens the partner's WhatsApp with the text ready. */
export function whatsappLink(digits: string, text: string): string {
  return `https://wa.me/${digits}?text=${encodeURIComponent(text)}`
}

interface Side {
  title: string
  category: string
  budgetCents?: number | null
  currency: string
  location?: string | null
  source?: string | null
  contact?: { name: string; nameAr?: string | null; phone?: string | null } | null
}

export interface HarajOutreach {
  message: string
  /** The WhatsApp link; null when the contact has no usable phone (the message is copied instead). */
  href: string | null
}

/**
 * The message for a pair, or null when it does not apply: exactly one side is
 * a Haraj ad and the other side — written by a partner — is linked to a
 * contact the viewer can see (a hidden contact arrives here as null).
 */
export function harajOutreach(a: Side, b: Side, lang: Lang): HarajOutreach | null {
  const [urlA, urlB] = [harajListingUrl(a.source), harajListingUrl(b.source)]
  if ((urlA === null) === (urlB === null)) return null
  const [ad, other, url] = urlA !== null ? [a, b, urlA] : [b, a, urlB!]
  if (!other.contact) return null
  const message = harajMessage({
    lang,
    contactName: (lang === 'ar' ? other.contact.nameAr?.trim() : null) || other.contact.name,
    title: ad.title,
    priceCents: ad.budgetCents ?? null,
    currency: ad.currency,
    city: ad.location ?? null,
    url,
    wanted: ad.category === 'BUYER',
  })
  const digits = whatsappDigits(other.contact.phone)
  return { message, href: digits ? whatsappLink(digits, message) : null }
}
