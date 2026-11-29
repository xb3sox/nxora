import { db } from '@/lib/db'

/**
 * Server-side automation preferences (D19) — channels are the source of truth.
 * The single authority for the enum domains; the client mirrors these in
 * src/lib/store.ts (UserPrefs).
 */

export const WATCH_MODES = ['ALL', 'MENTIONS', 'SUMMARY'] as const
export const CAPTURE_CHANNELS = ['MANUAL', 'WHATSAPP', 'TELEGRAM', 'VOICE', 'EMAIL', 'DOCUMENT'] as const

export type WatchMode = (typeof WATCH_MODES)[number]
export type CaptureChannel = (typeof CAPTURE_CHANNELS)[number]

/** Validated watch mode for a prefs row (unknown values fall back to ALL). */
export function safeWatchMode(value: string): WatchMode {
  return (WATCH_MODES as readonly string[]).includes(value) ? (value as WatchMode) : 'ALL'
}

/** Validated capture channel for a prefs row (unknown values fall back to MANUAL). */
export function safeCaptureChannel(value: string): CaptureChannel {
  return (CAPTURE_CHANNELS as readonly string[]).includes(value) ? (value as CaptureChannel) : 'MANUAL'
}

/**
 * Lazy-provision: the defaults live in the schema, so the row is created on
 * first read — a partner never faces a setup screen. Every preference is
 * "automatic" until the partner explicitly chooses otherwise in Settings.
 */
export async function getOrCreatePrefs(userId: string) {
  const existing = await db.userPrefs.findUnique({ where: { userId } })
  if (existing) return existing
  try {
    return await db.userPrefs.create({ data: { userId } })
  } catch {
    // Raced a concurrent provision — read the winner.
    return db.userPrefs.findUniqueOrThrow({ where: { userId } })
  }
}

/** Whitelisted partial update (callers validate enums via safe* helpers). */
export async function updatePrefs(
  userId: string,
  patch: {
    autoSyncSources?: boolean
    defaultWatchMode?: string
    autoCreateContacts?: boolean
    defaultCaptureChannel?: string
    notifyOverdueTasks?: boolean
    notifyNewCaptures?: boolean
    onboardingDismissed?: boolean
  }
) {
  await getOrCreatePrefs(userId)
  return db.userPrefs.update({
    where: { userId },
    data: {
      ...(typeof patch.autoSyncSources === 'boolean' ? { autoSyncSources: patch.autoSyncSources } : {}),
      ...(patch.defaultWatchMode !== undefined ? { defaultWatchMode: safeWatchMode(patch.defaultWatchMode) } : {}),
      ...(typeof patch.autoCreateContacts === 'boolean' ? { autoCreateContacts: patch.autoCreateContacts } : {}),
      ...(patch.defaultCaptureChannel !== undefined ? { defaultCaptureChannel: safeCaptureChannel(patch.defaultCaptureChannel) } : {}),
      ...(typeof patch.notifyOverdueTasks === 'boolean' ? { notifyOverdueTasks: patch.notifyOverdueTasks } : {}),
      ...(typeof patch.notifyNewCaptures === 'boolean' ? { notifyNewCaptures: patch.notifyNewCaptures } : {}),
      ...(typeof patch.onboardingDismissed === 'boolean' ? { onboardingDismissed: patch.onboardingDismissed } : {}),
    },
  })
}
