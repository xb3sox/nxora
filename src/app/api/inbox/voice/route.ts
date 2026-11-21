import { NextRequest, NextResponse } from 'next/server'
import { db } from '@/lib/db'
import { requireUser, handleError, HttpError } from '@/lib/session'
import { audit } from '@/lib/audit'
import { processInBackground } from '@/lib/extract'
import { publishRefresh } from '@/lib/events-bus'
import ZAI from 'z-ai-web-dev-sdk'

/**
 * POST /api/inbox/voice — voice-note ingestion.
 * Accepts { audioBase64, senderName?, originalRef?, receivedAt? } (JSON),
 * transcribes with the speech-recognition service and feeds the transcript
 * straight into the automatic capture pipeline. Idempotent on originalRef.
 */
const MAX_AUDIO_BYTES = 20 * 1024 * 1024 // 20 MB audio

export async function POST(req: NextRequest) {
  try {
    const user = await requireUser(req)
    const body = await req.json()
    const audioBase64: string | undefined = body?.audioBase64
    if (!audioBase64) throw new HttpError(400, 'audioBase64 is required')

    const approxBytes = Math.floor(audioBase64.length * 0.75)
    if (approxBytes > MAX_AUDIO_BYTES) throw new HttpError(413, 'Audio too large (max 20 MB)')

    if (body.originalRef) {
      const dupe = await db.inboxItem.findFirst({
        where: { ownerId: user.id, originalRef: body.originalRef },
      })
      if (dupe) return NextResponse.json({ item: dupe, deduplicated: true }, { status: 200 })
    }

    // 1. Transcribe (the transcript becomes the preserved capture content).
    const zai = await ZAI.create()
    const res = await zai.audio.asr.create({ file_base64: audioBase64 })
    const transcript = (res.text ?? '').trim()
    if (!transcript) throw new HttpError(422, 'Transcription returned no text')

    // 2. Capture into the unified pipeline (zero manual steps afterwards).
    const item = await db.inboxItem.create({
      data: {
        channel: 'VOICE',
        senderName: body.senderName?.trim() || user.name,
        senderInfo: 'voice note (transcribed)',
        subject: null,
        content: transcript,
        originalRef: body.originalRef?.trim() || `voice:${Date.now()}`,
        contactId: body.contactId || null,
        ownerId: user.id,
        receivedAt: body.receivedAt ? new Date(body.receivedAt) : new Date(),
      },
    })
    await audit(user.id, 'inbox.capture', 'InboxItem', item.id, { channel: 'VOICE', audioBytes: approxBytes })
    processInBackground(item.id, user.id)
    publishRefresh(user.id, ['inbox', 'notifications'])
    return NextResponse.json({ item, transcript, processing: true }, { status: 201 })
  } catch (e) { return handleError(e, req) }
}
