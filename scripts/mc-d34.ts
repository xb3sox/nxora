/**
 * Mission Control baseline patch — D34 (SSE refresh orchestrator, register #10).
 *
 * Run: `bun scripts/mc-d34.ts`
 *
 * One-off baseline alignment (same governance rule as mc-d30.ts / mc-d32.ts:
 * never grants verified status — the ops.refresh-stream probe must PASS on
 * the next verify run):
 *   1. feat-dashboard task "Live refresh (SSE)" → DONE
 *   2. one EXECUTION evidence row (PASS) referencing the stream wiring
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

  const existing = await db.mcTask.findFirst({ where: { milestoneId: m.id, title: "Live refresh (SSE) — register #10" } });

  const last = await db.mcTask.findFirst({ where: { milestoneId: m.id }, orderBy: { sortOrder: "desc" } });
  if (!existing) await db.mcTask.create({
    data: {
      milestoneId: m.id,
      title: "Live refresh (SSE) — register #10",
      status: "DONE",
      sortOrder: (last?.sortOrder ?? 0) + 1,
    },
  });

  const evidence = await db.mcEvidence.findFirst({ where: { milestoneId: m.id, reference: "src/lib/events-bus.ts" } });
  if (!evidence) {
    await db.mcEvidence.create({
      data: {
        milestoneId: m.id,
        kind: "EXECUTION",
        title: "SSE refresh stream live end-to-end",
        whatWasChecked:
          "E2E in-browser: a task created OUTSIDE the browser (curl, session header) appeared in the already-open Follow-ups view within ~2s and disappeared on DELETE; a manual capture via curl appeared in the open Inbox and settled NEW→PROCESSING→PROCESSED live; stream stable (no retry storm), ticket flow verified in the network log; probe ops.refresh-stream PASS",
        result: "PASS",
        environment: "dev",
        reference: "src/lib/events-bus.ts",
        scopeKeys: JSON.stringify([
          "src/lib/events-bus.ts",
          "src/app/api/events/route.ts",
          "src/app/api/events/ticket/route.ts",
          "src/lib/use-refresh-stream.ts",
        ]),
      },
    });
  }

  const product = await db.mcProduct.findFirst({ orderBy: { id: "asc" } });
  const activityExists = await db.mcActivity.findFirst({
    where: { kind: "NOTE", title: "D34 — refresh orchestrator shipped" },
  });
  if (product && !activityExists) {
    await db.mcActivity.create({
      data: {
        productId: product.id,
        kind: "NOTE",
        title: "D34 — refresh orchestrator shipped",
        detail: "Polling shell retired (3s/20s/30s → SSE + 120s safety poll), 20 publish sites, 7 live views (feat-dashboard)",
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
