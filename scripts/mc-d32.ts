/**
 * Mission Control baseline patch — D32 (alert routing).
 *
 * Run: `bun scripts/mc-d32.ts`
 *
 * One-off correction of the LIVE baseline (same governance rule as
 * mc-unblock.ts / mc-d30.ts: never grants verified status — the extended
 * ops.error-tracking probe must PASS on the next verify run):
 *   1. ops-monitoring task "Alert routing" → DONE
 *   2. remainingWork cleared (all three tasks done)
 *   3. one EXECUTION evidence row (PASS) referencing the bell wiring
 *   4. one NOTE activity row so the timeline shows the change
 * Mirrors the same edits in prisma/seed-mission-control.ts for fresh clones.
 */
import { PrismaClient } from "@prisma/client";

const db = new PrismaClient({ log: ["error"] });

async function main(): Promise<number> {
  const m = await db.mcMilestone.findUnique({ where: { key: "ops-monitoring" } });
  if (!m) {
    console.error("ops-monitoring milestone not found — run the MC seed first.");
    return 1;
  }

  const task = await db.mcTask.findFirst({ where: { milestoneId: m.id, title: "Alert routing" } });
  if (!task) {
    console.error("task 'Alert routing' not found on ops-monitoring.");
    return 1;
  }

  if (task.status === "DONE") {
    console.log("already patched — nothing to do.");
    return 0;
  }

  await db.mcTask.update({ where: { id: task.id }, data: { status: "DONE" } });
  await db.mcMilestone.update({
    where: { id: m.id },
    data: { remainingWork: null },
  });

  const already = await db.mcEvidence.findFirst({ where: { milestoneId: m.id, reference: "src/components/nexora/app-shell.tsx" } });
  if (!already) {
    await db.mcEvidence.create({
      data: {
        milestoneId: m.id,
        kind: "EXECUTION",
        title: "Alert routing reaches the human",
        whatWasChecked:
          "The notification bell polls the error ring buffer (30s, MC env-gated, best-effort) and surfaces a single bilingual ops alert when server errors exist in the last 24h; clicking it deep-links to the MC panel Error log via the mission-control:open event — browser-verified EN",
        result: "PASS",
        environment: "dev",
        reference: "src/components/nexora/app-shell.tsx",
        scopeKeys: JSON.stringify([
          "src/components/nexora/app-shell.tsx",
          "src/components/mission-control/index.tsx",
          "src/lib/i18n.ts",
        ]),
      },
    });
  }

  const product = await db.mcProduct.findUnique({ where: { key: "nexora" } });
  if (product) {
    await db.mcActivity.create({
      data: {
        productId: product.id,
        kind: "NOTE",
        title: "Alert routing shipped (D32)",
        detail:
          "Ops alerts ride the notification bell: one bilingual item when server errors exist in the last 24h, deep-linking to the MC Error log. ops-monitoring tasks are now all DONE.",
        actor: "build-agent",
      },
    });
  }

  console.log("ops-monitoring patched: Alert routing → DONE, evidence + activity recorded.");
  return 0;
}

main()
  .then((code) => process.exit(code))
  .catch(async (e) => {
    console.error(e);
    await db.$disconnect();
    process.exit(1);
  })
  .finally(() => {
    void db.$disconnect();
  });
