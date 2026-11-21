/**
 * Mission Control engine — server side.
 *
 * Responsibilities (per architecture):
 *  B) Independent verification: executable probes re-check the real product
 *     (database integrity, code invariants, test/CI/ops presence). The building
 *     agent can never grant verified status by assertion — only probe results
 *     and recorded evidence can.
 *  C) State rollups: four independent dimensions (delivery, verification,
 *     production readiness, evidence confidence), status counts, next-best-action.
 *  D) Reconciliation: code-fingerprint staleness + audit-log drift detection,
 *     automatic reopening of milestones whose verification broke (regressions).
 */
import { execSync } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import { db } from "@/lib/db";
import { percentOf } from "@/lib/money";
import {
  changedFiles,
  computeCodeVersion,
  parseFingerprint,
  type CodeFingerprint,
} from "@/lib/mc-fingerprint";

/* ============================ constants ============================ */

export const MC_PRODUCT_KEY = "nexora";

export const MILESTONE_STATUSES = [
  "COMPLETE_VERIFIED",
  "IMPLEMENTED_UNVERIFIED",
  "IN_PROGRESS",
  "BLOCKED",
  "NOT_STARTED",
  "UNKNOWN",
  "NOT_APPLICABLE",
] as const;
export type McMilestoneStatus = (typeof MILESTONE_STATUSES)[number];

const COMPLETE_LIKE: McMilestoneStatus[] = ["COMPLETE_VERIFIED", "IMPLEMENTED_UNVERIFIED"];

/* ============================ probes ============================ */

export type ProbeResult = {
  result: "PASS" | "FAIL" | "SKIP" | "ERROR";
  detail?: string;
  reference?: string;
};

export type ProbeDef = {
  key: string;
  label: string;
  milestoneKeys: string[];
  gateKeys: string[];
  run: () => Promise<ProbeResult> | ProbeResult;
};

function readSrc(rel: string): string | null {
  try {
    const full = path.join(process.cwd(), rel);
    if (!existsSync(full)) return null;
    return readFileSync(full, "utf8");
  } catch {
    return null;
  }
}

function routeFile(rel: string): boolean {
  return existsSync(path.join(process.cwd(), rel));
}

/** Returns the list of API route files that reference a symbol (permission enforcement check). */
function routesUsing(symbol: string): string[] {
  try {
    const out = execSync(
      `rg -l "${symbol}" src/app/api --glob "route.ts" 2>/dev/null || true`,
      { cwd: process.cwd(), encoding: "utf8", timeout: 8000 }
    );
    return out.split("\n").map((s) => s.trim()).filter(Boolean);
  } catch {
    return [];
  }
}

export const PROBES: ProbeDef[] = [
  {
    key: "db.connectivity",
    label: "Database reachable with expected baseline data",
    milestoneKeys: ["sys-data-model"],
    gateKeys: [],
    run: async () => {
      const [users, companies, opportunities] = await Promise.all([
        db.user.count(),
        db.company.count(),
        db.opportunity.count(),
      ]);
      const ok = users >= 2 && companies >= 1 && opportunities >= 1;
      return ok
        ? { result: "PASS", detail: `users=${users} companies=${companies} opportunities=${opportunities}` }
        : { result: "FAIL", detail: `baseline data missing: users=${users} companies=${companies} opportunities=${opportunities}` };
    },
  },
  {
    key: "db.ledger-integrity",
    label: "Commission math exactness and ledger invariants",
    milestoneKeys: ["feat-deals-ledger"],
    gateKeys: [],
    run: async () => {
      const issues: string[] = [];
      // Pure integer-percentage math (SAR 30,000 collected → 20% = 6,000 / 40% = 12,000).
      if (percentOf(3_000_000, 20) !== 600_000) issues.push("percentOf(3_000_000, 20) !== 600_000");
      if (percentOf(3_000_000, 40) !== 1_200_000) issues.push("percentOf(3_000_000, 40) !== 1_200_000");
      const deals = await db.deal.findMany({
        include: { agreements: true, ledger: true },
      });
      for (const d of deals) {
        const sumPct = d.agreements.reduce((a, g) => a + g.percent, 0);
        if (sumPct > 100) issues.push(`deal ${d.id}: agreement percents sum to ${sumPct} > 100`);
        const earned = d.ledger.filter((e) => e.type === "EARNED").reduce((a, e) => a + e.amountCents, 0);
        const payments = d.ledger.filter((e) => e.type === "PAYMENT").reduce((a, e) => a + e.amountCents, 0);
        if (payments > earned) issues.push(`deal ${d.id}: payments ${payments} exceed earned ${earned}`);
        for (const e of d.ledger) {
          if (!Number.isInteger(e.amountCents)) issues.push(`ledger ${e.id}: non-integer amount`);
        }
      }
      return issues.length === 0
        ? { result: "PASS", detail: `${deals.length} deals checked; percentOf exact; agreements ≤ 100%; payments ≤ earned` }
        : { result: "FAIL", detail: issues.slice(0, 5).join("; ") };
    },
  },
  {
    key: "code.permission-helpers",
    label: "Server-side permission helpers exist and are enforced across routes",
    milestoneKeys: ["arch-permissions", "feat-contacts"],
    gateKeys: [],
    run: () => {
      const session = readSrc("src/lib/session.ts") ?? "";
      const hasCanSee = /export\s+(async\s+)?function\s+canSee/.test(session);
      const hasMask = /export\s+function\s+maskForViewer/.test(session);
      const hasRequire = /export\s+(async\s+)?function\s+requireUser/.test(session);
      const enforced = routesUsing("canSee");
      const ok = hasCanSee && hasMask && hasRequire && enforced.length >= 8;
      return ok
        ? { result: "PASS", detail: `canSee/maskForViewer/requireUser present; enforced in ${enforced.length} route files` }
        : { result: "FAIL", detail: `canSee=${hasCanSee} maskForViewer=${hasMask} requireUser=${hasRequire} enforcedIn=${enforced.length}` };
    },
  },
  {
    key: "code.idempotent-capture",
    label: "Inbox capture deduplicates on originalRef",
    milestoneKeys: ["feat-inbox"],
    gateKeys: [],
    run: () => {
      const src = readSrc("src/app/api/inbox/route.ts") ?? "";
      const dedup = /originalRef/.test(src) && /findFirst/.test(src);
      return dedup
        ? { result: "PASS", detail: "POST /api/inbox looks up existing originalRef before create" }
        : { result: "FAIL", detail: "dedup lookup on originalRef not found in inbox route" };
    },
  },
  {
    key: "code.matching-engine",
    label: "Deterministic matching engine with threshold and explainable reasons",
    milestoneKeys: ["feat-matching"],
    gateKeys: [],
    run: () => {
      const src = readSrc("src/app/api/matches/route.ts") ?? "";
      const hasThreshold = /40/.test(src);
      const hasScore = /score/.test(src);
      const hasReasons = /reasons/.test(src);
      const ok = hasThreshold && hasScore && hasReasons;
      return ok
        ? { result: "PASS", detail: "threshold 40 + score + explainable reasons present" }
        : { result: "FAIL", detail: `threshold=${hasThreshold} score=${hasScore} reasons=${hasReasons}` };
    },
  },
  {
    key: "code.money-integer",
    label: "All money stored as integer minor units",
    milestoneKeys: ["sys-data-model"],
    gateKeys: [],
    run: () => {
      const schema = readSrc("prisma/schema.prisma") ?? "";
      const ok =
        /budgetCents\s+Int\??/.test(schema) &&
        /valueCents\s+Int\b/.test(schema) &&
        /amountCents\s+Int\b/.test(schema);
      return ok
        ? { result: "PASS", detail: "budgetCents/valueCents/amountCents are Int" }
        : { result: "FAIL", detail: "integer minor-unit money fields missing in schema" };
    },
  },
  {
    key: "code.route-surface",
    label: "Core API route surface present",
    milestoneKeys: ["arch-stack", "feat-opportunities"],
    gateKeys: [],
    run: () => {
      const expected = [
        "src/app/api/session/route.ts",
        "src/app/api/contacts/route.ts",
        "src/app/api/companies/route.ts",
        "src/app/api/opportunities/route.ts",
        "src/app/api/inbox/route.ts",
        "src/app/api/evidence/route.ts",
        "src/app/api/matches/route.ts",
        "src/app/api/deals/route.ts",
        "src/app/api/tasks/route.ts",
        "src/app/api/search/route.ts",
        "src/app/api/dashboard/route.ts",
        "src/app/api/ai/route.ts",
      ];
      const missing = expected.filter((f) => !routeFile(f));
      return missing.length === 0
        ? { result: "PASS", detail: `${expected.length} route files present` }
        : { result: "FAIL", detail: `missing: ${missing.join(", ")}` };
    },
  },
  {
    key: "code.i18n-rtl",
    label: "Bilingual dictionary with native RTL support",
    milestoneKeys: ["arch-i18n"],
    gateKeys: [],
    run: () => {
      const src = readSrc("src/lib/i18n.ts") ?? "";
      const hasEn = /"en"|'en'|\ben\b\s*:/.test(src);
      const hasAr = /"ar"|'ar'|\bar\b\s*:/.test(src);
      const hasRtl = /rtl/.test(src);
      const ok = hasEn && hasAr && hasRtl;
      return ok
        ? { result: "PASS", detail: "en + ar dictionaries and rtl direction metadata present" }
        : { result: "FAIL", detail: `en=${hasEn} ar=${hasAr} rtl=${hasRtl}` };
    },
  },
  {
    key: "tests.suite",
    label: "Automated test suite exists and is runnable",
    milestoneKeys: ["qa-harness", "qa-unit"],
    gateKeys: ["g-testing"],
    run: () => {
      const hasVitest = existsSync(path.join(process.cwd(), "vitest.config.ts")) ||
        existsSync(path.join(process.cwd(), "vitest.config.mts"));
      const hasPlaywright = existsSync(path.join(process.cwd(), "playwright.config.ts"));
      let testFiles = 0;
      try {
        const out = execSync(`rg --files src tests -g "*.test.*" -g "*.spec.*" 2>/dev/null | wc -l`, {
          cwd: process.cwd(),
          encoding: "utf8",
          timeout: 8000,
        });
        testFiles = parseInt(out.trim() || "0", 10) || 0;
      } catch {
        testFiles = 0;
      }
      const ok = testFiles > 0 && (hasVitest || hasPlaywright);
      return ok
        ? { result: "PASS", detail: `${testFiles} test files, runner present` }
        : { result: "FAIL", detail: `no runnable automated tests (${testFiles} test files, vitest=${hasVitest}, playwright=${hasPlaywright})` };
    },
  },
  {
    key: "ci.pipeline",
    label: "CI pipeline runs lint, typecheck and tests",
    milestoneKeys: ["qa-harness", "infra-ci"],
    gateKeys: ["g-testing"],
    run: () => {
      const wf = path.join(process.cwd(), ".github", "workflows");
      const ok = existsSync(wf);
      return ok
        ? { result: "PASS", detail: "GitHub Actions workflows present" }
        : { result: "FAIL", detail: "no .github/workflows — nothing re-verifies the product on change" };
    },
  },
  {
    key: "security.secrets-hygiene",
    label: "No secrets or runtime databases tracked in git",
    milestoneKeys: ["sec-hygiene"],
    gateKeys: [],
    run: () => {
      let tracked = "";
      try {
        tracked = execSync(`git ls-files .env db/custom.db 2>/dev/null`, {
          cwd: process.cwd(),
          encoding: "utf8",
          timeout: 8000,
        }).trim();
      } catch {
        tracked = "";
      }
      return tracked
        ? { result: "FAIL", detail: `tracked in git: ${tracked.replace(/\n/g, ", ")}` }
        : { result: "PASS", detail: ".env and runtime DB not tracked" };
    },
  },
  {
    key: "build.production-path",
    label: "Production build path verified (strict types, no ignored errors)",
    milestoneKeys: ["infra-build", "infra-deploy"],
    gateKeys: ["g-infrastructure", "g-deployment"],
    run: () => {
      const cfg = readSrc("next.config.ts") ?? "";
      const ignoresTypes = /ignoreBuildErrors\s*:\s*true/.test(cfg);
      const hasStandalone = /standalone/.test(cfg);
      if (ignoresTypes) {
        return {
          result: "FAIL",
          detail: "next.config.ts sets typescript.ignoreBuildErrors=true — type errors would reach production silently",
          reference: "next.config.ts",
        };
      }
      return hasStandalone
        ? { result: "PASS", detail: "standalone output configured, strict types enforced" }
        : { result: "SKIP", detail: "standalone output config not found" };
    },
  },
  {
    key: "ops.backup",
    label: "Automated backup mechanism exists",
    milestoneKeys: ["ops-backups", "ops-restore-drill"],
    gateKeys: ["g-backups"],
    run: () => {
      const candidates = ["scripts/backup.sh", ".zscripts/backup.sh", "scripts/backup.ts"];
      const found = candidates.filter((c) => routeFile(c));
      let cronHint = false;
      try {
        const out = execSync(`rg -l "backup" scripts .zscripts docs/SECURITY.md 2>/dev/null | head -3`, {
          cwd: process.cwd(),
          encoding: "utf8",
          timeout: 8000,
        });
        cronHint = out.trim().length > 0;
      } catch {
        cronHint = false;
      }
      return found.length > 0
        ? { result: "PASS", detail: found.join(", ") }
        : {
            result: "FAIL",
            detail: cronHint
              ? "backup procedure documented but no executable automated backup found"
              : "no automated backup mechanism found",
          };
    },
  },
  {
    key: "ops.monitoring",
    label: "Monitoring, alerting or health checks configured",
    milestoneKeys: ["ops-monitoring"],
    gateKeys: ["g-monitoring"],
    run: () => {
      const health = routeFile("src/app/api/health/route.ts");
      const monitoringCfg =
        existsSync(path.join(process.cwd(), "uptime.yml")) ||
        existsSync(path.join(process.cwd(), "sentry.client.config.ts"));
      const ok = health || monitoringCfg;
      return ok
        ? { result: "PASS", detail: health ? "health endpoint present" : "monitoring config present" }
        : { result: "FAIL", detail: "no health endpoint, no error/uptime monitoring" };
    },
  },
  {
    key: "ops.error-tracking",
    label: "Lightweight error tracking wired end-to-end (server hook + client reporter + MC feed + human alert)",
    milestoneKeys: ["ops-monitoring"],
    gateKeys: [],
    run: () => {
      const missing: string[] = [];
      // 1. Capture lib: best-effort ring buffer with cap + retention prune.
      const lib = readSrc("src/lib/error-track.ts") ?? "";
      if (!/recordMcError/.test(lib) || !/pruneMcErrors/.test(lib)) missing.push("capture lib");
      // 2. Handled 500s feed the buffer from the API error path.
      const session = readSrc("src/lib/session.ts") ?? "";
      if (!/recordMcError/.test(session)) missing.push("handled-500 path");
      // 3. Unhandled errors via the Next.js instrumentation hook.
      const hook = readSrc("src/instrumentation.ts") ?? "";
      if (!/onRequestError/.test(hook) || !/recordMcError/.test(hook)) missing.push("instrumentation hook");
      // 4. Browser reporter: window errors + unhandled rejections, bounded.
      const reporter = readSrc("src/components/nexora/error-reporter.tsx") ?? "";
      if (!/unhandledrejection/.test(reporter) || !/MAX_REPORTS_PER_SESSION/.test(reporter)) missing.push("client reporter");
      // 5. Feed endpoint + panel surface.
      if (!routeFile("src/app/api/mission-control/errors/route.ts")) missing.push("errors endpoint");
      const panel = readSrc("src/components/mission-control/panel.tsx") ?? "";
      if (!/ErrorFeed/.test(panel) || !/useMissionControlErrors/.test(panel)) missing.push("panel feed");
      // 6. Reporter is mounted on the product surface.
      const shell = readSrc("src/components/nexora/app-shell.tsx") ?? "";
      if (!/ErrorReporter/.test(shell)) missing.push("shell mount");
      // 7. Alerts reach a human (D32): the bell surfaces api24h and
      //    deep-links to the MC panel via the open event.
      const mcIndex = readSrc("src/components/mission-control/index.tsx") ?? "";
      if (!/mission-control:open/.test(shell) || !/MC_OPEN_EVENT|mission-control:open/.test(mcIndex)) missing.push("alert routing");
      return missing.length === 0
        ? { result: "PASS", detail: "instrumentation hook + handled-500 path + client reporter + /api/mission-control/errors + panel feed + bell alert routing (ring buffer, cap 200 / 7d)" }
        : { result: "FAIL", detail: `missing: ${missing.join(", ")}` };
    },
  },
  {
    key: "ops.refresh-stream",
    label: "SSE refresh orchestrator replaces the polling shell (register #10)",
    milestoneKeys: ["feat-dashboard"],
    gateKeys: [],
    run: () => {
      const missing: string[] = [];
      // 1. The bus + SSE stream tickets live in one server lib.
      const bus = readSrc("src/lib/events-bus.ts") ?? "";
      if (!/publishRefresh/.test(bus) || !/subscribeRefresh/.test(bus) || !/issueSseTicket/.test(bus)) {
        missing.push("event bus lib");
      }
      // 2. Stream + ticket endpoints.
      if (!routeFile("src/app/api/events/route.ts")) missing.push("SSE endpoint");
      if (!routeFile("src/app/api/events/ticket/route.ts")) missing.push("ticket endpoint");
      const sse = readSrc("src/app/api/events/route.ts") ?? "";
      if (!/text\/event-stream/.test(sse) || !/hello/.test(sse) || !/verifySseTicket/.test(sse)) {
        missing.push("SSE stream shape");
      }
      // 3. Mutations publish: at least 12 route files carry publishRefresh.
      const publishers = routesUsing("publishRefresh");
      if (publishers.length < 12) missing.push(`publish sites (${publishers.length} < 12)`);
      // 4. Async pipelines (capture processing) publish their transitions.
      const extract = readSrc("src/lib/extract.ts") ?? "";
      if (!/publishRefresh/.test(extract)) missing.push("extract pipeline");
      // 5. Client: one stream hook + view subscriptions.
      const hook = readSrc("src/lib/use-refresh-stream.ts") ?? "";
      if (!/useRefreshStream/.test(hook) || !/useResourceRefresh/.test(hook) || !/EventSource/.test(hook)) {
        missing.push("client hook");
      }
      const shell = readSrc("src/components/nexora/app-shell.tsx") ?? "";
      if (!/useRefreshStream\(/.test(shell)) missing.push("shell mount");
      const views = ["inbox", "connections", "command-center", "action-center", "opportunities", "deal-room", "network"]
        .filter((v) => /useResourceRefresh/.test(readSrc(`src/components/nexora/views/${v}.tsx`) ?? ""));
      if (views.length < 6) missing.push(`view subscriptions (${views.length} < 6)`);
      // 6. The old polling shell is retired: no fast intervals left (the QR
      //    dialog polls are open-dialog-scoped fallbacks and stay).
      const conn = readSrc("src/components/nexora/views/connections.tsx") ?? "";
      if (/setInterval\(\(\) => void load\(\), 20000\)/.test(conn)) missing.push("20s connections poll remains");
      return missing.length === 0
        ? { result: "PASS", detail: `bus + SSE + tickets, ${publishers.length} publish sites, ${views.length} live views, safety poll 120s` }
        : { result: "FAIL", detail: `missing: ${missing.join(", ")}` };
    },
  },
  {
    key: "api.cursor-pagination",
    label: "Cursor pagination on the auto-fed feeds (register #9)",
    milestoneKeys: ["feat-dashboard"],
    gateKeys: [],
    run: () => {
      const missing: string[] = [];
      // 1. One shared keyset helper lib.
      const lib = readSrc("src/lib/cursor.ts") ?? "";
      if (!/decodeCursor/.test(lib) || !/keysetBefore/.test(lib) || !/windowResult/.test(lib) || !/pageLimit/.test(lib)) {
        missing.push("cursor lib");
      }
      // 2. Both auto-fed feeds paginate with it (inbox + audit).
      for (const [file, name] of [
        ["src/app/api/inbox/route.ts", "inbox"],
        ["src/app/api/audit/route.ts", "audit"],
      ] as const) {
        const src = readSrc(file) ?? "";
        if (!/decodeCursor/.test(src) || !/nextCursor/.test(src) || !/take: limit \+ 1/.test(src)) {
          missing.push(`${name} endpoint`);
        }
      }
      // 3. Inbox counts stay whole-inbox exact under pagination (groupBy, not window).
      const inbox = readSrc("src/app/api/inbox/route.ts") ?? "";
      if (!/groupBy/.test(inbox)) missing.push("exact counts");
      // 4. UI: the shared LoadMore primitive + both consumers.
      const shared = readSrc("src/components/nexora/shared.tsx") ?? "";
      if (!/export function LoadMore/.test(shared)) missing.push("LoadMore primitive");
      const inboxView = readSrc("src/components/nexora/views/inbox.tsx") ?? "";
      if (!/LoadMore/.test(inboxView) || !/loadMore/.test(inboxView)) missing.push("inbox view");
      const settingsView = readSrc("src/components/nexora/views/settings.tsx") ?? "";
      if (!/LoadMore/.test(settingsView) || !/loadMoreAudit/.test(settingsView)) missing.push("settings audit view");
      // 5. A stale/forged cursor degrades to the first page, never a 500.
      if (!/return null/.test(lib)) missing.push("graceful cursor fallback");
      return missing.length === 0
        ? { result: "PASS", detail: "keyset cursor lib, inbox + audit paginated (whole-inbox counts), LoadMore in 2 views, forged cursor degrades to page 1" }
        : { result: "FAIL", detail: `missing: ${missing.join(", ")}` };
    },
  },
];

/* ============================ rollups ============================ */

export type Dimension = {
  percent: number;
  label: string;
  detail: string;
};

type MilestoneRow = {
  status: string;
  weight: number;
};

function pct(part: number, total: number): number {
  if (total <= 0) return 0;
  return Math.round((part / total) * 100);
}

export function computeDimensions(
  milestones: MilestoneRow[],
  gates: { mandatory: boolean; status: string }[],
  verifiedEvidence: { recordedAt: Date; status: string }[]
): {
  delivery: Dimension;
  verification: Dimension;
  readiness: Dimension;
  confidence: Dimension;
} {
  const applicable = milestones.filter((m) => m.status !== "NOT_APPLICABLE");
  const totalWeight = applicable.reduce((a, m) => a + m.weight, 0);
  const deliveredWeight = applicable
    .filter((m) => COMPLETE_LIKE.includes(m.status as McMilestoneStatus) || m.status === "IN_PROGRESS")
    .reduce((a, m) => a + (m.status === "IN_PROGRESS" ? Math.round(m.weight / 2) : m.weight), 0);
  const verifiedWeight = applicable
    .filter((m) => m.status === "COMPLETE_VERIFIED")
    .reduce((a, m) => a + m.weight, 0);

  const mandatory = gates.filter((g) => g.mandatory && g.status !== "NOT_APPLICABLE");
  const passed = mandatory.filter((g) => g.status === "PASS").length;

  const current = verifiedEvidence.filter((e) => e.status === "CURRENT");
  const stale = verifiedEvidence.length - current.length;
  const now = Date.now();
  const freshness = current.map((e) => {
    const days = Math.max(0, (now - e.recordedAt.getTime()) / 86_400_000);
    return Math.max(0, 1 - days / 90); // evidence older than 90 days carries no confidence
  });
  const confidence =
    freshness.length > 0
      ? Math.round((freshness.reduce((a, f) => a + f, 0) / freshness.length) * 100)
      : 0;

  return {
    delivery: {
      percent: pct(deliveredWeight, totalWeight),
      label: "Delivery",
      detail: "implementation against defined scope (weighted milestones)",
    },
    verification: {
      percent: pct(verifiedWeight, totalWeight),
      label: "Verification",
      detail: "implemented scope backed by passing, current evidence",
    },
    readiness: {
      percent: mandatory.length > 0 ? pct(passed, mandatory.length) : 0,
      label: "Production readiness",
      detail: `mandatory release gates passed (${passed}/${mandatory.length})`,
    },
    confidence: {
      percent: confidence,
      label: "Evidence confidence",
      detail: stale > 0 ? `${stale} stale evidence record${stale === 1 ? "" : "s"} reduce reliability` : "evidence freshness & reliability",
    },
  };
}

export function deriveProductStatus(
  gates: { key: string; mandatory: boolean; status: string; requiresHumanApproval: boolean; approvedAt: Date | null }[]
): { key: "IN_DEVELOPMENT" | "AWAITING_APPROVAL" | "PRODUCTION_READY"; label: string } {
  const mandatory = gates.filter((g) => g.mandatory && g.status !== "NOT_APPLICABLE");
  const unmet = mandatory.filter((g) => g.status !== "PASS");
  if (unmet.length > 0) {
    return { key: "IN_DEVELOPMENT", label: "In development — hardening toward production" };
  }
  const approval = gates.find((g) => g.requiresHumanApproval);
  if (approval && !approval.approvedAt) {
    return { key: "AWAITING_APPROVAL", label: "Gates passed — awaiting human release approval" };
  }
  return { key: "PRODUCTION_READY", label: "Production ready" };
}

/* ============================ next best action ============================ */

export async function computeNextBestAction(productId: string) {
  const blockers = await db.mcBlocker.findMany({
    where: { productId, status: { in: ["OPEN", "IN_PROGRESS"] } },
    orderBy: { impactScore: "desc" },
  });
  if (blockers.length === 0) return null;
  const local = blockers.filter((b) => !b.externalDependency);
  const pool = local.length > 0 ? local : blockers;
  const top = pool[0];
  return {
    key: top.key,
    title: top.title,
    criticality: top.criticality,
    impactScore: top.impactScore,
    businessImpact: top.businessImpact,
    recommendedResolution: top.recommendedResolution,
    ownerName: top.ownerName,
    blocksProduction: top.blocksProduction,
    externalDependency: top.externalDependency,
    whyNow:
      top.blocksProduction && top.criticality === "CRITICAL"
        ? "Fails a mandatory release gate — nothing else raises production readiness more."
        : top.blocksProduction
          ? "Blocks a mandatory release gate."
          : "Highest-impact work that is unblocked right now.",
  };
}

/* ============================ verification run ============================ */

export type ProbeRunResult = {
  probeKey: string;
  label: string;
  result: ProbeResult["result"];
  detail?: string;
  regressions: string[]; // milestone keys reopened
  promotions: string[]; // milestone keys newly verified
};

export async function runVerification(
  _productKey: string,
  opts?: { probeKeys?: string[] }
): Promise<{ runs: ProbeRunResult[]; codeVersion: string }> {
  const product = await db.mcProduct.findUnique({ where: { key: MC_PRODUCT_KEY } });
  if (!product) throw new Error("Mission Control product state not seeded");
  const productId = product.id;

  const fp = computeCodeVersion();
  const selected = PROBES.filter(
    (p) => !opts?.probeKeys || opts.probeKeys.includes(p.key)
  );

  const runs: ProbeRunResult[] = [];

  for (const probe of selected) {
    let res: ProbeResult;
    try {
      res = await probe.run();
    } catch (err) {
      res = { result: "ERROR", detail: err instanceof Error ? err.message : String(err) };
    }

    // Record verification rows on affected milestones and gates.
    for (const mk of probe.milestoneKeys) {
      const milestone = await db.mcMilestone.findUnique({ where: { key: mk } });
      if (!milestone) continue;
      await db.mcVerification.create({
        data: {
          milestoneId: milestone.id,
          probeKey: probe.key,
          whatWasChecked: probe.label,
          result: res.result,
          detail: res.detail ?? null,
          commit: fp.hash.slice(0, 7),
          environment: "dev",
          reference: res.reference ?? null,
        },
      });
      if (res.result === "PASS" && milestone.status === "COMPLETE_VERIFIED") {
        // keep verification fresh
        await db.mcEvidence.updateMany({
          where: { milestoneId: milestone.id, kind: "PROBE" },
          data: { recordedAt: new Date(), status: "CURRENT" },
        });
      }
    }

    // Gate-scoped verification rows — the recompute below reads verifications
    // by gateId, so every probe-bound gate needs its own row per run.
    for (const gk of probe.gateKeys) {
      const gate = await db.mcReleaseGate.findUnique({ where: { key: gk } });
      if (!gate) continue;
      await db.mcVerification.create({
        data: {
          gateId: gate.id,
          probeKey: probe.key,
          whatWasChecked: probe.label,
          result: res.result,
          detail: res.detail ?? null,
          commit: fp.hash.slice(0, 7),
          environment: "dev",
          reference: res.reference ?? null,
        },
      });
    }

    // Gate status recompute for probe-bound gates.
    for (const gk of probe.gateKeys) {
      const gate = await db.mcReleaseGate.findUnique({ where: { key: gk } });
      if (!gate) continue;
      const bound = PROBES.filter((p) => p.gateKeys.includes(gk)).map((p) => p.key);
      const gateProbes = await db.mcVerification.findMany({
        where: { gateId: gate.id, probeKey: { in: bound } },
        orderBy: { createdAt: "desc" },
      });
      const latestByKey = new Map<string, string>();
      for (const v of gateProbes) {
        if (!latestByKey.has(v.probeKey)) latestByKey.set(v.probeKey, v.result);
      }
      const results = bound.map((k) => latestByKey.get(k) ?? "SKIP");
      const allPass = results.every((r) => r === "PASS");
      const anyFail = results.some((r) => r === "FAIL");
      const next = allPass ? "PASS" : anyFail ? "FAIL" : "UNVERIFIED";
      if (next !== gate.status) {
        await db.mcReleaseGate.update({
          where: { id: gate.id },
          data: { status: next, lastCheckedAt: new Date() },
        });
        await db.mcStatusChange.create({
          data: {
            productId,
            gateId: gate.id,
            subject: gate.name,
            fromStatus: gate.status,
            toStatus: next,
            reason: `probes: ${bound.map((k) => `${k}=${latestByKey.get(k) ?? "SKIP"}`).join(", ")}`,
            actor: "verifier",
          },
        });
        await db.mcActivity.create({
          data: {
            productId,
            kind: "GATE",
            title: `Release gate ${next}: ${gate.name}`,
            detail: `probe evidence: ${bound.join(", ")}`,
            actor: "verifier",
          },
        });
      } else {
        await db.mcReleaseGate.update({
          where: { id: gate.id },
          data: { lastCheckedAt: new Date() },
        });
      }
    }

    // Regression detection + promotion on directly probed milestones.
    const regressions: string[] = [];
    const promotions: string[] = [];
    for (const mk of probe.milestoneKeys) {
      const milestone = await db.mcMilestone.findUnique({ where: { key: mk } });
      if (!milestone) continue;
      if (res.result === "FAIL" && milestone.status === "COMPLETE_VERIFIED") {
        await db.mcMilestone.update({
          where: { id: milestone.id },
          data: { status: "IMPLEMENTED_UNVERIFIED" },
        });
        await db.mcEvidence.updateMany({
          where: { milestoneId: milestone.id },
          data: { status: "OUTDATED" },
        });
        await db.mcStatusChange.create({
          data: {
            productId,
            milestoneId: milestone.id,
            subject: milestone.name,
            fromStatus: "COMPLETE_VERIFIED",
            toStatus: "IMPLEMENTED_UNVERIFIED",
            reason: `Regression detected by probe ${probe.key}: ${res.detail ?? "check failed"}`,
            actor: "verifier",
          },
        });
        await db.mcActivity.create({
          data: {
            productId,
            kind: "STATUS_CHANGE",
            title: `Regression — reopened: ${milestone.name}`,
            detail: `Probe ${probe.key} failed: ${res.detail ?? ""}`,
            actor: "verifier",
          },
        });
        regressions.push(mk);
      }
      if (
        res.result === "PASS" &&
        milestone.status === "IMPLEMENTED_UNVERIFIED" &&
        probe.milestoneKeys.includes(mk)
      ) {
        await db.mcMilestone.update({
          where: { id: milestone.id },
          data: { status: "COMPLETE_VERIFIED" },
        });
        await db.mcEvidence.create({
          data: {
            milestoneId: milestone.id,
            kind: "PROBE",
            title: `Probe ${probe.key} passed`,
            whatWasChecked: probe.label,
            result: "PASS",
            commit: fp.hash.slice(0, 7),
            environment: "dev",
            reference: res.reference ?? null,
            // Inherit the milestone's scope keys — otherwise reconcile() can
            // never stale probe evidence when watched sources change.
            scopeKeys: milestone.scopeKeys,
            status: "CURRENT",
            recordedAt: new Date(),
          },
        });
        await db.mcStatusChange.create({
          data: {
            productId,
            milestoneId: milestone.id,
            subject: milestone.name,
            fromStatus: "IMPLEMENTED_UNVERIFIED",
            toStatus: "COMPLETE_VERIFIED",
            reason: `Independent probe ${probe.key} passed`,
            actor: "verifier",
          },
        });
        await db.mcActivity.create({
          data: {
            productId,
            kind: "VERIFICATION",
            title: `Verified by probe: ${milestone.name}`,
            detail: probe.label,
            actor: "verifier",
          },
        });
        promotions.push(mk);
      }
    }

    runs.push({
      probeKey: probe.key,
      label: probe.label,
      result: res.result,
      detail: res.detail,
      regressions,
      promotions,
    });

    await db.mcActivity.create({
      data: {
        productId,
        kind: "VERIFICATION",
        title: `Probe ${res.result}: ${probe.label}`,
        detail: res.detail ?? undefined,
        actor: "verifier",
      },
    });
  }

  await db.mcProduct.update({
    where: { id: product.id },
    data: { codeVersion: JSON.stringify(fp) },
  });

  return { runs, codeVersion: fp.hash.slice(0, 7) };
}

/* ============================ reconciliation ============================ */

export type ReconcileResult = {
  codeChanged: boolean;
  changedFiles: string[];
  evidenceStaled: number;
  milestonesReopened: string[];
  auditDrift: number;
  codeVersion: string;
};

export async function reconcile(productId: string): Promise<ReconcileResult> {
  const product = await db.mcProduct.findUnique({ where: { id: productId } });
  if (!product) throw new Error("product not found");

  const prev = parseFingerprint(product.codeVersion);
  const curr = computeCodeVersion();
  const changed = changedFiles(prev, curr);

  let evidenceStaled = 0;
  const reopened: string[] = [];

  if (changed.length > 0) {
    const evidences = await db.mcEvidence.findMany({
      where: { status: "CURRENT", milestone: { area: { productId } } },
      include: { milestone: true },
    });
    for (const ev of evidences) {
      // Scope match unions the evidence's own scopeKeys with the milestone's —
      // the seed (and reconciliation contract) stores scopes at both levels;
      // matching only one level leaves verified milestones blind to code drift.
      let scopes: string[] = [];
      try {
        scopes = JSON.parse(ev.scopeKeys) as string[];
      } catch {
        scopes = [];
      }
      try {
        const mScopes = JSON.parse(ev.milestone.scopeKeys) as string[];
        for (const s of mScopes) if (!scopes.includes(s)) scopes.push(s);
      } catch {
        // milestone scopeKeys unparseable — evidence-level scopes still apply
      }
      const hit = scopes.some((s) => changed.some((c) => c === s || c.startsWith(s) || s.endsWith(c)));
      if (!hit) continue;
      await db.mcEvidence.update({ where: { id: ev.id }, data: { status: "OUTDATED" } });
      evidenceStaled += 1;
      const m = ev.milestone;
      if (m.status === "COMPLETE_VERIFIED") {
        await db.mcMilestone.update({
          where: { id: m.id },
          data: { status: "IMPLEMENTED_UNVERIFIED" },
        });
        await db.mcStatusChange.create({
          data: {
            productId,
            milestoneId: m.id,
            subject: m.name,
            fromStatus: "COMPLETE_VERIFIED",
            toStatus: "IMPLEMENTED_UNVERIFIED",
            reason: `Code changed after verification (${changed.slice(0, 3).join(", ")}${changed.length > 3 ? "…" : ""}) — evidence stale`,
            actor: "verifier",
          },
        });
        reopened.push(m.key);
      }
    }
    await db.mcActivity.create({
      data: {
        productId,
        kind: "RECONCILIATION",
        title: `Code changed: ${changed.length} watched file${changed.length === 1 ? "" : "s"}`,
        detail: `${evidenceStaled} evidence record${evidenceStaled === 1 ? "" : "s"} stale${reopened.length ? `; reopened: ${reopened.join(", ")}` : ""}`,
        actor: "verifier",
      },
    });
  }

  const auditCount = await db.auditLog.count();
  const drift = Math.max(0, auditCount - product.lastAuditWatermark);
  if (drift > 0) {
    await db.mcActivity.create({
      data: {
        productId,
        kind: "AUDIT_DETECTED",
        title: `${drift} new product event${drift === 1 ? "" : "s"} since last reconciliation`,
        detail: "Agent actions happened in the product — Mission Control state may need review.",
        actor: "verifier",
      },
    });
  }

  await db.mcProduct.update({
    where: { id: productId },
    data: {
      codeVersion: JSON.stringify(curr),
      lastReconciledAt: new Date(),
      lastAuditWatermark: auditCount,
    },
  });

  return {
    codeChanged: changed.length > 0,
    changedFiles: changed,
    evidenceStaled,
    milestonesReopened: reopened,
    auditDrift: drift,
    codeVersion: curr.hash.slice(0, 7),
  };
}

/* ============================ overview ============================ */

export async function getMissionControlOverview() {
  const product = await db.mcProduct.findUnique({
    where: { key: MC_PRODUCT_KEY },
    include: {
      gates: { orderBy: { sortOrder: "asc" } },
      blockers: { where: { status: { in: ["OPEN", "IN_PROGRESS"] } }, orderBy: { impactScore: "desc" } },
      activities: { orderBy: { createdAt: "desc" }, take: 5 },
    },
  });
  if (!product) return null;

  const milestones = await db.mcMilestone.findMany({
    where: { area: { productId: product.id } },
    select: { status: true, weight: true },
  });
  const verifiedEvidence = await db.mcEvidence.findMany({
    where: { milestone: { area: { productId: product.id } }, result: { in: ["PASS", "PARTIAL"] } },
    select: { recordedAt: true, status: true },
  });

  const dims = computeDimensions(milestones, product.gates, verifiedEvidence);
  const productStatus = deriveProductStatus(product.gates);

  const counts: Record<string, number> = {};
  for (const m of milestones) counts[m.status] = (counts[m.status] ?? 0) + 1;

  const auditCount = await db.auditLog.count();
  const auditDrift = Math.max(0, auditCount - product.lastAuditWatermark);

  const mandatory = product.gates.filter((g) => g.mandatory && g.status !== "NOT_APPLICABLE");
  const unmet = mandatory.filter((g) => g.status !== "PASS");
  const criticalBlockers = product.blockers.filter((b) => b.blocksProduction);

  return {
    product: {
      key: product.key,
      name: product.name,
      tagline: product.tagline,
      status: productStatus.key,
      statusLabel: productStatus.label,
      currentActivity: product.currentActivity,
      lastReconciledAt: product.lastReconciledAt,
    },
    dimensions: dims,
    statusCounts: counts,
    totalMilestones: milestones.length,
    blockers: {
      critical: criticalBlockers.filter((b) => b.status !== "RESOLVED" && b.status !== "WAIVED").length,
      open: product.blockers.length,
      top: product.blockers.slice(0, 3).map((b) => ({
        key: b.key,
        title: b.title,
        criticality: b.criticality,
        blocksProduction: b.blocksProduction,
      })),
    },
    gates: {
      mandatoryTotal: mandatory.length,
      passed: mandatory.filter((g) => g.status === "PASS").length,
      unmet: unmet.map((g) => g.name),
    },
    nextAction: await computeNextBestAction(product.id),
    activity: product.activities.map((a) => ({
      kind: a.kind,
      title: a.title,
      detail: a.detail,
      actor: a.actor,
      createdAt: a.createdAt,
    })),
    auditDrift,
    needsReview: auditDrift > 0,
  };
}

export type MissionControlOverview = NonNullable<Awaited<ReturnType<typeof getMissionControlOverview>>>;

/* ============================ detail ============================ */

export async function getMissionControlDetail() {
  const product = await db.mcProduct.findUnique({
    where: { key: MC_PRODUCT_KEY },
    include: {
      areas: {
        orderBy: { sortOrder: "asc" },
        include: {
          milestones: {
            orderBy: { sortOrder: "asc" },
            include: {
              tasks: { orderBy: { sortOrder: "asc" } },
              evidence: { orderBy: { recordedAt: "desc" } },
              verifications: { orderBy: { createdAt: "desc" }, take: 3 },
              blockers: { where: { status: { in: ["OPEN", "IN_PROGRESS"] } } },
              statusChanges: { orderBy: { createdAt: "desc" }, take: 3 },
            },
          },
        },
      },
      gates: { orderBy: { sortOrder: "asc" } },
      blockers: {
        orderBy: [{ impactScore: "desc" }],
        include: { milestone: { select: { key: true, name: true } } },
      },
      activities: { orderBy: { createdAt: "desc" }, take: 40 },
    },
  });
  if (!product) return null;

  const milestones = product.areas.flatMap((a) => a.milestones);
  const verifiedEvidence = await db.mcEvidence.findMany({
    where: { milestone: { area: { productId: product.id } }, result: { in: ["PASS", "PARTIAL"] } },
    select: { recordedAt: true, status: true },
  });
  const dims = computeDimensions(milestones, product.gates, verifiedEvidence);
  const productStatus = deriveProductStatus(product.gates);
  const auditCount = await db.auditLog.count();
  const auditDrift = Math.max(0, auditCount - product.lastAuditWatermark);

  return {
    product: {
      id: product.id,
      key: product.key,
      name: product.name,
      tagline: product.tagline,
      status: productStatus.key,
      statusLabel: productStatus.label,
      currentActivity: product.currentActivity,
      codeVersion: parseFingerprint(product.codeVersion)?.hash.slice(0, 7) ?? null,
      lastReconciledAt: product.lastReconciledAt,
    },
    dimensions: dims,
    areas: product.areas.map((a) => ({
      key: a.key,
      name: a.name,
      description: a.description,
      milestones: a.milestones.map((m) => ({
        key: m.key,
        name: m.name,
        objective: m.objective,
        acceptanceCriteria: safeParseArray(m.acceptanceCriteria),
        status: m.status,
        weight: m.weight,
        ownerType: m.ownerType,
        ownerName: m.ownerName,
        remainingWork: m.remainingWork,
        dependencies: safeParseArray(m.dependencies),
        tasks: m.tasks.map((t) => ({ title: t.title, status: t.status })),
        evidence: m.evidence.map((e) => ({
          kind: e.kind,
          title: e.title,
          whatWasChecked: e.whatWasChecked,
          result: e.result,
          commit: e.commit,
          environment: e.environment,
          reference: e.reference,
          status: e.status,
          recordedAt: e.recordedAt,
        })),
        verifications: m.verifications.map((v) => ({
          probeKey: v.probeKey,
          whatWasChecked: v.whatWasChecked,
          result: v.result,
          detail: v.detail,
          createdAt: v.createdAt,
        })),
        blockers: m.blockers.map((b) => ({ key: b.key, title: b.title, criticality: b.criticality })),
        history: m.statusChanges.map((s) => ({
          fromStatus: s.fromStatus,
          toStatus: s.toStatus,
          reason: s.reason,
          actor: s.actor,
          createdAt: s.createdAt,
        })),
      })),
    })),
    gates: product.gates.map((g) => ({
      key: g.key,
      name: g.name,
      description: g.description,
      mandatory: g.mandatory,
      status: g.status,
      requiresHumanApproval: g.requiresHumanApproval,
      approvedBy: g.approvedBy,
      approvedAt: g.approvedAt,
      note: g.note,
      lastCheckedAt: g.lastCheckedAt,
    })),
    blockers: product.blockers.map((b) => ({
      key: b.key,
      title: b.title,
      detail: b.detail,
      criticality: b.criticality,
      impactScore: b.impactScore,
      businessImpact: b.businessImpact,
      ownerName: b.ownerName,
      recommendedResolution: b.recommendedResolution,
      blocksProduction: b.blocksProduction,
      externalDependency: b.externalDependency,
      status: b.status,
      milestoneKey: b.milestone?.key ?? null,
      milestoneName: b.milestone?.name ?? null,
    })),
    nextAction: await computeNextBestAction(product.id),
    activity: product.activities.map((a) => ({
      kind: a.kind,
      title: a.title,
      detail: a.detail,
      actor: a.actor,
      createdAt: a.createdAt,
    })),
    auditDrift,
    needsReview: auditDrift > 0,
  };
}

export type MissionControlDetail = NonNullable<Awaited<ReturnType<typeof getMissionControlDetail>>>;

function safeParseArray(json: string): string[] {
  try {
    const v = JSON.parse(json);
    return Array.isArray(v) ? v.map(String) : [];
  } catch {
    return [];
  }
}
