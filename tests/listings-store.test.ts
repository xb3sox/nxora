/**
 * Unit tests — Haraj collector storage (D67): only fitting listings are
 * written, with existing columns only, never twice, and the match recompute
 * (which raises the bell notice) runs once after a write.
 */
import { beforeEach, describe, expect, it, vi } from "vitest";

const state = vi.hoisted(() => ({
  opps: [] as Record<string, unknown>[],
  created: [] as Record<string, unknown>[],
  audits: [] as unknown[][],
  recomputes: 0,
}));

vi.mock("@/lib/db", () => ({
  db: {
    opportunity: {
      findMany: async (args: { where: { source?: { startsWith: string }; category?: string } }) =>
        args.where.source
          ? state.opps.filter(o => typeof o.source === "string" && o.source.startsWith(args.where.source!.startsWith))
          : state.opps.filter(o => o.category === "BUYER" && o.status === "OPEN"),
      create: async ({ data }: { data: Record<string, unknown> }) => {
        const row = { id: `new${state.created.length}`, ...data };
        state.created.push(data);
        state.opps.push(row);
        return row;
      },
    },
  },
}));
vi.mock("@/lib/audit", () => ({ audit: async (...args: unknown[]) => { state.audits.push(args); } }));
vi.mock("@/lib/session", () => ({
  orgPartnerIds: async () => ["u1", "u2"],
  canSee: (r: { ownerId: string; visibility: string }, userId: string) => r.ownerId === userId || r.visibility === "SHARED",
}));
vi.mock("@/lib/match-service", () => ({ recomputeMatchesForPartners: async () => { state.recomputes++; } }));

import { openWants, storeFittingListings } from "@/lib/listings/store";
import { parseListingPage } from "@/lib/listings/haraj";
import { HARAJ_TAG_PAGE } from "./fixtures/haraj-tag-page";

const want = (over: Record<string, unknown> = {}) => ({
  id: "w1", category: "BUYER", status: "OPEN", currency: "SAR", requirements: "كامري", budgetCents: null, location: null, ownerId: "u1", visibility: "PRIVATE", ...over,
});
const listings = parseListingPage(HARAJ_TAG_PAGE);

beforeEach(() => { state.opps = []; state.created = []; state.audits = []; state.recomputes = 0; });

describe("openWants", () => {
  it("returns the OPEN BUYER opportunities the collecting user can see (R1)", async () => {
    state.opps = [
      want({ id: "mine" }),
      want({ id: "shared", ownerId: "u2", visibility: "SHARED" }),
      want({ id: "theirs-private", ownerId: "u2" }),
      want({ id: "seller", category: "SELLER" }),
      want({ id: "closed", status: "WON" }),
    ];
    expect((await openWants("u1")).map(w => w.id)).toEqual(["mine", "shared"]);
  });
});

describe("storeFittingListings", () => {
  it("stores only what fits a want, as a SHARED SELLER pointer with existing columns", async () => {
    const r = await storeFittingListings("u1", listings, [want()]);
    expect(r).toEqual({ fitting: 1, created: 1 });
    expect(state.created).toEqual([{
      title: "تويوتا كامري 2021 فل كامل", category: "SELLER", offer: "تويوتا كامري 2021 فل كامل", budgetCents: 5850000,
      currency: "SAR", location: "الرياض", status: "OPEN", priority: "MEDIUM",
      source: "https://haraj.com.sa/11100000001/تويوتا_كامري_2021_فل_كامل/", visibility: "SHARED", ownerId: "u1",
    }]);
    expect(JSON.stringify(state.created)).not.toMatch(/MUST-NOT-BE-STORED/);
    expect(state.recomputes).toBe(1);
    expect(state.audits).toEqual([["u1", "opportunity.create", "Opportunity", "new0", { auto: true, source: "haraj", visibility: "SHARED" }]]);
  });

  it("a rerun stores nothing twice and does not recompute", async () => {
    await storeFittingListings("u1", listings, [want()]);
    const again = await storeFittingListings("u1", listings, [want()]);
    expect(again).toEqual({ fitting: 1, created: 0 });
    expect(state.created).toHaveLength(1);
    expect(state.recomputes).toBe(1);
  });

  it("the same listing under a changed slug is still the same listing", async () => {
    await storeFittingListings("u1", listings, [want()]);
    const renamed = listings.map(l => ({ ...l, url: l.url.replace(/\/[^/]+\/$/, "/slug_changed/") }));
    expect(await storeFittingListings("u1", renamed, [want()])).toEqual({ fitting: 1, created: 0 });
    expect(state.created).toHaveLength(1);
  });

  it("with no fitting want nothing is read or written", async () => {
    expect(await storeFittingListings("u1", listings, [])).toEqual({ fitting: 0, created: 0 });
    expect(await storeFittingListings("u1", listings, [want({ requirements: "معدات ثقيلة" })])).toEqual({ fitting: 0, created: 0 });
    expect(state.created).toEqual([]);
    expect(state.recomputes).toBe(0);
  });
});
