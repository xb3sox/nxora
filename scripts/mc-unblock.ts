/**
 * Mission Control maintenance — un-block milestones whose blockers are closed.
 *
 * Run: `bun scripts/mc-unblock.ts <milestoneKey...> --reason "why"`
 *
 * Governance rule honored: this script NEVER grants verified status. It only
 * moves BLOCKED / NOT_STARTED milestones that have zero OPEN blockers to
 * IMPLEMENTED_UNVERIFIED, with a recorded status change. Promotion to
 * COMPLETE_VERIFIED still requires a passing independent probe
 * (POST /api/mission-control/verify).
 */
import { PrismaClient } from "@prisma/client";

const db = new PrismaClient({ log: ["error"] });

function parseArgs(argv: string[]) {
  const keys: string[] = [];
  let reason = "";
  for (let i = 0; i < argv.length; i++) {
    if (argv[i] === "--reason") reason = argv[++i] ?? "";
    else keys.push(argv[i]);
  }
  return { keys, reason };
}

async function main(): Promise<number> {
  const { keys, reason } = parseArgs(process.argv.slice(2));
  if (keys.length === 0 || !reason.trim()) {
    console.error("Usage: bun scripts/mc-unblock.ts <milestoneKey...> --reason \"why\"");
    return 1;
  }
  const product = await db.mcProduct.findUnique({ where: { key: "nexora" } });
  if (!product) {
    console.error("Mission Control product state not seeded");
    return 1;
  }

  let changed = 0;
  for (const key of keys) {
    const milestone = await db.mcMilestone.findUnique({ where: { key } });
    if (!milestone) {
      console.error(`[unblock] unknown milestone key: ${key}`);
      continue;
    }
    if (!["BLOCKED", "NOT_STARTED"].includes(milestone.status)) {
      console.log(`[unblock] ${key}: status is ${milestone.status} — no change`);
      continue;
    }
    const stillOpen = await db.mcBlocker.count({
      where: { milestoneId: milestone.id, status: "OPEN" },
    });
    if (stillOpen > 0) {
      console.log(`[unblock] ${key}: ${stillOpen} OPEN blocker(s) remain — no change`);
      continue;
    }
    await db.mcMilestone.update({
      where: { id: milestone.id },
      data: { status: "IMPLEMENTED_UNVERIFIED" },
    });
    await db.mcStatusChange.create({
      data: {
        productId: product.id,
        milestoneId: milestone.id,
        subject: milestone.name,
        fromStatus: milestone.status,
        toStatus: "IMPLEMENTED_UNVERIFIED",
        reason: reason.trim(),
        actor: "build-agent",
      },
    });
    await db.mcActivity.create({
      data: {
        productId: product.id,
        kind: "STATUS_CHANGE",
        title: `Un-blocked — awaiting verification: ${milestone.name}`,
        detail: reason.trim(),
        actor: "build-agent",
      },
    });
    changed++;
    console.log(`[unblock] ${key}: ${milestone.status} -> IMPLEMENTED_UNVERIFIED`);
  }

  console.log(`[unblock] done — ${changed} milestone(s) updated`);
  return 0;
}

process.exit(await main());
