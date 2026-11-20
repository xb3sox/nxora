/**
 * One-time timeline cutover (D25): legacy free-text seed spellings →
 * canonical keys (IMMEDIATE, ROLLING, Q1_2027, H1_2027, FY_2027).
 *
 * Idempotent — only rows holding an exact legacy value are touched; run
 * `bun prisma/normalize-timeline.ts` after deploying the canonical seed.
 * Persisted Match params keep their old spellings until the next engine
 * recompute (opportunity POST/PATCH); the render layer maps the legacy
 * spellings through TIMELINE_ALIASES in the meantime.
 */
import { PrismaClient } from "@prisma/client";

const db = new PrismaClient();

const LEGACY_TO_CANONICAL: Record<string, string> = {
  Immediate: "IMMEDIATE",
  Rolling: "ROLLING",
  "Q1 2027": "Q1_2027",
  "H1 2027": "H1_2027",
  "2027": "FY_2027",
  "الربع الأول 2027": "Q1_2027",
};

async function main() {
  let touched = 0;
  for (const [from, to] of Object.entries(LEGACY_TO_CANONICAL)) {
    const r = await db.opportunity.updateMany({ where: { timeline: from }, data: { timeline: to } });
    if (r.count) console.log(`timeline "${from}" -> "${to}": ${r.count} row(s)`);
    touched += r.count;
  }
  console.log(touched ? `done — ${touched} row(s) normalized` : "nothing to do — already canonical");
}

main()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(() => db.$disconnect());
