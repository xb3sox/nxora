import { NextRequest, NextResponse } from 'next/server'
import { db } from '@/lib/db'
import { requireUser, handleError, HttpError } from '@/lib/session'
import { getOrCreatePrefs } from '@/lib/prefs'

/**
 * D8 — proactive duplicate-candidate surfacing (GH #2 remainder).
 *
 * GET  /api/contacts/dupes — deterministic, explainable pairs among the
 *       partner's OWN contacts (merge is owner-only, so cross-owner pairs
 *       are never suggested). Reasons are stable keys localized client-side,
 *       matching the matching.ts philosophy: never a mystery score, always
 *       the signals that fired.
 * POST /api/contacts/dupes — dismiss a pair. Server-persisted in
 *       UserPrefs.dupeDismissed (JSON string array of "idA|idB" keys, ids
 *       sorted); dismissed pairs never resurface. Keys referencing deleted
 *       or merged-away contacts are inert no-ops.
 *
 * Rules (any one triggers a candidate; sameCompany only ever ADDS a reason
 * on top of another signal — colleagues share employers without sharing
 * an identity):
 *   nameIdentical — normalized full name, or a merge alias, matches the
 *                   other side's name/alias set
 *   nameSimilar   — Levenshtein on normalized names within a length-aware
 *                   threshold (1..3 edits, and < 40% of the longer name)
 *   samePhone     — digit-normalized phone equal (Arabic-Indic digits
 *                   count), at least 7 digits
 *   sameEmail     — case/trim-normalized email equal
 *   sameCompany   — same companyId (additional reason only)
 *
 * Short-name honesty guard: an identical/similar name shorter than 5
 * characters (or a single alias below that) only surfaces together with a
 * second signal — "Omar" vs "Omar" alone is two different people far more
 * often than one duplicated record.
 */

/** Reason keys → localized in network.tsx (DUPE_REASONS map). */
export type DupeReasonKey = 'nameIdentical' | 'nameSimilar' | 'samePhone' | 'sameEmail' | 'sameCompany'

export interface DupePair {
  /** Stable pair key: both contact ids sorted, joined with "|" — the same
   *  string the dismiss endpoint persists. */
  key: string
  aId: string
  bId: string
  reasons: DupeReasonKey[]
}

/** Cap the surfaced list — the card is a nudge, not a wall. */
const MAX_PAIRS = 20
/** Cap the persisted dismissal list (oldest entries drop off the front). */
const MAX_DISMISSED = 200
/** Pair keys must look like two ids joined by a pipe. */
const PAIR_KEY_RE = /^[a-z0-9]{20,}\|[a-z0-9]{20,}$/i

/** Defensive JSON string[] parse — tags/aliases style. */
function parseStringArray(raw: string | null | undefined): string[] {
  try {
    const parsed: unknown = JSON.parse(raw || '[]')
    return Array.isArray(parsed) ? parsed.filter((v): v is string => typeof v === 'string') : []
  } catch {
    return []
  }
}

const ARABIC_DIGITS: Record<string, string> = {
  '٠': '0', '١': '1', '٢': '2', '٣': '3', '٤': '4',
  '٥': '5', '٦': '6', '٧': '7', '٨': '8', '٩': '9',
}

/** Comparison key: lowercase, Arabic diacritics/tatweel + punctuation
 *  stripped, Arabic-Indic digits folded to ASCII, whitespace collapsed. */
function normalizeText(raw: string | null | undefined): string {
  if (!raw) return ''
  let s = raw.toLowerCase()
  s = s.replace(/[\u0640\u064B-\u0652\u0670\u06D6-\u06ED]/g, '') // tashkeel + tatweel
  s = s.replace(/[٠-٩]/g, (d) => ARABIC_DIGITS[d] ?? d)
  s = s.replace(/[.,;:!?'"\-_/()\[\]{}،؛؟«»~@#$%^&*+=<>|\\]/g, ' ')
  return s.replace(/\s+/g, ' ').trim()
}

/** Digit-only phone key (international formats, separators, digit forms). */
function phoneKey(raw: string | null | undefined): string {
  if (!raw) return ''
  return raw.replace(/[٠-٩]/g, (d) => ARABIC_DIGITS[d] ?? d).replace(/\D/g, '')
}

/** Levenshtein edit distance — small strings only (names). */
function lev(a: string, b: string): number {
  if (a === b) return 0
  if (!a.length) return b.length
  if (!b.length) return a.length
  let prev = Array.from({ length: b.length + 1 }, (_, i) => i)
  for (let i = 1; i <= a.length; i++) {
    const curr = [i]
    for (let j = 1; j <= b.length; j++) {
      curr[j] = Math.min(
        prev[j] + 1,
        curr[j - 1] + 1,
        prev[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1),
      )
    }
    prev = curr
  }
  return prev[b.length]
}

/** Length-aware name-similarity threshold: 1 edit for short names, up to 3
 *  for long ones — always a small fraction of the longer name. */
function nameSimilar(a: string, b: string): boolean {
  if (!a || !b) return false
  const longer = Math.max(a.length, b.length)
  const threshold = longer <= 8 ? 1 : longer <= 14 ? 2 : 3
  const distance = lev(a, b)
  return distance <= threshold && distance < Math.floor(longer * 0.4)
}

/** All names a contact answers to (own + merge aliases), normalized. */
function nameKeys(name: string, aliases: string[]): Set<string> {
  const out = new Set<string>()
  for (const candidate of [name, ...aliases]) {
    const key = normalizeText(candidate)
    if (key) out.add(key)
  }
  return out
}

interface CandidateRow {
  id: string
  name: string
  email: string | null
  phone: string | null
  aliases: string
  companyId: string | null
}

/** Shared pair computation — keeps GET and any future caller on one truth. */
function computePairs(rows: CandidateRow[], dismissed: Set<string>): DupePair[] {
  const prepared = rows.map((r) => {
    const names = nameKeys(r.name, parseStringArray(r.aliases))
    const strongNames = new Set([...names].filter((n) => n.length >= 5))
    return {
      ...r,
      normName: normalizeText(r.name),
      names,
      strongNames,
      phone: phoneKey(r.phone),
      email: r.email ? r.email.trim().toLowerCase() : '',
    }
  })

  const pairs: DupePair[] = []
  for (let i = 0; i < prepared.length; i++) {
    for (let j = i + 1; j < prepared.length; j++) {
      const a = prepared[i]
      const b = prepared[j]

      const identical = [...a.names].some((n) => b.names.has(n))
      const identicalStrong = identical && [...a.strongNames].some((n) => b.strongNames.has(n))
      const similar =
        !identical && a.normName.length >= 5 && b.normName.length >= 5 && nameSimilar(a.normName, b.normName)
      const samePhone = a.phone.length >= 7 && a.phone === b.phone
      const sameEmail = !!a.email && a.email === b.email

      // Weak identical names (every shared form under 5 chars) need a second
      // signal before they are worth a partner's attention.
      if (identical && !identicalStrong && !samePhone && !sameEmail) continue

      const reasons: DupeReasonKey[] = []
      if (identical) reasons.push('nameIdentical')
      if (similar) reasons.push('nameSimilar')
      if (samePhone) reasons.push('samePhone')
      if (sameEmail) reasons.push('sameEmail')
      if (reasons.length === 0) continue
      // Additional texture, never a trigger: same employer strengthens an
      // existing name/phone/email signal.
      if (a.companyId && a.companyId === b.companyId) reasons.push('sameCompany')

      const key = [a.id, b.id].sort().join('|')
      if (dismissed.has(key)) continue
      pairs.push({ key, aId: a.id, bId: b.id, reasons })
    }
  }

  pairs.sort((p1, p2) =>
    p2.reasons.length - p1.reasons.length || p1.key.localeCompare(p2.key),
  )
  return pairs.slice(0, MAX_PAIRS)
}

export async function GET(req: NextRequest) {
  try {
    const user = await requireUser(req)
    const [rows, prefs] = await Promise.all([
      db.contact.findMany({
        where: { ownerId: user.id },
        select: { id: true, name: true, email: true, phone: true, aliases: true, companyId: true },
        orderBy: { name: 'asc' },
      }),
      getOrCreatePrefs(user.id),
    ])
    const dismissed = new Set(parseStringArray(prefs.dupeDismissed))
    return NextResponse.json({ pairs: computePairs(rows, dismissed) })
  } catch (e) { return handleError(e, req) }
}

export async function POST(req: NextRequest) {
  try {
    const user = await requireUser(req)
    const body = await req.json().catch(() => null)
    const aId = typeof body?.aId === 'string' ? body.aId : ''
    const bId = typeof body?.bId === 'string' ? body.bId : ''
    if (!aId || !bId || aId === bId) {
      throw new HttpError(400, 'aId and bId (two different contacts) are required')
    }

    // Both sides must be the partner's own contacts — the card only ever
    // suggests own-contact pairs, so a foreign key here is junk, not a pair.
    const own = await db.contact.findMany({
      where: { id: { in: [aId, bId] }, ownerId: user.id },
      select: { id: true },
    })
    if (own.length !== 2) throw new HttpError(404, 'Both contacts must be yours')

    const key = [aId, bId].sort().join('|')
    if (!PAIR_KEY_RE.test(key)) throw new HttpError(400, 'Invalid pair')

    const prefs = await getOrCreatePrefs(user.id)
    const existing = parseStringArray(prefs.dupeDismissed).filter((k) => PAIR_KEY_RE.test(k))
    if (!existing.includes(key)) {
      const merged = [...existing, key].slice(-MAX_DISMISSED)
      await db.userPrefs.update({ where: { userId: user.id }, data: { dupeDismissed: JSON.stringify(merged) } })
    }
    return NextResponse.json({ ok: true })
  } catch (e) { return handleError(e, req) }
}
