import { db } from '@/lib/db'

export { ZOMBIE_RELINK_ERROR } from '@/lib/connector-strings'

/**
 * Connector-capture accounting shared by the connections endpoints.
 *
 * Live captures carry originalRef "PROVIDER:<chatJid>:<msgId>" (text, voice,
 * image — see refFor() in the connector service) or
 * "PROVIDER:summary:<chatJid>:<ts>" (SUMMARY digests — see flushSummary()).
 * Seed/demo rows use "wa:msg:…" markers and must never count as live.
 */

/** originalRef provider prefix for a connection provider ("WHATSAPP" | "TELEGRAM"). */
export function capturePrefixFor(provider: string): 'WHATSAPP' | 'TELEGRAM' {
  return provider === 'TELEGRAM_BOT' ? 'TELEGRAM' : 'WHATSAPP'
}

/**
 * Per-source captured inbox-item counts for the connections UI.
 * One query (originalRef strings only), counted in memory; returns a Map keyed
 * "PROVIDER:externalId" so WhatsApp JIDs and Telegram chat ids never collide.
 */
export async function sourceCapturedCounts(ownerId: string): Promise<Map<string, number>> {
  const items = await db.inboxItem.findMany({
    where: {
      ownerId,
      channel: { in: ['WHATSAPP', 'TELEGRAM', 'VOICE'] },
      originalRef: { not: null },
    },
    select: { originalRef: true },
  })
  const counts = new Map<string, number>()
  for (const item of items) {
    const ref = item.originalRef
    if (!ref) continue
    const m = /^(WHATSAPP|TELEGRAM):(summary:)?([^:]+):/.exec(ref)
    if (!m) continue
    const key = `${m[1]}:${m[3]}`
    counts.set(key, (counts.get(key) ?? 0) + 1)
  }
  return counts
}
