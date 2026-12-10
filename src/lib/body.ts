import type { NextRequest } from 'next/server'
import { z } from 'zod'
import { HttpError } from '@/lib/session'
import { MAX_MAJOR_LABEL, fitsMinorUnits, toMinorUnits } from '@/lib/money'

/**
 * Shared request-body parser for mutating API routes (D51).
 *
 * Bad input is the caller's mistake, never a server failure: malformed JSON,
 * a wrong type, an unknown enum value or a missing required field all answer
 * 400 with a short, stable message (translated client-side through
 * SERVER_ERRORS in src/lib/i18n.ts) and never reach the Mission Control error
 * buffer, which only records 500s.
 */

export const INVALID_JSON = 'Invalid JSON body'
export const INVALID_BODY = 'Invalid request body'
export const AMOUNT_TOO_LARGE = `Amount exceeds the maximum of ${MAX_MAJOR_LABEL}`

/** Parse and validate a JSON body; throws HttpError(400) on any mismatch. */
export async function parseBody<S extends z.ZodType>(req: NextRequest, schema: S): Promise<z.infer<S>> {
  let raw: unknown
  try {
    raw = await req.json()
  } catch {
    throw new HttpError(400, INVALID_JSON)
  }
  const parsed = schema.safeParse(raw)
  if (parsed.success) return parsed.data
  const issue = parsed.error.issues[0]
  // Only field-level messages written in a schema below are surfaced; a
  // wrong top-level shape (null, array, string) is simply an invalid body.
  const message = issue && issue.path.length > 0 && !issue.message.startsWith('Invalid input') ? issue.message : INVALID_BODY
  throw new HttpError(400, message)
}

/* ---------- field builders (every leaf carries its own stable message) ---------- */

/** Required, non-empty text (trimmed). */
export const requiredText = (message: string) => z.string({ error: message }).trim().min(1, { error: message })

/** Optional free text: string, null or absent. */
export const optionalText = z.string({ error: INVALID_BODY }).nullish()

/** Optional record reference: string id, null or absent ('' counts as none). */
export const optionalId = (message = 'Invalid related record') => z.string({ error: message }).nullish()

/** Enum that must be valid whenever the key is present (null is not valid). */
export const strictEnum = <const T extends readonly [string, ...string[]]>(values: T, message: string) =>
  z.enum(values, { error: message }).optional()

/** Enum that may also be null/absent (the route then applies its default). */
export const optionalEnum = <const T extends readonly [string, ...string[]]>(values: T, message: string) =>
  z.enum(values, { error: message }).nullish()

/** ISO 4217-shaped currency code. Not a fixed list: records may carry any code. */
export const optionalCurrency = z.string({ error: 'Invalid currency' }).regex(/^[A-Z]{3}$/, { error: 'Invalid currency' }).nullish()

/** A money amount in major units as sent by clients: number or numeric string. */
export const optionalAmount = (message: string) =>
  z.union([z.number(), z.string()], { error: message }).nullish()

/** A date as sent by clients ('2026-12-09' or ISO); '' / null / absent = none. */
export const optionalDate = (message: string) =>
  z.string({ error: message })
    .refine(v => v === '' || !Number.isNaN(new Date(v).getTime()), { error: message })
    .nullish()

/**
 * Boundary conversion major units -> integer minor units (R2), refusing what
 * is not a number and what does not fit the Int columns (D51).
 */
export function minorUnits(input: number | string, invalidMessage: string): number {
  const cents = toMinorUnits(input)
  if (cents === null) throw new HttpError(400, invalidMessage)
  if (!fitsMinorUnits(cents)) throw new HttpError(400, AMOUNT_TOO_LARGE)
  return cents
}
