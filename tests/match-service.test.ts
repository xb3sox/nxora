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
}));

vi.mock("@/lib/db", () => {
  const model = (name: string) =>
    new Proxy({}, {
      get: (_t, method: string) => async (args: { data?: Row[]; where?: { id?: { notIn?: string[] } } } = {}) => {
        state.calls.push(`${name}.${method}`);
        if (method === "findMany") return name === "opportunity" ? state.opps : name === "match" ? state.matches : [];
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
  canSee: () => true,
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
import { recomputeMatches, recomputeMatchesForPartners } from "@/lib/match-service";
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
    expect(state.calls).toHaveLength(2 * 5);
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
