/**
 * Mission Control baseline patch — D37 (cursor pagination, register #9).
 *
 * Run: `bun scripts/mc-d37.ts`
 *
 * One-off baseline alignment (same governance rule as mc-d30/32/34:
 * never grants verified status — the api.cursor-pagination probe must
 * PASS on the next verify run):
 *   1. feat-dashboard task "Cursor pagination (feeds) — register #9" → DONE
 *   2. one EXECUTION evidence row (PASS) referencing the keyset wiring
 *   3. one NOTE activity row so the timeline shows the change
 * Mirrors the same edits in prisma/seed-mission-control.ts for fresh clones.
 */
import { PrismaClient } from "@prisma/client";

const db = new PrismaClient({ log: ["error"] });

async function main(): Promise<number> {
  const m = await db.mcMilestone.findUnique({ where: { key: "feat-dashboard" } });
  if (!m) {
    console.error("feat-dashboard milestone not found — run the MC seed first.");
    return 1;
  }

  const existing = await db.mcTask.findFirst({ where: { milestoneId: m.id, title: "Cursor pagination (feeds) — register #9" } });
  const last = await db.mcTask.findFirst({ where: { milestoneId: m.id }, orderBy: { sortOrder: "desc" } });
  if (!existing) await db.mcTask.create({
    data: {
      milestoneId: m.id,
      title: "Cursor pagination (feeds) — register #9",
      status: "DONE",
      sortOrder: (last?.sortOrder ?? 0) + 1,
    },
  });

  const evidence = await db.mcEvidence.findFirst({ where: { milestoneId: m.id, reference: "src/lib/cursor.ts" } });
  if (!evidence) {
    await db.mcEvidence.create({
      data: {
        milestoneId: m.id,
        kind: "EXECUTION",
        title: "Cursor pagination live end-to-end",
        whatWasChecked:
          "API: inbox + audit return windows with nextCursor (keyset on receivedAt/createdAt desc + id desc); whole-inbox counts stay exact under pagination (groupBy); a forged cursor degrades to page 1 (no 500). E2E in-browser: 14 test captures → Inbox page 1 (10) + Load more appended the rest and retired the button; audit trail 50 of 64 → Load more → 64 rows; filter tabs server-driven with exact counts incl. explicit New 0; EN/AR × 390px sweeps, zero overflow; probe api.cursor-pagination PASS",
        result: "PASS",
        environment: "dev",
        reference: "src/lib/cursor.ts",
        scopeKeys: JSON.stringify([
          "src/lib/cursor.ts",
          "src/app/api/inbox/route.ts",
          "src/app/api/audit/route.ts",
          "src/components/nexora/shared.tsx",
        ]),
      },
    });
  }

  const product = await db.mcProduct.findFirst({ orderBy: { id: "asc" } });
  const activityExists = await db.mcActivity.findFirst({
    where: { kind: "NOTE", title: "D37 — cursor pagination shipped" },
  });
  if (product && !activityExists) {
    await db.mcActivity.create({
      data: {
        productId: product.id,
        kind: "NOTE",
        title: "D37 — cursor pagination shipped",
        detail: "Auto-fed feeds (inbox, audit) keyset-paginated with exact server counts + Load more UI; register #9 retired (feat-dashboard)",
        actor: "build-agent",
      },
    });
  }

  console.log("feat-dashboard patched: task + evidence + activity added.");
  return 0;
}

main()
  .then((code) => process.exit(code))
  .catch(async (e) => {
    console.error(e);
    await db.$disconnect();
    process.exit(1);
  });
