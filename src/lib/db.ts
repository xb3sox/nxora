import { existsSync } from 'node:fs'
import path from 'node:path'
import { PrismaClient } from '@prisma/client'

const globalForPrisma = globalThis as unknown as {
  prisma: PrismaClient | undefined
}

/**
 * DATABASE_URL fallback for published deployments.
 *
 * `.env` and `db/*.db` are git-ignored, so a freshly deployed container may
 * start with no DATABASE_URL at all. The build step provisions the database
 * (prisma/provision.ts) and copies it next to the standalone server; honor
 * the environment first, then look in the two places the file can live.
 */
function resolveDatasourceUrl(): string | undefined {
  if (process.env.DATABASE_URL) return process.env.DATABASE_URL
  const candidates = [
    path.join(process.cwd(), 'db', 'custom.db'),
    path.join(process.cwd(), '.next', 'standalone', 'db', 'custom.db'),
  ]
  for (const candidate of candidates) {
    if (existsSync(candidate)) return `file:${candidate}`
  }
  return undefined
}

/**
 * The cached instance is only reused when it matches the CURRENT generated
 * client. During development `prisma db push` can regenerate the client while
 * the dev server keeps running; a stale cached instance would be missing the
 * new models (db.integrationConnection === undefined) or the new columns
 * (db.contact.fields.aliases === undefined, later
 * db.userPrefs.fields.onboardingDismissed === undefined, later still
 * db.userPrefs.fields.dupeDismissed === undefined). Detect any such
 * drift and rebuild.
 */
function createClient(): PrismaClient {
  const datasourceUrl = resolveDatasourceUrl()
  return new PrismaClient({
    log: ['error', 'warn'],
    ...(datasourceUrl ? { datasourceUrl } : {}),
  })
}

function resolveClient(): PrismaClient {
  const cached = globalForPrisma.prisma
  if (
    cached &&
    typeof cached.integrationConnection !== 'undefined' &&
    cached.contact?.fields?.aliases !== undefined &&
    cached.userPrefs?.fields?.onboardingDismissed !== undefined &&
    cached.userPrefs?.fields?.dupeDismissed !== undefined
  ) return cached
  if (cached) {
    void cached.$disconnect().catch(() => undefined)
  }
  const fresh = createClient()
  globalForPrisma.prisma = fresh
  return fresh
}

export const db: PrismaClient = resolveClient()