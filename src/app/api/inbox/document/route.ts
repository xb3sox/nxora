import { NextRequest, NextResponse } from 'next/server'
import { db } from '@/lib/db'
import { requireUser, handleError, HttpError } from '@/lib/session'
import { audit } from '@/lib/audit'
import { processInBackground } from '@/lib/extract'
import { publishRefresh } from '@/lib/events-bus'

/**
 * POST /api/inbox/document — document ingestion (multipart form-data, field "file").
 * Supported: PDF (pdf-parse), DOCX (mammoth), and plain text formats
 * (txt / md / csv / json / rtf / log). Extracted text is preserved as the
 * capture content and flows into the automatic pipeline. Idempotent per
 * owner on `doc:<name>:<size>`.
 */
const MAX_FILE_BYTES = 15 * 1024 * 1024 // 15 MB
const MAX_CONTENT_CHARS = 40_000

const TEXT_EXT = new Set(['txt', 'md', 'csv', 'json', 'rtf', 'log', 'vcf', 'yml', 'yaml', 'xml', 'html'])

function ext(name: string): string {
  const i = name.lastIndexOf('.')
  return i === -1 ? '' : name.slice(i + 1).toLowerCase()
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
    const form = await req.formData()
    const file = form.get('file')
    if (!(file instanceof File)) throw new HttpError(400, 'file field is required')
    if (file.size > MAX_FILE_BYTES) throw new HttpError(413, 'File too large (max 15 MB)')
    if (file.size === 0) throw new HttpError(400, 'File is empty')

    const name = file.name || 'document'
    const originalRef = `doc:${name}:${file.size}`
    const dupe = await db.inboxItem.findFirst({
      where: { ownerId: user.id, originalRef },
    })
    if (dupe) return NextResponse.json({ item: dupe, deduplicated: true }, { status: 200 })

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

    const item = await db.inboxItem.create({
      data: {
        channel: 'DOCUMENT',
        senderName: (form.get('senderName') as string | null)?.trim() || user.name,
        senderInfo: `${name} · ${Math.ceil(file.size / 1024)} KB`,
        subject: name,
        content: text,
        originalRef,
        contactId: (form.get('contactId') as string | null) || null,
        ownerId: user.id,
      },
    })
    await audit(user.id, 'inbox.capture', 'InboxItem', item.id, { channel: 'DOCUMENT', file: name, bytes: file.size })
    processInBackground(item.id, user.id)
    publishRefresh(user.id, ['inbox', 'notifications'])
    return NextResponse.json({ item, chars: text.length, processing: true }, { status: 201 })
  } catch (e) { return handleError(e, req) }
}
