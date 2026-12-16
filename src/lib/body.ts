import type { NextRequest } from 'next/server'
import { z } from 'zod'
import { HttpError } from '@/lib/session'
import { MAX_JSON_BYTES, PAYLOAD_TOO_LARGE, declaredTooLarge } from '@/lib/body-limit'
import { MAX_MAJOR_LABEL, fitsMinorUnits, toMinorUnits } from '@/lib/money'

/**
 * Shared request-body parser for mutating API routes (D51).
 *
 * Bad input is the caller's mistake, never a server failure: malformed JSON,
 * a wrong type, an unknown enum value or a missing required field all answer
 * 400 with a short, stable message (translated client-side through
 * SERVER_ERRORS in src/lib/i18n.ts) and never reach the Mission Control error
 * buffer, which only records 500s.
 *
 * Every body read here is bounded (D68): a declared Content-Length above the
 * route's ceiling is refused with 413 before the body is read, and a body
 * without one is cut off at the same ceiling while it is read. The default is
 * MAX_JSON_BYTES; a route with a larger legitimate payload passes `maxBytes`.
 */

export const INVALID_JSON = 'Invalid JSON body'
export const INVALID_BODY = 'Invalid request body'
export const AMOUNT_TOO_LARGE = `Amount exceeds the maximum of ${MAX_MAJOR_LABEL}`

export interface BodyLimit {
  /** Ceiling in bytes; defaults to MAX_JSON_BYTES. */
  maxBytes?: number
}

/**
 * Read at most `maxBytes` of the request body. Throws HttpError(413) as soon
 * as there is more, cancelling the stream so the rest is never received.
 */
export async function readBodyBytes(req: NextRequest, maxBytes: number): Promise<Uint8Array<ArrayBuffer>> {
  if (!req.body) return new Uint8Array()
  const reader = req.body.getReader()
  const chunks: Uint8Array[] = []
  let received = 0
  try {
    for (;;) {
      const { done, value } = await reader.read()
      if (done) break
      received += value.byteLength
      if (received > maxBytes) {
        await reader.cancel().catch(() => {})
        throw new HttpError(413, PAYLOAD_TOO_LARGE)
      }
      chunks.push(value)
    }
  } finally {
    reader.releaseLock()
  }
  const out = new Uint8Array(received)
  let at = 0
  for (const chunk of chunks) {
    out.set(chunk, at)
    at += chunk.byteLength
  }
  return out
}

/**
 * The request's JSON body, or undefined when it is empty, not JSON, or the
 * stream broke off. Throws HttpError(413) when the body exceeds `maxBytes`.
 */
export async function readJsonBody(req: NextRequest, maxBytes = MAX_JSON_BYTES): Promise<unknown> {
  if (declaredTooLarge(req.headers.get('content-length'), maxBytes)) throw new HttpError(413, PAYLOAD_TOO_LARGE)
  let text: string
  try {
    text = new TextDecoder().decode(await readBodyBytes(req, maxBytes))
  } catch (e) {
    if (e instanceof HttpError) throw e
    return undefined
  }
  try {
    // Valid JSON never parses to undefined, so undefined means "not JSON".
    return JSON.parse(text) as unknown
  } catch {
    return undefined
  }
}

/** Parse and validate a JSON body; throws HttpError(400) on any mismatch, HttpError(413) when it exceeds `maxBytes`. */
export async function parseBody<S extends z.ZodType>(req: NextRequest, schema: S, { maxBytes = MAX_JSON_BYTES }: BodyLimit = {}): Promise<z.infer<S>> {
  const raw = await readJsonBody(req, maxBytes)
  if (raw === undefined) throw new HttpError(400, INVALID_JSON)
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
