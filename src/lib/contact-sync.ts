import { db } from '@/lib/db'
import { audit } from '@/lib/audit'
import { getOrCreatePrefs } from '@/lib/prefs'

/**
 * Channel → People reconciliation (D19): channels are the source of truth.
 * When a WhatsApp/Telegram message is captured, its sender is reconciled
 * against the owner's contacts automatically — zero manual entry.
 *
 * Match order (owner-scoped throughout):
 *   1. stable channel ref (externalRef: wa:<jid> | tg:<id>)
 *   2. phone number (last-9-digits key, tolerant of +966 / 966 / 05 prefixes)
 *   3. no match → create (only when a stable key exists, so dedupe is always
 *      possible, and only when the owner allows auto-contacts)
 *
 * Respect rules:
 *   - A human-entered name is never overwritten by a channel display name;
 *     channel names win only for contacts the channel itself created.
 *   - A human-entered phone is never overwritten; channel data fills gaps.
 *   - New contacts are PRIVATE by default — privacy between partners is a
 *     designed feature, and channel-derived people are nobody else's business.
 */

const CHANNEL_SOURCES = ['WHATSAPP', 'TELEGRAM'] as const
type ChannelSource = (typeof CHANNEL_SOURCES)[number]

/** Comparable digits for phone matching — suffix key handles country-code variants. */
function phoneKey(value: string): string {
  const digits = value.replace(/\D/g, '')
  return digits.length >= 9 ? digits.slice(-9) : digits
}

/** Prefix a raw channel id into the stable externalRef form. */
function toExternalRef(channel: ChannelSource, rawRef: string): string {
  return `${channel === 'WHATSAPP' ? 'wa' : 'tg'}:${rawRef}`
}

/** Phone derived from a WhatsApp JID (966501234567@s.whatsapp.net → +966501234567). */
function phoneFromJid(jid: string): string | null {
  const digits = jid.split('@')[0].replace(/\D/g, '')
  return digits.length >= 7 ? `+${digits}` : null
}

/** A senderInfo string that is effectively just a phone number. */
function phoneLikeSenderInfo(info: string): string | null {
  const digits = info.replace(/\D/g, '')
  return info.replace(/[\s\-()]/g, '').length === digits.length && digits.length >= 7 ? `+${digits}` : null
}

export async function reconcileChannelContact(input: {
  ownerId: string
  channel: string
  senderName?: string | null
  senderInfo?: string | null
  /** Stable channel id (WA participant/chat JID, TG user id) — optional legacy field. */
  senderRef?: string | null
}): Promise<string | null> {
  if (!CHANNEL_SOURCES.includes(input.channel as ChannelSource)) return null

  const channel = input.channel as ChannelSource
  const name = (input.senderName ?? '').trim()
  const rawRef = (input.senderRef ?? '').trim() || null
  const externalRef = rawRef ? toExternalRef(channel, rawRef) : null
  const derivedPhone = rawRef && channel === 'WHATSAPP' ? phoneFromJid(rawRef) : null
  const infoPhone = input.senderInfo ? phoneLikeSenderInfo(input.senderInfo.trim()) : null

  // 1. Stable channel ref — the identity anchor.
  if (externalRef) {
    const byRef = await db.contact.findUnique({
      where: { ownerId_externalRef: { ownerId: input.ownerId, externalRef } },
    })
    if (byRef) {
      // Channel display names win only for channel-sourced contacts; a name a
      // human typed is theirs. Phones are backfilled, never overwritten.
      const rename = channel === byRef.source && name && name !== byRef.name
      const backfillPhone = !byRef.phone && (derivedPhone ?? infoPhone)
      if (rename || backfillPhone) {
        await db.contact.update({
          where: { id: byRef.id },
          data: {
            ...(rename ? { name } : {}),
            ...(backfillPhone ? { phone: backfillPhone } : {}),
          },
        })
      }
      return byRef.id
    }
  }

  // 2. Phone match — a manually created contact adopts its channel identity.
  const phone = derivedPhone ?? infoPhone
  if (phone) {
    const key = phoneKey(phone)
    const candidates = await db.contact.findMany({
      where: { ownerId: input.ownerId, phone: { not: null } },
      select: { id: true, phone: true, source: true, externalRef: true },
    })
    const byPhone = candidates.find((c) => c.phone && phoneKey(c.phone) === key)
    if (byPhone) {
      if (!byPhone.externalRef && externalRef) {
        await db.contact.update({
          where: { id: byPhone.id },
          data: { externalRef, ...(byPhone.source ? {} : { source: channel }) },
        })
      }
      return byPhone.id
    }
  }

  // 3. Create — only with a stable key (dedupe-safe) and the owner's consent.
  if (externalRef) {
    const prefs = await getOrCreatePrefs(input.ownerId)
    if (!prefs.autoCreateContacts) return null
    const created = await db.contact.create({
      data: {
        name: name || infoPhone || phone || 'Unknown sender',
        phone: phone ?? null,
        source: channel,
        externalRef,
        ownerId: input.ownerId,
        visibility: 'PRIVATE',
      },
    })
    await audit(input.ownerId, 'contact.create', 'Contact', created.id, { auto: true, source: channel })
    return created.id
  }

  return null
}
