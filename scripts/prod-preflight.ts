/**
 * Production preflight (D73) — read-only. Run it with the SAME environment the
 * published app will have, before real use and after every publish:
 *
 *   bun scripts/prod-preflight.ts --first-boot                 before the first real use
 *   bun scripts/prod-preflight.ts --url https://name.example   also asks the live app for /api/health
 *
 * Prints one line per check and exits 1 when any fails. It never prints a
 * secret, and writes nothing.
 */
import { existsSync } from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { databaseChecks, databaseFile, envChecks, type Check, type DatabaseFacts } from './lib/preflight'

async function readDatabase(url: string | undefined): Promise<DatabaseFacts> {
  const file = databaseFile(url)
  if (file === null || !existsSync(file)) return { exists: false, users: null, productRows: null }
  try {
    const { PrismaClient } = await import('@prisma/client')
    const prisma = new PrismaClient({ datasourceUrl: url, log: [] })
    try {
      const [users, ...rows] = await Promise.all([
        prisma.user.count(),
        prisma.company.count(),
        prisma.contact.count(),
        prisma.opportunity.count(),
        prisma.deal.count(),
        prisma.ledgerEntry.count(),
      ])
      return { exists: true, users, productRows: rows.reduce((a, b) => a + b, 0) }
    } finally {
      await prisma.$disconnect().catch(() => undefined)
    }
  } catch {
    return { exists: true, users: null, productRows: null }
  }
}

async function healthCheck(base: string): Promise<Check> {
  const name = 'live /api/health'
  try {
    const res = await fetch(new URL('/api/health', base), { signal: AbortSignal.timeout(15_000) })
    const body = (await res.json().catch(() => ({}))) as { status?: string; db?: { connected?: boolean } }
    const ok = res.status === 200 && body.status === 'ok' && body.db?.connected === true
    return { name, ok, detail: `HTTP ${res.status}, status ${body.status ?? 'unknown'}, database ${body.db?.connected ? 'connected' : 'not connected'}` }
  } catch (e) {
    return { name, ok: false, detail: e instanceof Error ? e.message : String(e) }
  }
}

async function main(): Promise<void> {
  const args = process.argv.slice(2)
  const urlAt = args.indexOf('--url')
  const checks = [
    // The project is where this script lives, whatever directory it is run from.
    ...envChecks(process.env, [process.cwd(), path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')]),
    ...databaseChecks(await readDatabase(process.env.DATABASE_URL), args.includes('--first-boot')),
  ]
  if (urlAt !== -1 && args[urlAt + 1]) checks.push(await healthCheck(args[urlAt + 1]))
  for (const c of checks) console.log(`${c.ok ? 'PASS' : 'FAIL'}  ${c.name} — ${c.detail}`)
  if (existsSync(path.join(process.cwd(), '.env'))) {
    console.log('NOTE  a .env file is in this directory and bun loads it: the values checked above may come from it, not from the published app\'s settings. Run this where the published app\'s own variables are set.')
  }
  console.log('NOTE  a PASS here does not prove the published app uses this database: only the "app is empty" and "publish once more" checks of docs/ZAI-DEPLOY.md step 5 do.')
  const failed = checks.filter(c => !c.ok).length
  console.log(failed === 0 ? '\nAll checks passed.' : `\n${failed} check(s) failed. Do not go live.`)
  process.exit(failed === 0 ? 0 : 1)
}

main().catch((error: unknown) => {
  console.error('[preflight]', error)
  process.exit(1)
})
