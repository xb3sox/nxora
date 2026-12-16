/**
 * Request body ceilings (D68, security audit P1-1).
 *
 * Nothing used to bound how much of a request body the server buffered: an
 * unauthenticated sign-in with a multi-hegabyte body was read and parsed in
 * full, and the upload routes applied their caps only after the whole body was
 * in memory. The numbers here are the single source of truth for the limits
 * enforced in `src/lib/body.ts` (JSON routes), `requireUser` (every
 * authenticated route), the upload routes and the Caddy gateways
 * (`request_body max_size`, both Caddyfiles).
 *
 * This module is pure: no database, no framework runtime — it is imported by
 * `src/lib/session.ts`, so it must not import anything that does.
 */

/** JSON body ceiling for every route that parses one. Far above any form the
 *  app sends; the only larger bodies are the base64 uploads and the webhook,
 *  which pass their own limit to `parseBody`. */
export const MAX_JSON_BYTES = 64 * 1024

/** The 413 message for a body above its ceiling. */
export const PAYLOAD_TOO_LARGE = 'Request body too large'

/** Room for the JSON envelope and the small sibling fields around one base64 payload. */
const BASE64_ENVELOPE_BYTES = 64 * 1024

/** Room for the multipart boundary, part headers and the optional form fields
 *  (contactId, senderName) around one uploaded file. */
export const MULTIPART_ENVELOPE_BYTES = 64 * 1024

/**
 * Body ceiling for a JSON route whose payload is `bytes` of binary sent as
 * base64 (4 characters per 3 bytes). The route's own, exact byte cap still
 * applies once the payload is decoded.
 */
export function base64BodyLimit(bytes: number): number {
  return Math.ceil((bytes * 4) / 3) + BASE64_ENVELOPE_BYTES
}

/**
 * The largest body any route accepts: a 20 MB voice note as base64 JSON. A
 * declared length above this is refused by `requireUser` before anything is
 * read, whatever the route does with its body. The Caddy gateways apply the
 * same ceiling (`request_body max_size 32MB`) to every route, session sign-in
 * included.
 */
export const MAX_REQUEST_BYTES = 32_000_000

/**
 * True when the declared `Content-Length` already exceeds `maxBytes`, so the
 * body can be refused before a single byte of it is read. An absent or
 * unparseable length (a chunked body has none) answers false: the stream
 * itself is then limited while it is read.
 */
export function declaredTooLarge(contentLength: string | null, maxBytes: number): boolean {
  if (contentLength === null) return false
  const declared = Number(contentLength)
  return Number.isFinite(declared) && declared > maxBytes
}
