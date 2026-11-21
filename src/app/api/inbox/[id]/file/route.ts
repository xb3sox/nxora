import { NextRequest, NextResponse } from 'next/server'
import { db } from '@/lib/db'
import { requireUser, handleError, HttpError } from '@/lib/session'
import { readCaptureFile } from '@/lib/capture-files'

/**
 * GET /api/inbox/[id]/file — download the stored ORIGINAL of a capture
 * (D42 int-file-storage). Document and voice captures persist their original
 * binary next to the extracted text/transcript; this route returns those bytes
 * to the owning partner only.
 *
 * Privacy: inbox items are owner-private by design, and this route follows the
 * product's existence-hiding rule — an item that does not exist, belongs to
 * the other partner, has no stored file, or whose stored file is unreadable is
 * ALWAYS a plain 404 (never 403, never a distinguishing error).
 *
 * Reads are not audited (existing convention: only mutations write AuditLog
 * entries — see the other GET routes).
 */

/** RFC 6266 quoted-string fallback: printable ASCII, no quote/escape breakers. */
function asciiFallbackName(name: string): string {
  const clean = name.replace(/[^\x20-\x7E]/g, '').replace(/["\\;]/g, '').trim()
  return clean || 'capture'
}

/** RFC 5987/6266 `filename*` encoding (UTF-8, percent-encoded attr-chars). */
function encodeFilenameStar(name: string): string {
  return encodeURIComponent(name).replace(/['()*]/g, (c) => '%' + c.charCodeAt(0).toString(16).toUpperCase())
}

export async function GET(req: NextRequest, ctx: { params: Promise<{ id: string }> }) {
  try {
    const user = await requireUser(req)
    const { id } = await ctx.params
    const item = await db.inboxItem.findUnique({ where: { id } })
    // Existence hiding: not-found and not-mine are indistinguishable, and a
    // capture without a stored file (pre-D42 row, or best-effort storage
    // failed at capture time) is the same 404.
    if (!item || item.ownerId !== user.id || !item.storagePath) throw new HttpError(404, 'Not found')

    const bytes = await readCaptureFile(item.storagePath)
    // Unreadable pointer/file (already unlinked, corrupted path, traversal
    // guard trip) — identical 404, never a 500 and never a hint.
    if (!bytes) throw new HttpError(404, 'Not found')

    const name = item.fileName?.trim() || 'capture'
    const headers = new Headers({
      'Content-Type': item.fileMime || 'application/octet-stream',
      'Content-Length': String(bytes.length),
      'Content-Disposition': `attachment; filename="${asciiFallbackName(name)}"; filename*=UTF-8''${encodeFilenameStar(name)}`,
      // Private capture bytes: never sniffed into a different content type,
      // never cached by shared or private stores.
      'X-Content-Type-Options': 'nosniff',
      'Cache-Control': 'private, no-store',
    })
    return new NextResponse(new Uint8Array(bytes), { headers })
  } catch (e) { return handleError(e, req) }
}
