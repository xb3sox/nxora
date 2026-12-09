import { describe, expect, it } from 'vitest'
import { seedForced, seedRefusal } from '../prisma/seed-guard'

describe('seed guard', () => {
  it('allows an empty development database', () => {
    expect(seedRefusal({ nodeEnv: 'development', force: false, productRows: 0 })).toBeNull()
  })
  it('refuses a database that has data', () => {
    expect(seedRefusal({ nodeEnv: 'development', force: false, productRows: 3 })).toMatch(/refusing/)
  })
  it('refuses production even when empty', () => {
    expect(seedRefusal({ nodeEnv: 'production', force: false, productRows: 0 })).toMatch(/production/)
  })
  it('allows everything when forced', () => {
    expect(seedRefusal({ nodeEnv: 'production', force: true, productRows: 9 })).toBeNull()
  })
  it('reads force from env or argv', () => {
    expect(seedForced([], { NEXORA_SEED_FORCE: '1' })).toBe(true)
    expect(seedForced(['--force'], {})).toBe(true)
    expect(seedForced([], {})).toBe(false)
  })
})
