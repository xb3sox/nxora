import { NextRequest, NextResponse } from 'next/server'
import { db } from '@/lib/db'
import { requireUser, handleError, HttpError } from '@/lib/session'
import { audit } from '@/lib/audit'
import { processInBackground } from '@/lib/extract'
import { publishRefresh } from '@/lib/events-bus'
import { deleteCaptureFile, displayFileName, saveCaptureFile, stripStoragePath } from '@/lib/capture-files'
import { assertLinkable } from '@/lib/related'
import { INVALID_BODY, readBodyBytes } from '@/lib/body'
import { MULTIPART_ENVELOPE_BYTES, declaredTooLarge } from '@/lib/body-limit'

/**
 * POST /api/inbox/document — document ingestion (multipart form-data, field "file").
 * Supported: PDF (pdf-parse), DOCX (mammoth), and plain text formats
 * (txt / md / csv / json / rtf / log). Extracted text is preserved as the
 * capture content and flows into the automatic pipeline. Idempotent per
 * owner on `doc:<name>:<size>`.
 *
 * D42 int-file-storage: the ORIGINAL binary is persisted for EVERY supported
 * type (pdf, docx and the text formats alike — the original file is the
 * artifact; the extraction is derived). On an idempotent replay (dedupe hit)
 * nothing is re-stored. Storage is BEST-EFFORT: if the file write or the
 * metadata update fails, the capture still succeeds with the extracted text
 * (chosen over failing before row creation — text extraction + the pipeline
 * are the product; original-bytes retrieval is a convenience layered on top).
 *
 * D68: the upload is bounded BEFORE any of it is buffered — on the declared
 * Content-Length first, then while the body is read (a chunked body declares
 * nothing). The ceiling leaves room for the multipart envelope, so the exact
 * per-file cap below stays the one that answers for a file that is too big.
 */
const MAX_FILE_BYTES = 15 * 1024 * 1024 // 15 MB
const MAX_BODY_BYTES = MAX_FILE_BYTES + MULTIPART_ENVELOPE_BYTES
const TOO_LARGE = 'File too large (max 15 MB)'
const MAX_CONTENT_CHARS = 40_000

const TEXT_EXT = new Set(['txt', 'md', 'csv', 'json', 'rtf', 'log', 'vcf', 'yml', 'yaml', 'xml', 'html'])

/** Content-Type for retrieval: the browser-supplied type wins; curl/raw
 * multipart callers often omit it, so fall back to a per-extension map. */
const MIME_BY_EXT: Record<string, string> = {
  pdf: 'application/pdf',
  docx: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  txt: 'text/plain',
  md: 'text/markdown',
  csv: 'text/csv',
  json: 'application/json',
  rtf: 'application/rtf',
  log: 'text/plain',
  vcf: 'text/vcard',
  yml: 'text/yaml',
  yaml: 'text/yaml',
  xml: 'application/xml',
  html: 'text/html',
}

function ext(name: string): string {
  const i = name.lastIndexOf('.')
  return i === -1 ? '' : name.slice(i + 1).toLowerCase()
}

function storedMime(name: string, provided: string): string {
  if (provided && provided !== 'application/octet-stream') return provided.split(';')[0].trim()
  return MIME_BY_EXT[ext(name)] ?? 'application/octet-stream'
}

async function extractText(name: string, buf: Buffer): Promise<string> {
  const e = ext(name)
  if (TEXT_EXT.has(e)) return buf.toString('utf8')
  if (e === 'pdf') {
    // pdf-parse v2 API: instantiate with the buffer, then extract text.
    const { PDFParse } = await import('pdf-parse')
    const parser = new PDFParse({ data: new Uint8Array(buf) })
    try {
      const out = await parser.getText()
      return out.text ?? ''
    } finally {
      await parser.destroy()
    }
  }
  if (e === 'docx') {
    const mammoth = await import('mammoth')
    const out = await mammoth.extractRawText({ buffer: buf })
    return out.value ?? ''
  }
  if (e === 'doc') throw new HttpError(415, 'Legacy .doc is not supported — save as .docx or PDF')
  throw new HttpError(415, `Unsupported file type: ${e || 'unknown'}`)
}

export async function POST(req: NextRequest) {
  try {
    const user = await requireUser(req)
    if (declaredTooLarge(req.headers.get('content-length'), MAX_BODY_BYTES)) throw new HttpError(413, TOO_LARGE)
    let form: FormData
    try {
      const bytes = await readBodyBytes(req, MAX_BODY_BYTES)
      form = await new Response(bytes, { headers: { 'content-type': req.headers.get('content-type') ?? '' } }).formData()
    } catch (err) {
      if (err instanceof HttpError && err.status === 413) throw new HttpError(413, TOO_LARGE)
      // A JSON (or otherwise non-multipart) body cannot be parsed: that is
      // the caller's mistake, not a server failure.
      throw new HttpError(400, INVALID_BODY)
    }
    const file = form.get('file')
    if (!(file instanceof File)) throw new HttpError(400, 'file field is required')
    if (file.size > MAX_FILE_BYTES) throw new HttpError(413, TOO_LARGE)
    if (file.size === 0) throw new HttpError(400, 'File is empty')

    const name = file.name || 'document'
    // Display-safe name (basename, control chars stripped, length-capped) —
    // used everywhere the name is RENDERED; the raw name still feeds the
    // dedupe key exactly as before.
    const displayName = displayFileName(name, 'document')
    const originalRef = `doc:${name}:${file.size}`
    const dupe = await db.inboxItem.findFirst({
      where: { ownerId: user.id, originalRef },
    })
    // Idempotent replay — return the original record; the already-stored file
    // (if any) keeps pointing at the same bytes, nothing is re-stored.
    if (dupe) return NextResponse.json({ item: stripStoragePath(dupe), deduplicated: true }, { status: 200 })

    const buf = Buffer.from(await file.arrayBuffer())
    let text = ''
    try {
      text = await extractText(name, buf)
    } catch (err) {
      if (err instanceof HttpError) throw err
      const detail = err instanceof Error ? err.message.slice(0, 120) : 'invalid document'
      throw new HttpError(422, `Could not read ${name} — ${detail}`)
    }
    if (!text.trim()) throw new HttpError(422, `No readable text found in ${name} (scanned image PDFs are not OCR-ready yet)`)
    if (text.length > MAX_CONTENT_CHARS) text = text.slice(0, MAX_CONTENT_CHARS) + '\n…[truncated]'

    await assertLinkable('CONTACT', form.get('contactId'), user.id)

    let item = await db.inboxItem.create({
      data: {
        channel: 'DOCUMENT',
        senderName: (form.get('senderName') as string | null)?.trim() || user.name,
        senderInfo: `${displayName} · ${Math.ceil(file.size / 1024)} KB`,
        subject: displayName,
        content: text,
        originalRef,
        contactId: (form.get('contactId') as string | null) || null,
        ownerId: user.id,
      },
    })

    // Persist the original binary (D42). BEST-EFFORT by design: a storage
    // failure (disk full, stale client during a rolling deploy) must never
    // lose the capture — the extracted text is already safe in the row. When
    // the metadata update fails after the file landed, the just-written file
    // is removed again so no unreachable orphan is left on disk.
    const mime = storedMime(name, file.type)
    try {
      const relPath = await saveCaptureFile(item.id, name, mime, buf)
      try {
        item = await db.inboxItem.update({
          where: { id: item.id },
          data: {
            fileName: displayName,
            fileMime: mime,
            fileSizeBytes: buf.length,
            storagePath: relPath,
          },
        })
      } catch (err) {
        await deleteCaptureFile(relPath)
        console.error('[nexora:document] capture file metadata not persisted (capture kept):', err)
      }
    } catch (err) {
      console.error('[nexora:document] capture file storage failed (capture kept):', err)
    }

    await audit(user.id, 'inbox.capture', 'InboxItem', item.id, {
      channel: 'DOCUMENT',
      file: name,
      bytes: file.size,
      stored: item.storagePath != null,
    })
    processInBackground(item.id, user.id)
    publishRefresh(user.id, ['inbox', 'notifications'])
    return NextResponse.json({ item: stripStoragePath(item), chars: text.length, processing: true }, { status: 201 })
  } catch (e) { return handleError(e, req) }
}
