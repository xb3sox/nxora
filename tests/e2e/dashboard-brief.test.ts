/**
 * E2E — GET /api/dashboard daily brief (#37, D54) and match selection (#47).
 *
 * R1 in both directions: each partner creates PRIVATE records that would top
 * their own brief (a perfect-score match pair, a long-overdue follow-up, an
 * open deal); the other partner's dashboard must never reference them.
 *
 * #47: the dashboard must filter matches by visible opportunities BEFORE
 * taking its top 10. Basem floods the match table with private score-100
 * pairs (more than 10); Ibrahem's own lower-scoring private pair must still
 * appear in his suggestions.
 *
 * D60: a decision on a pair needs an own side (POST /api/matches, D49), so the
 * dashboard offers a pair only to a partner who owns one of its opportunities.
 * Ibrahem's SHARED score-100 pair is visible to Basem but never on his dashboard.
 */
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import {
  BASEM,
  IBRAHEM,
  api,
  body,
  cleanupTracker,
  newTracker,
  requireServer,
  signAs,
  unique,
  type OpportunityRecord,
  type Tracker,
} from "./helpers";

type BriefItem =
  | { kind: "match"; id: string; title: string; otherTitle: string; score: number; matched: number; total: number }
  | { kind: "haraj"; id: string; title: string; otherTitle: string; fit: { priceCents: number | null; savingCents: number | null; sameCity: boolean } }
  | { kind: "deal"; id: string; title: string; lastActivityAt: string }
  | { kind: "task"; id: string; title: string; dueAt: string };

interface Dashboard {
  brief: BriefItem[];
  suggestedMatches: Array<{ a: { id: string }; b: { id: string }; score: number }>;
}

const tracker: Tracker = newTracker();
const tasks: Array<{ id: string; owner: string }> = [];

// Basem: 4 buyers × 4 sellers, all mutually perfect (16 pairs at score 100).
const basemOpps: OpportunityRecord[] = [];
// Ibrahem: one pair that matches on everything but timeline (score 90).
const ibrahemOpps: OpportunityRecord[] = [];
// Ibrahem: a SHARED pair, perfect score — Basem can see both sides, owns neither.
const sharedOpps: OpportunityRecord[] = [];
let basemTaskId = "";
let ibrahemTaskId = "";
let basemDealId = "";

async function createOpp(userId: string, payload: Record<string, unknown>): Promise<OpportunityRecord> {
  const res = await api("/api/opportunities", { method: "POST", userId, body: { visibility: "PRIVATE", ...payload } });
  expect(res.status).toBe(201);
  const { opportunity } = await body<{ opportunity: OpportunityRecord }>(res);
  tracker.opportunities.push({ id: opportunity.id, owner: userId });
  return opportunity;
}

async function createOverdueTask(userId: string, dueAt: string): Promise<string> {
  const res = await api("/api/tasks", { method: "POST", userId, body: { title: unique("brief-task"), dueAt } });
  expect(res.status).toBe(201);
  const { task } = await body<{ task: { id: string } }>(res);
  tasks.push({ id: task.id, owner: userId });
  return task.id;
}

async function dashboard(userId: string): Promise<Dashboard> {
  const res = await api("/api/dashboard", { userId });
  expect(res.status).toBe(200);
  return body<Dashboard>(res);
}

/** Every id a dashboard payload references through the brief and match list. */
function referencedIds(d: Dashboard): Set<string> {
  const ids = new Set<string>();
  for (const item of d.brief) ids.add(item.id);
  for (const m of d.suggestedMatches) { ids.add(m.a.id); ids.add(m.b.id); }
  return ids;
}

beforeAll(async () => {
  await requireServer();
  await signAs(IBRAHEM);
  await signAs(BASEM);

  const basemTown = unique("brief-town-b");
  for (let i = 0; i < 4; i++) {
    for (const category of ["BUYER", "SELLER"]) {
      basemOpps.push(await createOpp(BASEM, {
        title: unique(`brief-b-${category.toLowerCase()}`),
        category,
        budget: "50000",
        currency: "SAR",
        location: basemTown,
        timeline: "Q1",
        requirements: "refrigerated warehousing",
        offer: "refrigerated warehousing",
      }));
    }
  }

  const ibrahemTown = unique("brief-town-i");
  for (const [category, timeline] of [["BUYER", "Q2"], ["SELLER", "Q4"]]) {
    ibrahemOpps.push(await createOpp(IBRAHEM, {
      title: unique(`brief-i-${category.toLowerCase()}`),
      category,
      budget: "50000",
      currency: "SAR",
      location: ibrahemTown,
      timeline,
      requirements: "refrigerated warehousing",
      offer: "refrigerated warehousing",
    }));
  }

  const sharedTown = unique("brief-town-s");
  for (const category of ["BUYER", "SELLER"]) {
    sharedOpps.push(await createOpp(IBRAHEM, {
      title: unique(`brief-s-${category.toLowerCase()}`),
      category,
      visibility: "SHARED",
      budget: "70000",
      currency: "SAR",
      location: sharedTown,
      timeline: "2031",
      requirements: "solar inverters",
      offer: "solar inverters",
    }));
  }

  // Far-past due dates make these each partner's most overdue follow-up.
  basemTaskId = await createOverdueTask(BASEM, "2000-01-01T00:00:00.000Z");
  ibrahemTaskId = await createOverdueTask(IBRAHEM, "2000-01-02T00:00:00.000Z");

  // Value 0 → no ledger entry, so cleanup can delete it.
  const dealRes = await api("/api/deals", { method: "POST", userId: BASEM, body: { title: unique("brief-deal") } });
  expect(dealRes.status).toBe(201);
  basemDealId = (await body<{ deal: { id: string } }>(dealRes)).deal.id;
  tracker.deals.push({ id: basemDealId, owner: BASEM });
}, 120_000);

afterAll(async () => {
  for (const t of tasks) await api(`/api/tasks/${t.id}`, { method: "DELETE", userId: t.owner });
  const report = await cleanupTracker(tracker);
  expect(report.failures).toEqual([]);
}, 120_000);

describe("GET /api/dashboard — daily brief (#37)", () => {
  it("lists at most one match, deal and task and three new Haraj matches (D69), each with the data that explains it", async () => {
    for (const userId of [IBRAHEM, BASEM]) {
      const d = await dashboard(userId);
      expect(Array.isArray(d.brief)).toBe(true);
      const haraj = d.brief.filter((i) => i.kind === "haraj");
      const rest = d.brief.filter((i) => i.kind !== "haraj");
      expect(haraj.length).toBeLessThanOrEqual(3);
      expect(rest.length).toBeLessThanOrEqual(3);
      expect(new Set(rest.map((i) => i.kind)).size).toBe(rest.length);
      for (const item of d.brief) {
        if (item.kind === "match") {
          expect(item.score).toBeGreaterThanOrEqual(40);
          expect(item.matched).toBeLessThanOrEqual(item.total);
        }
        if (item.kind === "haraj") expect(typeof item.fit.sameCity).toBe("boolean");
        if (item.kind === "deal") expect(Date.parse(item.lastActivityAt)).not.toBeNaN();
        if (item.kind === "task") expect(Date.parse(item.dueAt)).toBeLessThan(Date.now());
      }
    }
  });

  it("puts each partner's own most overdue follow-up and top match in their brief", async () => {
    const basem = await dashboard(BASEM);
    expect(basem.brief.find((i) => i.kind === "task")?.id).toBe(basemTaskId);
    const basemMatch = basem.brief.find((i) => i.kind === "match");
    expect(basemMatch?.score).toBe(100);

    const ibrahem = await dashboard(IBRAHEM);
    expect(ibrahem.brief.find((i) => i.kind === "task")?.id).toBe(ibrahemTaskId);
  });

  it("never shows Basem's private records to Ibrahem (R1)", async () => {
    const ids = referencedIds(await dashboard(IBRAHEM));
    for (const o of basemOpps) expect(ids.has(o.id)).toBe(false);
    expect(ids.has(basemTaskId)).toBe(false);
    expect(ids.has(basemDealId)).toBe(false);
  });

  it("never shows Ibrahem's private records to Basem (R1)", async () => {
    const ids = referencedIds(await dashboard(BASEM));
    for (const o of ibrahemOpps) expect(ids.has(o.id)).toBe(false);
    expect(ids.has(ibrahemTaskId)).toBe(false);
  });

  it("references only deals the viewer can open", async () => {
    for (const userId of [IBRAHEM, BASEM]) {
      const d = await dashboard(userId);
      const deal = d.brief.find((i) => i.kind === "deal");
      if (deal) expect((await api(`/api/deals/${deal.id}`, { userId })).status).toBe(200);
    }
  });
});

describe("GET /api/dashboard — match selection (#47)", () => {
  it("filters by visible opportunities before taking the top results", async () => {
    const d = await dashboard(IBRAHEM);
    const [i1, i2] = ibrahemOpps.map((o) => o.id);
    const own = d.suggestedMatches.find(
      (m) => (m.a.id === i1 && m.b.id === i2) || (m.a.id === i2 && m.b.id === i1)
    );
    expect(own, "Ibrahem's own pair was crowded out by pairs he cannot see").toBeDefined();
    expect(own!.score).toBe(90);
  });
});

describe("GET /api/dashboard — only pairs the viewer can decide on (D60)", () => {
  const isSharedPair = (m: { a: { id: string }; b: { id: string } }) => {
    const ids = sharedOpps.map((o) => o.id);
    return ids.includes(m.a.id) && ids.includes(m.b.id);
  };

  it("offers a SHARED pair to its owner", async () => {
    const d = await dashboard(IBRAHEM);
    const pair = d.suggestedMatches.find(isSharedPair);
    expect(pair).toBeDefined();
    expect(pair!.score).toBe(100);
  });

  it("does not offer the other partner a pair they own no side of", async () => {
    // Basem can see both opportunities…
    for (const o of sharedOpps) expect((await api(`/api/opportunities/${o.id}`, { userId: BASEM })).status).toBe(200);
    // …but a decision by him is refused (D49), so the card must not be shown.
    const [a, b] = sharedOpps;
    const decision = await api("/api/matches", {
      method: "POST",
      userId: BASEM,
      body: { opportunityAId: a.id, opportunityBId: b.id, status: "ACCEPTED" },
    });
    expect(decision.status).toBe(404);

    const d = await dashboard(BASEM);
    expect(d.suggestedMatches.find(isSharedPair)).toBeUndefined();
    const sharedIds = sharedOpps.map((o) => o.id);
    for (const item of d.brief) expect(sharedIds.includes(item.id)).toBe(false);
  });

  it("shows only pairs with an own side, and counts exactly those", async () => {
    for (const userId of [IBRAHEM, BASEM]) {
      const res = await api("/api/dashboard", { userId });
      const d = await body<{
        counts: { suggestedMatches: number };
        suggestedMatches: Array<{ a: { ownerId: string }; b: { ownerId: string } }>;
      }>(res);
      for (const m of d.suggestedMatches) expect(m.a.ownerId === userId || m.b.ownerId === userId).toBe(true);
      expect(d.counts.suggestedMatches).toBe(d.suggestedMatches.length);
    }
  });
});
