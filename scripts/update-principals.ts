/**
 * One-off identity update — replaces the two demo identities (Khalid Al-Rashid /
 * Sarah Al-Otaibi) with the real principals while KEEPING the existing user ids,
 * so session cookies, ownership of all seeded records and webhook tokens survive.
 *
 * Run once: bun scripts/update-principals.ts
 * Idempotent: safe to re-run.
 */
import { PrismaClient } from '@prisma/client'

const db = new PrismaClient()

// Real principals (founder-confirmed). Fixed ids — never recreate.
const PRINCIPALS = [
  {
    id: 'cmwicuxgy0000smf997595q6l',
    name: 'Ibrahem Darmosh',
    email: 'ibrahem@nexora.sa',
    title: 'Managing Partner',
  },
  {
    id: 'cmwicuxh00001smf9elrgbblr',
    name: 'Basem Sufan',
    email: 'basem@nexora.sa',
    title: 'Founder & Technology',
  },
]

async function main() {
  for (const p of PRINCIPALS) {
    const existing = await db.user.findUnique({ where: { id: p.id } })
    if (!existing) {
      console.error(`[update-principals] user with id ${p.id} not found — nothing changed for this id`)
      continue
    }
    // Email uniqueness guard: if another row already holds the target email,
    // leave the row untouched rather than corrupting data.
    const emailOwner = await db.user.findUnique({ where: { email: p.email } })
    if (emailOwner && emailOwner.id !== p.id) {
      console.error(
        `[update-principals] target email ${p.email} already belongs to user ${emailOwner.id} — skipped for ${p.id}`
      )
      continue
    }
    await db.user.update({
      where: { id: p.id },
      data: { name: p.name, email: p.email, title: p.title },
    })
    console.log(`[update-principals] id ${p.id} -> ${p.name} <${p.email}> (${p.title})`)
  }
}

main()
  .then(() => db.$disconnect())
  .catch((e) => {
    console.error(e)
    return db.$disconnect().then(() => process.exit(1))
  })
