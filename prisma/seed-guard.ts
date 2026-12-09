/**
 * Guard for the destructive demo seed (prisma/seed.ts wipes product tables,
 * including the append-only AuditLog and LedgerEntry).
 *
 * The seed may run only when
 *   - the database holds no product data (fresh / provisioned-empty) and it is
 *     not a production environment, or
 *   - the operator forces it: NEXORA_SEED_FORCE=1 (or `--force`).
 */
export type SeedGuardInput = {
  nodeEnv: string | undefined
  force: boolean
  /** Total rows across product tables (contacts, deals, ledger, audit, ...). */
  productRows: number
}

export function seedRefusal(input: SeedGuardInput): string | null {
  if (input.force) return null
  if (input.nodeEnv === 'production') {
    return 'refusing to seed: NODE_ENV=production (set NEXORA_SEED_FORCE=1 to override)'
  }
  if (input.productRows > 0) {
    return `refusing to seed: database already holds ${input.productRows} product rows and the seed wipes them, ledger and audit history included (set NEXORA_SEED_FORCE=1 to override)`
  }
  return null
}

export function seedForced(argv: string[], env: Record<string, string | undefined>): boolean {
  return env.NEXORA_SEED_FORCE === '1' || argv.includes('--force')
}

/**
 * NEXORA_SEED_PRINCIPALS_ONLY=1 stops the seed after the two partner rows
 * (required for sign-in) are in place: no demo companies, contacts, deals,
 * ledger or audit rows. Used to build a production database template (D63).
 */
export function seedPrincipalsOnly(env: Record<string, string | undefined>): boolean {
  return env.NEXORA_SEED_PRINCIPALS_ONLY === '1'
}
