/**
 * Haraj listing collector — run lock (D67). One run at a time per database:
 * two runs side by side would double the request rate towards Haraj and could
 * both store the same listing. The lock is a file next to the SQLite file,
 * created exclusively; a run refreshes it before every request, and a lock
 * nobody refreshed for LOCK_STALE_MS belongs to a run that died and is taken
 * over. The file holds a random token, the process id and a time — nothing
 * else.
 *
 * Node file system only: used by `scripts/collect-haraj.ts`, never by the
 * web server.
 */
import { randomUUID } from 'node:crypto'
import { closeSync, openSync, readFileSync, statSync, unlinkSync, utimesSync, writeSync } from 'node:fs'
import path from 'node:path'

/**
 * A lock older than this is stale. Longer than the longest gap between two
 * refreshes: the 10-minute pause ceiling plus one request.
 */
export const LOCK_STALE_MS = 30 * 60_000
const LOCK_SUFFIX = '.collect-haraj.lock'

/**
 * Where the lock lives: next to the database file `DATABASE_URL` names
 * (Prisma reads a relative SQLite path from the `prisma/` directory), else
 * next to `db/custom.db` — the same fallback as `src/lib/db.ts`.
 */
export function runLockPath(databaseUrl: string | undefined, cwd: string): string {
  const raw = (databaseUrl ?? '').replace(/^file:/, '').replace(/\?.*$/, '')
  if (!raw) return path.join(cwd, 'db', `custom.db${LOCK_SUFFIX}`)
  return (path.isAbsolute(raw) ? path.normalize(raw) : path.resolve(cwd, 'prisma', raw)) + LOCK_SUFFIX
}

export interface RunLock {
  /** Refresh the lock so a long run is not taken for a dead one. */
  touch: () => void
  /** Remove the lock — only if this run still holds it. */
  release: () => void
}

const isCode = (e: unknown, code: string) => (e as NodeJS.ErrnoException | null)?.code === code

/**
 * Take the lock, or return null when another run holds it. A stale lock is
 * removed and taken once. Throws when the file cannot be created for any
 * other reason — the caller must not run unlocked.
 */
export function acquireRunLock(file: string, now: () => number = Date.now, staleMs = LOCK_STALE_MS): RunLock | null {
  const token = randomUUID()
  const create = (): boolean => {
    let fd: number
    try {
      fd = openSync(file, 'wx')
    } catch (e) {
      if (isCode(e, 'EEXIST')) return false
      throw e
    }
    try { writeSync(fd, `${token} pid ${process.pid} ${new Date().toISOString()}\n`) } finally { closeSync(fd) }
    return true
  }
  if (!create()) {
    let age: number
    try {
      age = now() - statSync(file).mtimeMs
    } catch (e) {
      if (!isCode(e, 'ENOENT')) throw e
      age = Number.POSITIVE_INFINITY // released between the two calls
    }
    if (age <= staleMs) return null
    try { unlinkSync(file) } catch (e) { if (!isCode(e, 'ENOENT')) throw e }
    if (!create()) return null
  }
  const mine = (): boolean => {
    try { return readFileSync(file, 'utf8').startsWith(`${token} `) } catch { return false }
  }
  return {
    touch: () => {
      if (!mine()) return
      const at = new Date()
      try { utimesSync(file, at, at) } catch { /* the next refresh tries again */ }
    },
    release: () => {
      if (!mine()) return
      try { unlinkSync(file) } catch { /* already gone */ }
    },
  }
}
