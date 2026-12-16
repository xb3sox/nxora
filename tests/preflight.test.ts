import { describe, it, expect } from 'vitest'
import { databaseChecks, databaseFile, envChecks } from '../scripts/lib/preflight'

const good = {
  NEXORA_SESSION_SECRET: 'a'.repeat(64),
  NEXORA_ACCESS_CODE: 'a-long-private-code',
  NEXT_INTERNAL_SERVICE_TOKEN: 'b'.repeat(64),
  NEXORA_ALLOWED_ORIGINS: 'https://nexora.example',
  DATABASE_URL: 'file:/data/nexora/nexora.db',
}
const failed = (env: Record<string, string | undefined>, cwd = '/home/z/my-project') =>
  envChecks(env, cwd).filter(c => !c.ok).map(c => c.name)

describe('production preflight (D73)', () => {
  it('a complete environment passes', () => {
    expect(failed(good)).toEqual([])
  })

  it('a missing or short secret fails, and no detail ever carries a secret', () => {
    expect(failed({ ...good, NEXORA_SESSION_SECRET: undefined })).toContain('NEXORA_SESSION_SECRET')
    expect(failed({ ...good, NEXT_INTERNAL_SERVICE_TOKEN: 'short' })).toContain('NEXT_INTERNAL_SERVICE_TOKEN')
    const text = JSON.stringify(envChecks(good, '/x'))
    expect(text).not.toContain(good.NEXORA_SESSION_SECRET)
    expect(text).not.toContain(good.NEXORA_ACCESS_CODE)
  })

  it('two secrets with one value fail', () => {
    expect(failed({ ...good, NEXT_INTERNAL_SERVICE_TOKEN: good.NEXORA_SESSION_SECRET })).toContain('secrets differ')
  })

  it('the allowed origin must be a bare https origin', () => {
    for (const bad of [undefined, 'http://nexora.example', 'https://nexora.example/', 'https://nexora.example/app', 'nexora.example']) {
      expect(failed({ ...good, NEXORA_ALLOWED_ORIGINS: bad })).toContain('NEXORA_ALLOWED_ORIGINS')
    }
    expect(failed({ ...good, NEXORA_ALLOWED_ORIGINS: 'https://a.example, https://b.example' })).toEqual([])
  })

  it('a database inside the project or the published package fails', () => {
    for (const bad of [undefined, 'file:./db/custom.db', 'file:/home/z/my-project/db/custom.db', 'file:/app/db/custom.db', 'file:/app/next-service-dist/db/custom.db', 'postgres://x']) {
      expect(failed({ ...good, DATABASE_URL: bad })).toContain('DATABASE_URL')
    }
    expect(failed({ ...good, DATABASE_URL: 'file:/home/z/my-project-data/nexora.db' })).toEqual([])
    // Anywhere under /app is the package, and the project counts whatever directory the check runs from.
    expect(failed({ ...good, DATABASE_URL: 'file:/app/data/nexora.db' })).toContain('DATABASE_URL')
    expect(failed({ ...good, DATABASE_URL: 'file:/app/db/../data/nexora.db' })).toContain('DATABASE_URL')
    expect(envChecks({ ...good, DATABASE_URL: 'file:/home/z/my-project/db/custom.db' }, ['/somewhere/else', '/home/z/my-project']).find(c => c.name === 'DATABASE_URL')?.ok).toBe(false)
  })

  it('reads the file out of a file: URL', () => {
    expect(databaseFile('file:/data/x.db?connection_limit=1')).toBe('/data/x.db')
    expect(databaseFile('file:relative.db')).toBeNull()
  })

  it('the database must hold the two partners, and nothing else before the first real use', () => {
    const names = (c: ReturnType<typeof databaseChecks>) => c.filter(x => !x.ok).map(x => x.name)
    expect(names(databaseChecks({ exists: true, users: 2, productRows: 0 }, true))).toEqual([])
    expect(names(databaseChecks({ exists: true, users: 2, productRows: 77 }, true))).toEqual(['no demo data'])
    expect(names(databaseChecks({ exists: true, users: 2, productRows: 77 }, false))).toEqual([])
    expect(names(databaseChecks({ exists: false, users: null, productRows: null }, true))).toEqual(['database file', 'partner accounts', 'no demo data'])
  })
})
