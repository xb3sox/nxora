/**
 * Mission Control baseline patch — D39 (origin-check CSRF hardening).
 *
 * Run: `bun scripts/mc-d39.ts`
 *
 * One-off correction of the LIVE baseline (same governance rule as
 * mc-d32.ts / mc-d30.ts: never grants verified status — evidence rows
 * are EXECUTION/PASS and the milestone stays IN_PROGRESS while
 * security headers remain open):
 *   1. sec-hardening task "Rate limiting" → DONE (shipped D20,
 *      E2E-verified: 429 + Retry-After at exactly 10 and 300 budgets)
 *   2. new task "Origin-check CSRF guard" → DONE (D39: assertSameOrigin
 *      in requireUser + sign-in POST; Sec-Fetch-Site attestation or
 *      Origin/Referer-vs-Host match; NEXORA_ALLOWED_ORIGINS pin)
 *   3. "Security headers" stays NOT_STARTED (CSP/HSTS genuinely open —
 *      transport terminates at the gateway)
 *   4. milestone NOT_STARTED → IN_PROGRESS with honest remainingWork
 *   5. two EXECUTION evidence rows + one NOTE activity row
 * Mirrors the same edits in prisma/seed-mission-control.ts for fresh clones.
 */
import { PrismaClient } from "@prisma/client";

const db = new PrismaClient({ log: ["error"] });

async function main(): Promise<number> {
  const m = await db.mcMilestone.findUnique({ where: { key: "sec-hardening" } });
  if (!m) {
    console.error("sec-hardening milestone not found — run the MC seed first.");
    return 1;
  }

  const rateTask = await db.mcTask.findFirst({ where: { milestoneId: m.id, title: "Rate limiting" } });
  if (!rateTask) {
    console.error("task 'Rate limiting' not found on sec-hardening.");
    return 1;
  }

  if (rateTask.status === "DONE") {
    console.log("already patched — nothing to do.");
    return 0;
  }

  await db.mcTask.update({ where: { id: rateTask.id }, data: { status: "DONE" } });

  const maxOrder = await db.mcTask.aggregate({
    where: { milestoneId: m.id },
    _max: { sortOrder: true },
  });
  await db.mcTask.create({
    data: {
      milestoneId: m.id,
      title: "Origin-check CSRF guard",
      status: "DONE",
      sortOrder: (maxOrder._max.sortOrder ?? 0) + 1,
    },
  });

  await db.mcMilestone.update({
    where: { id: m.id },
    data: {
      status: "IN_PROGRESS",
      remainingWork:
        "Security headers (CSP/HSTS) remain open — transport terminates at the sandbox gateway; configure there before hosted exposure.",
    },
  });

  const alreadyRate = await db.mcEvidence.findFirst({
    where: { milestoneId: m.id, reference: "src/lib/rate-limit.ts" },
  });
  if (!alreadyRate) {
    await db.mcEvidence.create({
      data: {
        milestoneId: m.id,
        kind: "EXECUTION",
        title: "Endpoint-wide rate limiting (D20)",
        whatWasChecked:
          "Sign-in 10/5 min/IP with internal-token exemption, 300/60 s/user via requireUser, 120/min/IP anonymous, 600/min/IP webhook/service — 429 + Retry-After burst-verified at exactly 10 and 300; persistent SQLite fixed-window survives dev-server restart",
        result: "PASS",
        environment: "dev",
        reference: "src/lib/rate-limit.ts",
        scopeKeys: JSON.stringify(["src/lib/rate-limit.ts", "src/lib/session.ts"]),
      },
    });
  }

  const alreadyOrigin = await db.mcEvidence.findFirst({
    where: { milestoneId: m.id, reference: "src/lib/session.ts" },
  });
  if (!alreadyOrigin) {
    await db.mcEvidence.create({
      data: {
        milestoneId: m.id,
        kind: "EXECUTION",
        title: "Same-origin guard on state-changing requests (D39)",
        whatWasChecked:
          "assertSameOrigin at the top of requireUser (all 39 mutation routes) + POST /api/session: Sec-Fetch-Site same-origin attestation or Origin/Referer-vs-Host hostname match; NEXORA_ALLOWED_ORIGINS pin; non-browser callers (connector, webhooks, curl) pass by header absence — curl-verified 12 cases (evil Origin/Referer/Sec-Fetch-Site combos 403; same-host + no-header 200; SSE stream live-recovered)",
        result: "PASS",
        environment: "dev",
        reference: "src/lib/session.ts",
        scopeKeys: JSON.stringify(["src/lib/session.ts", "src/app/api/session/route.ts", "src/lib/i18n.ts"]),
      },
    });
  }

  const product = await db.mcProduct.findUnique({ where: { key: "nexora" } });
  if (product) {
    await db.mcActivity.create({
      data: {
        productId: product.id,
        kind: "NOTE",
        title: "Origin-check CSRF guard shipped (D39)",
        detail:
          "All state-changing API routes now reject cross-origin browser requests (Sec-Fetch-Site attestation or Origin/Referer-vs-Host match; optional NEXORA_ALLOWED_ORIGINS pin). Rate-limiting task aligned to DONE (shipped in D20). sec-hardening is IN_PROGRESS — security headers remain.",
        actor: "build-agent",
      },
    });
  }

  console.log("sec-hardening patched: Rate limiting → DONE, Origin-check CSRF guard → DONE, milestone IN_PROGRESS, evidence + activity recorded.");
  return 0;
}

main()
  .catch((e) => {
    console.error(e);
    return 1;
  })
  .then((code) => {
    void db.$disconnect();
    process.exit(code);
  });
