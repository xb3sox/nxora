/**
 * Cursor pagination (register #9 — before data growth).
 *
 * Opaque, stateless cursors: base64url(JSON {i, v}) where `i` is the last
 * row id of the previous window and `v` is its sort-key value. Routes pair
 * this with a keyset WHERE clause on the exact same orderBy, so pages are
 * stable even when rows share a sort value (id is the tiebreaker).
 *
 * Validation is shape-only and forgiving: a stale, truncated or forged
 * cursor degrades to the first page instead of erroring the request.
 */
export type CursorPayload = { i: string; v: number | string }

function encode(p: CursorPayload): string {
  return Buffer.from(JSON.stringify(p), "utf8").toString("base64url")
}

export function decodeCursor(raw: string | null | undefined): CursorPayload | null {
  if (!raw || raw.length > 512) return null
  try {
    const parsed = JSON.parse(Buffer.from(raw, "base64url").toString("utf8")) as CursorPayload
    if (typeof parsed?.i !== "string" || !parsed.i) return null
    if (typeof parsed?.v !== "number" && typeof parsed?.v !== "string") return null
    return { i: parsed.i, v: parsed.v }
  } catch {
    return null
  }
}

/** Clamp ?limit= into [min, max]; default when absent/invalid. */
export function pageLimit(raw: string | null, def = 50, max = 100, min = 10): number {
  if (raw == null || raw.trim() === "") return def
  const n = Math.floor(Number(raw))
  if (!Number.isFinite(n)) return def
  return Math.min(max, Math.max(min, n))
}

/**
 * Keyset date clause for "newest first" feeds ordered by
 * `[{ <field>: 'desc' }, { id: 'desc' }]`:
 * strictly-older rows, plus same-instant rows with a smaller id.
 * Returns null for unusable cursors (caller skips → first page).
 */
export function keysetBefore(
  field: "receivedAt" | "createdAt",
  cursor: CursorPayload | null
): { OR: Array<Record<string, unknown>> } | null {
  if (!cursor || typeof cursor.v !== "number" || !Number.isFinite(cursor.v)) return null
  const at = new Date(cursor.v)
  if (isNaN(at.getTime())) return null
  return {
    OR: [
      { [field]: { lt: at } },
      { [field]: at, id: { lt: cursor.i } },
    ],
  }
}

/**
 * Window result from a `take: limit + 1` query: slice to the page and emit
 * the next cursor from the page's last row. `value` must return the same
 * sort key the route orders by (epoch ms for date fields).
 */
export function windowResult<T extends { id: string }>(
  rows: T[],
  limit: number,
  value: (row: T) => number | string | null
): { page: T[]; nextCursor: string | null } {
  const hasMore = rows.length > limit
  const page = hasMore ? rows.slice(0, limit) : rows
  const last = page[page.length - 1]
  const v = last ? value(last) : null
  return {
    page,
    nextCursor: hasMore && last && v !== null ? encode({ i: last.id, v }) : null,
  }
}
