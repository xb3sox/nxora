import { existsSync, realpathSync } from 'node:fs'
import { mkdir, readFile, unlink, writeFile } from 'node:fs/promises'
import path from 'node:path'

/**
 * Capture file storage (D42 — int-file-storage).
 *
 * Document and voice captures historically kept only the EXTRACTED text (or
 * transcript); the original binary was discarded. These helpers persist the
 * uploaded original under `upload/captures/` so a partner can retrieve the
 * exact bytes they sent, next to the AI-processed content.
 *
 * Storage model — deliberately dumb and safe:
 *  - One file per InboxItem, named `<inboxItemId><ext>` where the id is the
 *    server-generated cuid and the extension is a sanitized suffix of the
 *    ORIGINAL client filename (alphanumeric, ≤10 chars, lowercased). No client
 *    string ever becomes a path component, so path traversal is rejected by
 *    construction — the id and the extension are the only inputs to the path,
 *    and both are validated.
 *  - All operations are BEST-EFFORT from the capture routes' point of view: a
 *    storage failure must never lose the capture (the extracted text is the
 *    product; the original bytes are a retrieval convenience on top).
 *  - Reads re-verify containment (resolve + realpath) as defense in depth —
 *    the stored `storagePath` is server-internal and never client-supplied,
 *    but a corrupted/forged pointer must not escape the captures root.
 *  - `upload/` is git-ignored; the directory is created on demand.
 */

/** Storage root. Overridable for deployments whose cwd differs from the repo. */
function capturesRoot(): string {
  if (process.env.NEXORA_CAPTURE_DIR) return path.resolve(process.env.NEXORA_CAPTURE_DIR)
  return path.join(process.cwd(), 'upload', 'captures')
}

/**
 * A safe extension derived from the ORIGINAL client filename: the last
 * dot-segment, lowercased, alphanumeric only, ≤10 chars. Anything else
 * (no dot, dot at the end, unicode, separators, too long) yields ''.
 */
export function safeExtension(originalName: string): string {
  const i = originalName.lastIndexOf('.')
  if (i === -1 || i === originalName.length - 1) return ''
  const raw = originalName.slice(i + 1).toLowerCase()
  if (!/^[a-z0-9]{1,10}$/.test(raw)) return ''
  return `.${raw}`
}

/**
 * Display name for the fileName column / Content-Disposition: the basename of
 * the client-supplied name (both / and \ separators stripped — a full client
 * path must never be stored), control characters removed, length-capped.
 */
export function displayFileName(originalName: string, fallback = 'file'): string {
  const base = originalName.split(/[\\/]/).pop() ?? ''
  const clean = base.replace(/[\u0000-\u001f\u007f]/g, '').trim()
  if (!clean) return fallback
  return clean.length > 180 ? clean.slice(0, 177) + '…' : clean
}

/** Containment check: strictly INSIDE root (the root itself is not a file). */
function isUnderRoot(abs: string, root: string): boolean {
  return abs.startsWith(root + path.sep)
}

/**
 * Persist the original capture binary. Returns the root-relative storage path
 * (e.g. `cmwicuxgy…xyz.pdf`) on success; THROWS on failure so the caller can
 * apply its own best-effort policy (log + keep the capture).
 */
export async function saveCaptureFile(
  inboxItemId: string,
  originalName: string,
  mime: string,
  bytes: Buffer
): Promise<string> {
  // The id is the primary path component — accept only server-shaped ids.
  if (!/^[A-Za-z0-9_-]{1,64}$/.test(inboxItemId)) {
    throw new Error(`Refusing to store capture file for invalid item id: ${JSON.stringify(inboxItemId.slice(0, 20))}`)
  }
  if (bytes.length === 0) throw new Error('Refusing to store an empty capture file')
  const root = capturesRoot()
  const relPath = `${inboxItemId}${safeExtension(originalName)}`
  const abs = path.join(root, relPath)
  // Defense in depth — by construction (validated id + validated extension)
  // the path is always under the root; assert it anyway.
  if (!isUnderRoot(path.resolve(abs), path.resolve(root))) {
    throw new Error('Capture file path escaped the storage root')
  }
  await mkdir(root, { recursive: true })
  await writeFile(abs, bytes)
  return relPath
}

/**
 * Read a stored capture file. Returns the bytes, or null when the pointer is
 * missing, outside the root (traversal/corruption guard), or the read fails —
 * callers translate null into a 404, never a 500.
 */
export async function readCaptureFile(relPath: string | null | undefined): Promise<Buffer | null> {
  if (typeof relPath !== 'string' || relPath.length === 0) return null
  const root = capturesRoot()
  let abs: string
  try {
    abs = path.resolve(root, relPath)
  } catch {
    return null
  }
  // 1) Lexical containment: an absolute or ../-laden pointer never resolves
  //    under the root, so it is rejected before touching the filesystem.
  if (!isUnderRoot(abs, path.resolve(root))) return null
  try {
    if (!existsSync(abs)) return null
    // 2) Symlink containment: resolve the REAL path of both file and root —
    //    a symlinked file (we never create one, but defense in depth) must
    //    still land inside the real captures directory.
    const realAbs = realpathSync(abs)
    const realRoot = realpathSync(root)
    if (!isUnderRoot(realAbs, realRoot)) return null
    return await readFile(abs)
  } catch {
    return null
  }
}

/** Best-effort unlink. Never throws — a missing file is already "deleted". */
export async function deleteCaptureFile(relPath: string | null | undefined): Promise<void> {
  if (typeof relPath !== 'string' || relPath.length === 0) return
  try {
    const root = capturesRoot()
    const abs = path.resolve(root, relPath)
    if (!isUnderRoot(abs, path.resolve(root))) return
    await unlink(abs)
  } catch {
    /* best-effort: ENOENT (already gone) or any other failure is fine here */
  }
}

/**
 * Sniff an audio buffer's MIME type from magic bytes. Used by the voice
 * capture route when the caller (connector service, raw API client) does not
 * send a mimeType — the UI always sends one. Returns null for unknown bytes.
 */
export function sniffAudioMime(bytes: Buffer): { mime: string; ext: string } | null {
  if (bytes.length < 12) return null
  // MP3: ID3v2 tag or an MPEG frame sync (0xFF 0xEx/0xFx).
  if (bytes.subarray(0, 3).toString('latin1') === 'ID3') return { mime: 'audio/mpeg', ext: '.mp3' }
  if (bytes[0] === 0xff && (bytes[1] & 0xe0) === 0xe0) return { mime: 'audio/mpeg', ext: '.mp3' }
  // WAV: RIFF....WAVE
  if (
    bytes.subarray(0, 4).toString('latin1') === 'RIFF' &&
    bytes.subarray(8, 12).toString('latin1') === 'WAVE'
  ) {
    return { mime: 'audio/wav', ext: '.wav' }
  }
  // Ogg (Vorbis/Opus)
  if (bytes.subarray(0, 4).toString('latin1') === 'OggS') return { mime: 'audio/ogg', ext: '.ogg' }
  // WebM/Matroska EBML header
  if (bytes[0] === 0x1a && bytes[1] === 0x45 && bytes[2] === 0xdf && bytes[3] === 0xa3) {
    return { mime: 'audio/webm', ext: '.webm' }
  }
  // MP4/M4A: «....ftyp» at offset 4
  if (bytes.subarray(4, 8).toString('latin1') === 'ftyp') return { mime: 'audio/mp4', ext: '.m4a' }
  // FLAC
  if (bytes.subarray(0, 4).toString('latin1') === 'fLaC') return { mime: 'audio/flac', ext: '.flac' }
  return null
}

/**
 * Strip the server-internal storage pointer before serializing an InboxItem
 * to a client. fileName/fileMime/fileSizeBytes stay (the UI renders them);
 * storagePath never leaves the server.
 */
export function stripStoragePath<T extends { storagePath?: string | null }>(item: T): Omit<T, 'storagePath'> {
  const { storagePath: _storagePath, ...rest } = item
  return rest
}
