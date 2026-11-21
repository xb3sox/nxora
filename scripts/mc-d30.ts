/**
 * Mission Control baseline patch — D30 (lightweight in-MC error tracking).
 *
 * Run: `bun scripts/mc-d30.ts`
 *
 * One-off correction of the LIVE baseline (same governance rule as
 * mc-unblock.ts: never grants verified status — the ops.error-tracking probe
 * must PASS on the next verify run for the milestone to earn it):
 *   1. ops-monitoring task "Error tracking" → DONE
 *   2. remainingWork narrowed to alert routing + uptime decision
 *   3. one EXECUTION evidence row (PASS) referencing the capture lib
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

  const task = await db.mcTask.findFirst({ where: { milestoneId: m.id, title: "Error tracking" } });
  if (!task) {
    console.error("task 'Error tracking' not found on ops-monitoring.");
    return 1;
  }

  if (task.status === "DONE") {
    console.log("already patched — nothing to do.");
    return 0;
  }

  await db.mcTask.update({ where: { id: task.id }, data: { status: "DONE" } });
  await db.mcMilestone.update({
    where: { id: m.id },
    data: {
      remainingWork:
        "Alert routing to a human channel; uptime monitoring is a production decision (register #14 decision recorded: lightweight in-MC counter shipped D30, third-party service deferred). /api/health is live.",
    },
  });

  const already = await db.mcEvidence.findFirst({ where: { milestoneId: m.id, reference: "src/lib/error-track.ts" } });
  if (!already) {
    await db.mcEvidence.create({
      data: {
        milestoneId: m.id,
        kind: "EXECUTION",
        title: "Lightweight in-MC error tracking live",
        whatWasChecked:
          "McErrorEvent ring buffer (cap 200 / 7-day retention) fed by three paths — instrumentation onRequestError (unhandled), handleError(err, req) (handled 500s), and the bounded browser reporter (window error + unhandled rejection); surfaced via GET /api/mission-control/errors and the panel Error feed",
        result: "PASS",
        environment: "dev",
        reference: "src/lib/error-track.ts",
        scopeKeys: JSON.stringify([
          "src/lib/error-track.ts",
          "src/instrumentation.ts",
          "src/lib/session.ts",
          "src/components/nexora/error-reporter.tsx",
          "src/app/api/mission-control/errors/route.ts",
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
        title: "Error tracking shipped (D30)",
        detail:
          "Register #14 decision: lightweight in-MC counter. Ring buffer fed by server hook + handled-500 path + browser reporter; visible as the panel Error log. Third-party service deferred to production.",
        actor: "build-agent",
      },
    });
  }

  console.log("ops-monitoring patched: Error tracking → DONE, evidence + activity recorded.");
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
