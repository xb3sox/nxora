/**
 * Unit tests — match reads never write, and the recompute is two reads plus
 * one write transaction whatever the pipeline size (D51, issue #47).
 *
 * The database is replaced by a recording fake: every model call is logged as
 * "model.method", so the tests assert on exactly which queries ran.
 */
import { beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";

type Row = Record<string, unknown>;
const state = vi.hoisted(() => ({
  calls: [] as string[],
  opps: [] as Record<string, unknown>[],
  matches: [] as Record<string, unknown>[],
  created: [] as Record<string, unknown>[],
  kept: [] as string[],
  audit: [] as Record<string, unknown>[],
}));

vi.mock("@/lib/db", () => {
  const model = (name: string) =>
    new Proxy({}, {
      get: (_t, method: string) => async (args: { data?: Row[]; where?: { id?: { notIn?: string[] } } } = {}) => {
        state.calls.push(`${name}.${method}`);
        if (method === "findMany") return name === "opportunity" ? state.opps : name === "match" ? state.matches : name === "auditLog" ? state.audit : [];
        if (method === "createMany") { state.created.push(...(args.data ?? [])); return { count: args.data?.length ?? 0 }; }
        if (method === "deleteMany") { state.kept = args.where?.id?.notIn ?? []; return { count: 0 }; }
        if (method === "count") return 0;
        return null;
      },
    });
  const db: Record<string, unknown> = new Proxy({}, {
    get: (_t, prop: string) =>
      prop === "$transaction"
        ? async (ops: Promise<unknown>[]) => { state.calls.push(`$transaction(${ops.length})`); return Promise.all(ops); }
        : model(prop),
  });
  return { db };
});
vi.mock("@/lib/session", () => ({
  requireUser: async () => ({ id: "u1" }),
  orgPartnerIds: async () => ["u1", "u2"],
  // The real rule (src/lib/session.ts), so the notification boundary is exercised.
  canSee: (r: { ownerId: string; visibility: string }, u: string, p: string[]) => r.ownerId === u || (r.visibility === "SHARED" && p.includes(u)),
  handleError: (e: unknown) => { throw e; },
  HttpError: class HttpError extends Error {},
}));
vi.mock("@/lib/related", () => ({
  visibleRefs: async () => ({ contacts: new Set(), companies: new Set() }),
  scrubLinked: (o: unknown) => o,
}));
vi.mock("@/lib/audit", () => ({ audit: async () => {} }));
vi.mock("@/lib/events-bus", () => ({ publishRefresh: () => {} }));

import { GET } from "@/app/api/matches/route";
import { notifyNewMatches, recomputeMatches, recomputeMatchesForPartners } from "@/lib/match-service";
import { scoreOpposites } from "@/lib/matching";

/** n buyers and n sellers that all pair up above the threshold (n² pairs). */
function pipeline(n: number): Row[] {
  const base = { ownerId: "u1", visibility: "SHARED", status: "OPEN", currency: "SAR", location: "Riyadh", timeline: "Q1 2027", budgetCents: 1_000_000 };
  return Array.from({ length: n }, (_, i) => [
    { ...base, id: `buyer-${String(i).padStart(2, "0")}`, category: "BUYER", requirements: "reefer trucks" },
    { ...base, id: `seller-${String(i).padStart(2, "0")}`, category: "SELLER", offer: "reefer trucks" },
  ]).flat();
}
const WRITES = /\.(create|createMany|update|updateMany|upsert|delete|deleteMany)$/;

beforeEach(() => {
  state.calls = [];
  state.opps = pipeline(3);
  state.matches = [];
  state.created = [];
  state.kept = [];
  state.audit = [];
});

describe("GET /api/matches is read-only", () => {
  it("the queue computes matches in memory and writes nothing", async () => {
    const res = await GET(new NextRequest("http://localhost/api/matches"));
    const { matches, engine } = await res.json();
    expect(engine).toBe("deterministic-rules-v2");
    expect(matches).toHaveLength(9); // 3 buyers × 3 sellers, even with no persisted row
    expect(state.calls.filter((c) => WRITES.test(c))).toEqual([]);
    expect(state.calls.some((c) => c.startsWith("$transaction"))).toBe(false);
  });

  it("the per-opportunity view computes its suggestions in memory and writes nothing", async () => {
    const res = await GET(new NextRequest("http://localhost/api/matches?opportunityId=buyer-00"));
    const { matches } = await res.json();
    expect(matches).toHaveLength(3);
    expect(matches.every((m: { status: string }) => m.status === "SUGGESTED")).toBe(true);
    expect(state.calls.filter((c) => WRITES.test(c))).toEqual([]);
    expect(state.calls).toEqual(["opportunity.findMany", "match.findMany"]);
  });

  it("the explanation is the engine's own output (R7 unchanged)", async () => {
    const res = await GET(new NextRequest("http://localhost/api/matches?opportunityId=buyer-00"));
    const { matches } = await res.json();
    const first = matches.find((m: { b: { id: string } }) => m.b.id === "seller-00");
    const expected = scoreOpposites(state.opps[0], state.opps[1]);
    expect(expected.score).toBeGreaterThanOrEqual(40);
    expect(first.score).toBe(expected.score);
    expect(first.reasons).toEqual(expected.reasons);
    expect(first.missing).toEqual(expected.missing);
  });
});

describe("recomputeMatches", () => {
  it("runs two reads and one write transaction of two statements, whatever the pipeline size", async () => {
    for (const n of [2, 12]) {
      state.calls = [];
      state.created = [];
      state.opps = pipeline(n);
      state.matches = [{ id: "stale", opportunityAId: "buyer-00", opportunityBId: "buyer-01", status: "SUGGESTED", score: 90, reasons: "[]", missing: "[]" }];
      await recomputeMatches("u1");
      // The fake logs a statement when it is built and the transaction when it is submitted.
      expect(state.calls).toEqual(["opportunity.findMany", "match.findMany", "match.deleteMany", "match.createMany", "$transaction(2)"]);
      // Every qualifying pair is persisted: 12 × 12 = 144, far past the old cap of 40.
      expect(state.created).toHaveLength(n * n);
    }
  });

  it("the write path refreshes each partner once: two partners, two bounded transactions", async () => {
    await recomputeMatchesForPartners();
    expect(state.calls.filter((c) => c === "$transaction(2)")).toHaveLength(2);
    // Plus the match notifications (D58): two reads and one insert, once for both partners.
    expect(state.calls).toHaveLength(2 * 5 + 3);
    expect(state.calls.slice(-3)).toEqual(["opportunity.findMany", "auditLog.findMany", "auditLog.createMany"]);
  });

  it("stores the engine's score and explanation, pair ids sorted", async () => {
    await recomputeMatches("u1");
    const row = state.created.find((r) => r.opportunityAId === "buyer-00" && r.opportunityBId === "seller-00");
    const expected = scoreOpposites(state.opps[0], state.opps[1]);
    expect(row).toMatchObject({ score: expected.score, reasons: JSON.stringify(expected.reasons), missing: JSON.stringify(expected.missing) });
    expect(state.created.every((r) => String(r.opportunityAId) < String(r.opportunityBId))).toBe(true);
  });

  it("never touches a decision, drops stale suggestions and leaves current ones alone", async () => {
    const current = scoreOpposites(state.opps[0], state.opps[1]);
    state.matches = [
      { id: "accepted", opportunityAId: "buyer-01", opportunityBId: "seller-01", status: "ACCEPTED", score: 1, reasons: "[]", missing: "[]" },
      { id: "dismissed", opportunityAId: "buyer-02", opportunityBId: "seller-02", status: "DISMISSED", score: 1, reasons: "[]", missing: "[]" },
      { id: "current", opportunityAId: "buyer-00", opportunityBId: "seller-00", status: "SUGGESTED", score: current.score, reasons: JSON.stringify(current.reasons), missing: JSON.stringify(current.missing) },
      { id: "outdated", opportunityAId: "buyer-00", opportunityBId: "seller-01", status: "SUGGESTED", score: 1, reasons: "[]", missing: "[]" },
      { id: "stale", opportunityAId: "buyer-00", opportunityBId: "buyer-01", status: "SUGGESTED", score: 80, reasons: "[]", missing: "[]" },
    ];
    await recomputeMatches("u1");
    // The delete spares only the suggestion that is already current (decisions are excluded by status).
    expect(state.kept).toEqual(["current"]);
    const created = state.created.map((r) => `${r.opportunityAId}|${r.opportunityBId}`);
    expect(created).toHaveLength(9 - 3); // all pairs minus accepted, dismissed and the current one
    expect(created).toContain("buyer-00|seller-01");
    expect(created).not.toContain("buyer-01|seller-01");
    expect(created).not.toContain("buyer-02|seller-02");
    expect(created).not.toContain("buyer-00|seller-00");
  });
});

describe("outreach recorded on a suggestion (D72)", () => {
  it("a re-inserted suggestion keeps what a partner recorded; the engine sets it on no other row", async () => {
    const at = new Date("2026-12-16T10:00:00Z");
    state.matches = [
      { id: "outdated", opportunityAId: "buyer-00", opportunityBId: "seller-01", status: "SUGGESTED", score: 1, reasons: "[]", missing: "[]", outreach: "INTERESTED", outreachAt: at },
    ];
    await recomputeMatches("u1");
    const row = state.created.find((r) => r.opportunityAId === "buyer-00" && r.opportunityBId === "seller-01");
    expect(row).toMatchObject({ outreach: "INTERESTED", outreachAt: at });
    expect(state.created.filter((r) => r.outreach != null)).toHaveLength(1);
  });

  it("the per-opportunity view returns the stored outreach, null when nothing is recorded", async () => {
    const at = new Date("2026-12-16T10:00:00Z");
    state.matches = [
      { id: "m1", opportunityAId: "buyer-00", opportunityBId: "seller-01", status: "SUGGESTED", score: 1, reasons: "[]", missing: "[]", outreach: "SENT", outreachAt: at },
    ];
    const { matches } = await (await GET(new NextRequest("http://localhost/api/matches?opportunityId=buyer-00"))).json();
    const by = (id: string) => matches.find((m: { b: { id: string } }) => m.b.id === id);
    expect(by("seller-01")).toMatchObject({ outreach: "SENT", outreachAt: at.toISOString(), status: "SUGGESTED" });
    expect(by("seller-00")).toMatchObject({ outreach: null, outreachAt: null });
  });
});

describe("Haraj-sourced opportunities match on content only (D68)", () => {
  const sar = { ownerId: "u1", visibility: "SHARED", status: "OPEN", currency: "SAR" };
  const ad = { ...sar, id: "haraj-ad", category: "SELLER", title: "تويوتا كامري 2021", offer: "تويوتا كامري 2021", budgetCents: 5_850_000, source: "https://haraj.com.sa/11100000001/x/" };
  const wants = [
    { ...sar, id: "want-camry", ownerId: "u2", category: "BUYER", requirements: "تويوتا كامري" },
    { ...sar, id: "want-flat", ownerId: "u2", category: "BUYER", requirements: "شقة للايجار" },
    { ...sar, id: "want-trucks", ownerId: "u2", category: "BUYER", requirements: "reefer trucks" },
    { ...sar, id: "want-blank", ownerId: "u2", category: "BUYER" },
    { ...sar, id: "want-cheap", ownerId: "u2", category: "BUYER", requirements: "كامري", budgetCents: 1_000_000 },
  ];
  const pairs = () => state.created.filter((r) => r.opportunityAId).map((r) => `${r.opportunityAId}|${r.opportunityBId}`);

  it("one collected ad is suggested only to the want whose content fits — not to every SAR want", async () => {
    state.opps = [ad, ...wants];
    // The engine alone would suggest all five (category + currency + status = 50).
    expect(wants.every((w) => scoreOpposites(ad, w).score >= 40)).toBe(true);
    await recomputeMatches("u1");
    expect(pairs()).toEqual(["haraj-ad|want-camry"]);
  });

  it("one bell notice per partner for that one pair", async () => {
    state.opps = [ad, ...wants];
    await recomputeMatchesForPartners();
    const notices = state.created.filter((r) => r.action === "match.notify");
    expect(notices.map((r) => `${r.userId}#${r.entityId}`).sort()).toEqual(["u1#haraj-ad|want-camry", "u2#haraj-ad|want-camry"]);
  });

  it("the read paths apply the same rule", async () => {
    state.opps = [ad, ...wants];
    const queue = await (await GET(new NextRequest("http://localhost/api/matches"))).json();
    expect(queue.matches.map((m: { a: { id: string }; b: { id: string } }) => `${m.a.id}|${m.b.id}`)).toEqual(["haraj-ad|want-camry"]);
    const scoped = await (await GET(new NextRequest("http://localhost/api/matches?opportunityId=haraj-ad"))).json();
    expect(scoped.matches).toHaveLength(1);
    expect((await (await GET(new NextRequest("http://localhost/api/matches?opportunityId=want-flat"))).json()).matches).toEqual([]);
  });

  it("the same opportunity without a Haraj source needs the request↔offer criterion, nothing more (D72)", async () => {
    state.opps = [{ ...ad, source: "referral" }, ...wants];
    await recomputeMatches("u1");
    // Not the flat, the trucks or the blank want. The Haraj budget rule does not apply: the cheap want stays.
    expect(pairs().sort()).toEqual(["haraj-ad|want-camry", "haraj-ad|want-cheap"]);
    const queue = await (await GET(new NextRequest("http://localhost/api/matches"))).json();
    expect(queue.matches.map((m: { a: { id: string }; b: { id: string } }) => `${m.a.id}|${m.b.id}`).sort()).toEqual(["haraj-ad|want-camry", "haraj-ad|want-cheap"]);
  });
});

describe("match notifications (issue #36, D58)", () => {
  const notices = () => state.created.filter((r) => r.action === "match.notify");

  // u1 owns the buyers, u2 the sellers: every pair has one side of each partner.
  beforeEach(() => {
    state.opps = state.opps.map((o) => (String(o.id).startsWith("seller") ? { ...o, ownerId: "u2" } : o));
  });

  it("each new match is announced once to every partner who owns a side and can see both", async () => {
    await recomputeMatchesForPartners();
    // 9 new pairs, all SHARED, one side each: both partners are told about each one.
    expect(notices()).toHaveLength(9 * 2);
    expect(notices().filter((r) => r.userId === "u2")).toHaveLength(9);
    expect(notices().every((r) => r.entity === "Match" && String(r.entityId).includes("|"))).toBe(true);
  });

  it("no duplicate: a pair already announced to a partner is not announced again", async () => {
    state.audit = [{ userId: "u1", entityId: "buyer-00|seller-00" }];
    await recomputeMatchesForPartners();
    const keys = notices().map((r) => `${r.userId}#${r.entityId}`);
    expect(keys).not.toContain("u1#buyer-00|seller-00");
    expect(keys).toContain("u2#buyer-00|seller-00");
    expect(new Set(keys).size).toBe(keys.length);
  });

  it("a pair that already has a row (suggested, re-scored or decided) is not new", async () => {
    state.matches = [
      { id: "m1", opportunityAId: "buyer-00", opportunityBId: "seller-00", status: "SUGGESTED", score: 1, reasons: "[]", missing: "[]" },
      { id: "m2", opportunityAId: "buyer-01", opportunityBId: "seller-01", status: "DISMISSED", score: 1, reasons: "[]", missing: "[]" },
    ];
    await recomputeMatchesForPartners();
    const pairs = new Set(notices().map((r) => r.entityId));
    expect(pairs.has("buyer-00|seller-00")).toBe(false);
    expect(pairs.has("buyer-01|seller-01")).toBe(false);
    expect(pairs.size).toBe(7);
  });

  it("R1: a partner is never told about a pair with a side they cannot see", async () => {
    state.opps = state.opps.map((o) => (o.id === "buyer-00" ? { ...o, visibility: "PRIVATE" } : o));
    await recomputeMatchesForPartners();
    const u2 = notices().filter((r) => r.userId === "u2").map((r) => String(r.entityId));
    expect(u2.some((k) => k.includes("buyer-00"))).toBe(false);
    expect(notices().filter((r) => r.userId === "u1" && String(r.entityId).includes("buyer-00"))).toHaveLength(3);
  });

  it("D49/D60: a partner who owns neither side is not told, even when both sides are SHARED", async () => {
    state.opps = pipeline(3); // every opportunity is u1's
    await recomputeMatchesForPartners();
    expect(notices().filter((r) => r.userId === "u2")).toEqual([]);
    expect(notices().filter((r) => r.userId === "u1")).toHaveLength(9);
  });

  it("notify: false (the seed) stores the suggestions and announces nothing", async () => {
    await recomputeMatchesForPartners({ notify: false });
    expect(state.created.filter((r) => r.opportunityAId)).not.toHaveLength(0);
    expect(notices()).toEqual([]);
    expect(state.calls.filter((c) => c.startsWith("auditLog."))).toEqual([]);
  });

  it("no new pair: no query and no write", async () => {
    expect(await notifyNewMatches(new Set(), ["u1", "u2"])).toBe(0);
    expect(state.calls).toEqual([]);
  });
});
