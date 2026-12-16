/**
 * Production preflight rules (D73) — pure: no network, no database, no env read.
 * `scripts/prod-preflight.ts` feeds them the environment and what it counted.
 */
import path from 'node:path'

export interface Check { name: string; ok: boolean; detail: string }

/** The published package lives under /app: anything there is replaced on every publish. */
const PACKAGED_DIRS = ['/app']

/** The absolute file a `file:` DATABASE_URL points at, or null. */
export function databaseFile(url: string | undefined): string | null {
  if (!url || !url.startsWith('file:')) return null
  const file = url.slice('file:'.length).split('?')[0]
  return path.isAbsolute(file) ? path.normalize(file) : null
}

const inside = (file: string, dir: string) => file === dir || file.startsWith(dir.endsWith('/') ? dir : `${dir}/`)

/** Secrets, origins and the database location — everything known before the database is opened. */
export function envChecks(env: Record<string, string | undefined>, projectDirs: string | string[]): Check[] {
  const projects = Array.isArray(projectDirs) ? projectDirs : [projectDirs]
  const checks: Check[] = []
  const secrets = ['NEXORA_SESSION_SECRET', 'NEXORA_ACCESS_CODE', 'NEXT_INTERNAL_SERVICE_TOKEN'] as const
  for (const name of secrets) {
    const value = env[name] ?? ''
    const min = name === 'NEXORA_ACCESS_CODE' ? 12 : 32
    checks.push({
      name,
      ok: value.length >= min,
      detail: value === '' ? 'not set' : value.length >= min ? 'set' : `set but shorter than ${min} characters`,
    })
  }
  const values = secrets.map(n => env[n] ?? '').filter(Boolean)
  checks.push({
    name: 'secrets differ',
    ok: values.length === secrets.length && new Set(values).size === values.length,
    detail: values.length < secrets.length
      ? 'cannot be checked until all three are set'
      : new Set(values).size === values.length ? 'the three values are different' : 'two of the three hold the same value',
  })

  const origins = (env.NEXORA_ALLOWED_ORIGINS ?? '').split(',').map(o => o.trim()).filter(Boolean)
  const badOrigin = origins.find(o => {
    try {
      const u = new URL(o)
      return u.protocol !== 'https:' || u.origin !== o
    } catch {
      return true
    }
  })
  checks.push({
    name: 'NEXORA_ALLOWED_ORIGINS',
    ok: origins.length > 0 && badOrigin === undefined,
    detail: origins.length === 0
      ? 'not set — set it to the public address, e.g. https://name.example'
      : badOrigin !== undefined
        ? `"${badOrigin}" is not a bare https origin (scheme and host only, no path, no trailing slash)`
        : origins.join(', '),
  })

  const file = databaseFile(env.DATABASE_URL)
  const packaged = file !== null && [...projects, ...PACKAGED_DIRS].some(dir => inside(file, path.normalize(dir)))
  checks.push({
    name: 'DATABASE_URL',
    ok: file !== null && !packaged,
    detail: file === null
      ? 'not set, or not "file:" followed by an absolute path'
      : packaged
        ? `${file} is inside the project or the published package — a publish replaces it and the data is lost`
        : file,
  })
  return checks
}

export interface DatabaseFacts { exists: boolean; users: number | null; productRows: number | null }

/** What the database must hold. `firstBoot`: before real use it holds the two partners and nothing else. */
export function databaseChecks(facts: DatabaseFacts, firstBoot: boolean): Check[] {
  const checks: Check[] = [
    { name: 'database file', ok: facts.exists, detail: facts.exists ? 'found' : 'missing — create it first (docs/ZAI-DEPLOY.md step 3)' },
    {
      name: 'partner accounts',
      ok: facts.users === 2,
      detail: facts.users === null ? 'could not be read' : `${facts.users} (expected 2)`,
    },
  ]
  if (firstBoot) {
    checks.push({
      name: 'no demo data',
      ok: facts.productRows === 0,
      detail: facts.productRows === null
        ? 'could not be read'
        : facts.productRows === 0
          ? 'no companies, contacts, opportunities, deals or ledger entries'
          : `${facts.productRows} rows found — this is the demo dataset or earlier test data, not an empty production database`,
    })
  }
  return checks
}
