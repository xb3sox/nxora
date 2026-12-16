/**
 * Outreach status of a match (D72) — pure helpers shared by the route and the
 * match card. A partner records it; the engine never sets or clears it.
 *
 *   SENT            the ready message went to the linked contact
 *   INTERESTED      they want it
 *   NOT_INTERESTED  they do not — the card moves to the end, muted; nothing is deleted
 */
export const OUTREACH_STATES = ['SENT', 'INTERESTED', 'NOT_INTERESTED'] as const
export type OutreachState = (typeof OUTREACH_STATES)[number]

export function isOutreachState(v: unknown): v is OutreachState {
  return typeof v === 'string' && (OUTREACH_STATES as readonly string[]).includes(v)
}

/**
 * What a tap on "Send on WhatsApp" / "Copy message" records: SENT — only when
 * nothing is recorded yet. Sending the message again never takes back an
 * answer (INTERESTED / NOT_INTERESTED) or moves the SENT date.
 */
export function outreachAfterSend(current: string | null | undefined): OutreachState | null {
  return current ? null : 'SENT'
}

/** The list as the card shows it: NOT_INTERESTED rows last, every other row in the order given. */
export function notInterestedLast<T extends { outreach?: string | null }>(rows: readonly T[]): T[] {
  return [...rows.filter(r => r.outreach !== 'NOT_INTERESTED'), ...rows.filter(r => r.outreach === 'NOT_INTERESTED')]
}
