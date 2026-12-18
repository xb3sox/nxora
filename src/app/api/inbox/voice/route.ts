import { NextRequest, NextResponse } from 'next/server'
import { db } from '@/lib/db'
import { requireUser, handleError, HttpError } from '@/lib/session'
import { audit } from '@/lib/audit'
import { processInBackground } from '@/lib/extract'
import { publishRefresh } from '@/lib/events-bus'
import { deleteCaptureFile, displayFileName, saveCaptureFile, sniffAudioMime, stripStoragePath } from '@/lib/capture-files'
import ZAI from 'z-ai-web-dev-sdk'
import { assertLinkable } from '@/lib/related'
import { z } from 'zod'
import { parseBody, optionalText } from '@/lib/body'
import { base64BodyLimit } from '@/lib/body-limit'

/**
 * POST /api/inbox/voice — voice-note ingestion.
 * Accepts { audioBase64, senderName?, originalRef?, receivedAt?, fileName?,
 * mimeType? } (JSON), transcribes with the speech-recognition service and feeds
 * the transcript straight into the automatic capture pipeline. Idempotent on
 * originalRef.
 *
 * D42 int-file-storage: after the transcript is safely captured, the original
 * audio bytes are persisted best-effort (fileName/mimeType are optional;
 * raw API callers like the connector service omit them, so the type is
 * sniffed from magic bytes and the display name falls back to the UI's
 * `voicefile:<name>:<size>` ref, then to `voice-note.<sniffed ext>`). A
 * storage failure never loses the capture — the transcript is the product.
 */
const VoiceCapture = z.object({
  audioBase64: z.string({ error: 'audioBase64 is required' }).min(1, { error: 'audioBase64 is required' }),
  mimeType: optionalText,
  caption: optionalText,
  fileName: optionalText,
  senderName: optionalText,
  senderInfo: optionalText,
  originalRef: optionalText,
  contactId: z.unknown().optional(),
  receivedAt: z.union([z.string(), z.number()], { error: 'Invalid date' })
    .refine(v => v === '' || !Number.isNaN(new Date(v).getTime()), { error: 'Invalid date' })
    .nullish(),
})

const MAX_AUDIO_BYTES = 20 * 1024 * 1024 // 20 MB audio
/** The same audio as base64 JSON — the body is refused (413) beyond this, before it is buffered (D75). */
const MAX_BODY_BYTES = base64BodyLimit(MAX_AUDIO_BYTES)

/** The inbox UI references its voice uploads as `voicefile:<name>:<size>` —
 * when the caller sends no explicit fileName, recover the original name. */
function nameFromRef(originalRef: string | null | undefined): string | null {
  if (typeof originalRef !== 'string') return null
  const m = originalRef.match(/^voicefile:(.+):\d+$/)
  return m ? m[1] : null
}

export async function POST(req: NextRequest) {
  try {
    const user = await requireUser(req)
    const body = await parseBody(req, VoiceCapture, { maxBytes: MAX_BODY_BYTES })
    const audioBase64 = body.audioBase64

    const approxBytes = Math.floor(audioBase64.length * 0.75)
    if (approxBytes > MAX_AUDIO_BYTES) throw new HttpError(413, 'Audio too large (max 20 MB)')

    if (body.originalRef) {
      const dupe = await db.inboxItem.findFirst({
        where: { ownerId: user.id, originalRef: body.originalRef },
      })
      // Idempotent replay — the original record (and its stored audio, if
      // any) is returned; nothing is re-stored.
      if (dupe) return NextResponse.json({ item: stripStoragePath(dupe), deduplicated: true }, { status: 200 })
    }

    // 1. Transcribe (the transcript becomes the preserved capture content).
    const zai = await ZAI.create()
    const res = await zai.audio.asr.create({ file_base64: audioBase64 })
    const transcript = (res.text ?? '').trim()
    if (!transcript) throw new HttpError(422, 'Transcription returned no text')

    // 2. Capture into the unified pipeline (zero manual steps afterwards).
    await assertLinkable('CONTACT', body.contactId, user.id)

    let item = await db.inboxItem.create({
      data: {
        channel: 'VOICE',
        senderName: body.senderName?.trim() || user.name,
        senderInfo: 'voice note (transcribed)',
        subject: null,
        content: transcript,
        originalRef: body.originalRef?.trim() || `voice:${Date.now()}`,
        contactId: typeof body.contactId === 'string' && body.contactId ? body.contactId : null,
        ownerId: user.id,
        receivedAt: body.receivedAt ? new Date(body.receivedAt) : new Date(),
      },
    })

    // 3. Persist the original audio (D42). BEST-EFFORT: the transcript is
    // already safe in the row; a storage failure (or a metadata update
    // failure on a stale client during a rolling deploy) must never lose the
    // capture. The just-written file is unlinked again if the metadata update
    // fails, so no unreachable orphan is left on disk.
    const audio = Buffer.from(audioBase64, 'base64')
    if (audio.length > 0) {
      const sniffed = sniffAudioMime(audio)
      const mime = body.mimeType?.trim() || sniffed?.mime || 'application/octet-stream'
      // Display name: caller-provided > UI's voicefile:<name>:<size> ref >
      // `voice-note` — with the sniffed extension appended when missing.
      const rawName =
        body.fileName?.trim() ||
        nameFromRef(body.originalRef) ||
        'voice-note'
      const displayName = /[.][A-Za-z0-9]{1,10}$/.test(rawName)
        ? displayFileName(rawName, 'voice-note')
        : displayFileName(`${rawName}${sniffed?.ext ?? ''}`, 'voice-note')
      try {
        const relPath = await saveCaptureFile(item.id, displayName, mime, audio)
        try {
          item = await db.inboxItem.update({
            where: { id: item.id },
            data: {
              fileName: displayName,
              fileMime: mime,
              fileSizeBytes: audio.length,
              storagePath: relPath,
            },
          })
        } catch (err) {
          await deleteCaptureFile(relPath)
          console.error('[nexora:voice] capture file metadata not persisted (capture kept):', err)
        }
      } catch (err) {
        console.error('[nexora:voice] capture file storage failed (capture kept):', err)
      }
    }

    await audit(user.id, 'inbox.capture', 'InboxItem', item.id, {
      channel: 'VOICE',
      audioBytes: approxBytes,
      stored: item.storagePath != null,
    })
    processInBackground(item.id, user.id)
    publishRefresh(user.id, ['inbox', 'notifications'])
    return NextResponse.json({ item: stripStoragePath(item), transcript, processing: true }, { status: 201 })
  } catch (e) { return handleError(e, req) }
}
