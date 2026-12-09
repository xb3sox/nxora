import { randomBytes } from 'node:crypto'
import { linkSync, readFileSync, unlinkSync, writeFileSync } from 'node:fs'
import path from 'node:path'

/**
 * Development-only internal service token (D50).
 *
 * When NEXT_INTERNAL_SERVICE_TOKEN is not set outside production, the web app
 * and the connector service share a random per-install token kept in a
 * git-ignored file at the repository root. Whichever process starts first
 * creates it (owner read/write only); the other reads it. Nothing guessable
 * ever ships in the repository.
 *
 * mini-services/connector-service/index.ts carries the same few lines (it is
 * an independent project and cannot import from src/) — keep them in step.
 */
export const DEV_TOKEN_FILE = '.dev-internal-token'

const valid = (t: string) => /^[0-9a-f]{64}$/.test(t)

function read(file: string): string {
  try { return readFileSync(file, 'utf8').trim() } catch { return '' }
}

/** Read the token in `file`, creating it atomically when it does not exist. */
export function readOrCreateDevToken(file: string): string {
  const existing = read(file)
  if (valid(existing)) return existing
  // Write the full value to a private temp file, then hard-link it into place:
  // link() fails if the target exists, so two processes starting together
  // agree on one token and a reader never sees a half-written file.
  const tmp = `${file}.${process.pid}.${randomBytes(4).toString('hex')}.tmp`
  writeFileSync(tmp, randomBytes(32).toString('hex') + '\n', { mode: 0o600, flag: 'wx' })
  try { linkSync(tmp, file) } catch { /* another process won, or the file is unusable (checked below) */ }
  try { unlinkSync(tmp) } catch { /* best effort */ }
  const token = read(file)
  if (!valid(token)) {
    throw new Error(`${file} is not a valid dev service token — delete it and restart, or set NEXT_INTERNAL_SERVICE_TOKEN.`)
  }
  return token
}

let cached: string | null = null

/** The shared dev token for this checkout (process.cwd() is the repo root for `next dev`). */
export function devServiceToken(): string {
  cached ??= readOrCreateDevToken(path.join(process.cwd(), DEV_TOKEN_FILE))
  return cached
}
