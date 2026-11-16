import { PrismaClient } from '@prisma/client'

const globalForPrisma = globalThis as unknown as {
  prisma: PrismaClient | undefined
}

/**
 * The cached instance is only reused when it matches the CURRENT generated
 * client. During development `prisma db push` can regenerate the client while
 * the dev server keeps running; a stale cached instance would be missing the
 * new models (db.integrationConnection === undefined). Detect that and rebuild.
 */
function createClient(): PrismaClient {
  return new PrismaClient({
    log: ['query'],
  })
}

function resolveClient(): PrismaClient {
  const cached = globalForPrisma.prisma
  if (cached && typeof cached.integrationConnection !== 'undefined') return cached
  if (cached) {
    void cached.$disconnect().catch(() => undefined)
  }
  const fresh = createClient()
  globalForPrisma.prisma = fresh
  return fresh
}

export const db: PrismaClient = resolveClient()