import { NextRequest, NextResponse } from 'next/server'
import { requireUser, handleError } from '@/lib/session'
import { getOrCreatePrefs, updatePrefs, WATCH_MODES, CAPTURE_CHANNELS } from '@/lib/prefs'

/**
 * GET   /api/preferences — the signed-in partner's automation preferences.
 *       Lazy-provisioned with schema defaults on first read (D19): no setup
 *       screen, everything automatic until the partner opts out.
 * PATCH /api/preferences — partial update, auto-saved by the Settings UI on
 *       every control change. Enum fields are validated server-side.
 */

export async function GET(req: NextRequest) {
  try {
    const user = await requireUser(req)
    const prefs = await getOrCreatePrefs(user.id)
    return NextResponse.json({ prefs })
  } catch (e) { return handleError(e, req) }
}

export async function PATCH(req: NextRequest) {
  try {
    const user = await requireUser(req)
    const body = await req.json().catch(() => null)
    if (!body || typeof body !== 'object' || Array.isArray(body)) {
      return NextResponse.json({ ok: false, error: 'Invalid body' }, { status: 400 })
    }

    if (body.defaultWatchMode !== undefined && !(WATCH_MODES as readonly string[]).includes(body.defaultWatchMode)) {
      return NextResponse.json({ ok: false, error: `defaultWatchMode must be one of ${WATCH_MODES.join(', ')}` }, { status: 400 })
    }
    if (body.defaultCaptureChannel !== undefined && !(CAPTURE_CHANNELS as readonly string[]).includes(body.defaultCaptureChannel)) {
      return NextResponse.json({ ok: false, error: `defaultCaptureChannel must be one of ${CAPTURE_CHANNELS.join(', ')}` }, { status: 400 })
    }
    for (const key of ['autoSyncSources', 'autoCreateContacts', 'notifyOverdueTasks', 'notifyNewCaptures', 'onboardingDismissed']) {
      if (body[key] !== undefined && typeof body[key] !== 'boolean') {
        return NextResponse.json({ ok: false, error: `${key} must be a boolean` }, { status: 400 })
      }
    }

    const prefs = await updatePrefs(user.id, body)
    return NextResponse.json({ prefs })
  } catch (e) { return handleError(e, req) }
}