/**
 * Unit tests — Haraj collector storage (D67, D68): only fitting listings are
 * written (for-sale ads as SELLER, wanted ads as BUYER), with existing columns only, never twice, and the match recompute
 * (which raises the bell notice) runs once after a write.
 */
import { beforeEach, describe, expect, it, vi } from "vitest";

const state = vi.hoisted(() => ({
  opps: [] as Record<string, unknown>[],
  created: [] as Record<string, unknown>[],
  audits: [] as unknown[][],
  recomputes: 0,
  /** Simulates a second run: the up-front reads see nothing, the in-transaction check sees the rows. */
  staleReads: false,
  transactions: 0,
}));

vi.mock("@/lib/db", () => {
  const opportunity = {
    findMany: async (args: { where: { source?: { startsWith: string }; category?: { in: string[] }; status?: string } }) =>
      args.where.source
        ? (state.staleReads ? [] : state.opps.filter(o => typeof o.source === "string" && o.source.startsWith(args.where.source!.startsWith)))
        : state.opps.filter(o => args.where.category!.in.includes(String(o.category)) && o.status === args.where.status),
    findFirst: async (args: { where: { source: { startsWith: string } } }) =>
      state.opps.find(o => typeof o.source === "string" && o.source.startsWith(args.where.source.startsWith)) ?? null,
    create: async ({ data }: { data: Record<string, unknown> }) => {
      const row = { id: `new${state.created.length}`, ...data };
      state.created.push(data);
      state.opps.push(row);
      return row;
    },
  };
  const auditLog = {
    findMany: async (args: { where: { action: string; entity: string; meta: { contains: string } } }) =>
      state.staleReads ? [] : state.audits
        .filter(a => a[1] === args.where.action && a[2] === args.where.entity && JSON.stringify(a[4]).includes(args.where.meta.contains))
        .map(a => ({ meta: JSON.stringify(a[4]) })),
    create: async ({ data }: { data: { userId: string; action: string; entity: string; entityId: string | null; meta: string } }) => {
      state.audits.push([data.userId, data.action, data.entity, data.entityId, JSON.parse(data.meta)]);
      return data;
    },
  };
  const db = {
    opportunity,
    auditLog,
    $transaction: async <T>(fn: (tx: unknown) => Promise<T>) => { state.transactions++; return fn({ opportunity, auditLog }); },
  };
  return { db };
});
vi.mock("@/lib/audit", () => ({ audit: async (...args: unknown[]) => { state.audits.push(args); } }));
vi.mock("@/lib/session", () => ({
  orgPartnerIds: async () => ["u1", "u2"],
  canSee: (r: { ownerId: string; visibility: string }, userId: string) => r.ownerId === userId || r.visibility === "SHARED",
}));
vi.mock("@/lib/match-service", () => ({ recomputeMatchesForPartners: async () => { state.recomputes++; } }));

import { openCounterparts, storeFittingListings } from "@/lib/listings/store";
import { MAX_NEW_PER_RUN, parseListingPage, type Listing } from "@/lib/listings/haraj";
import { HARAJ_TAG_PAGE } from "./fixtures/haraj-tag-page";

const want = (over: Record<string, unknown> = {}) => ({
  id: "w1", category: "BUYER", status: "OPEN", currency: "SAR", requirements: "كامري", budgetCents: null, location: null, ownerId: "u1", visibility: "PRIVATE", ...over,
});
const listings = parseListingPage(HARAJ_TAG_PAGE);

beforeEach(() => { state.opps = []; state.created = []; state.audits = []; state.recomputes = 0; state.staleReads = false; state.transactions = 0; });

describe("openCounterparts", () => {
  it("returns the OPEN BUYER and SELLER opportunities the collecting user can see (R1)", async () => {
    state.opps = [
      want({ id: "mine" }),
      want({ id: "shared", ownerId: "u2", visibility: "SHARED" }),
      want({ id: "theirs-private", ownerId: "u2" }),
      want({ id: "seller", category: "SELLER" }),
      want({ id: "their-private-seller", category: "SELLER", ownerId: "u2" }),
      want({ id: "investor", category: "INVESTOR" }),
      want({ id: "closed", status: "WON" }),
    ];
    expect((await openCounterparts("u1")).map(w => w.id)).toEqual(["mine", "shared", "seller"]);
  });
});

describe("storeFittingListings", () => {
  it("stores only what fits a want, as a SHARED SELLER pointer with existing columns", async () => {
    const r = await storeFittingListings("u1", listings, [want()]);
    expect(r).toEqual({ fitting: 1, created: 1, createdBuyers: 0 });
    expect(state.created).toEqual([{
      title: "تويوتا كامري 2021 فل كامل", category: "SELLER", offer: "تويوتا كامري 2021 فل كامل", budgetCents: 5850000,
      currency: "SAR", location: "الرياض", status: "OPEN", priority: "MEDIUM",
      source: "https://haraj.com.sa/11100000001/تويوتا_كامري_2021_فل_كامل/", visibility: "SHARED", ownerId: "u1",
    }]);
    expect(JSON.stringify(state.created)).not.toMatch(/MUST-NOT-BE-STORED/);
    expect(state.recomputes).toBe(1);
    expect(state.audits).toEqual([["u1", "opportunity.create", "Opportunity", "new0", { auto: true, source: "haraj", visibility: "SHARED", listingId: "11100000001" }]]);
  });

  it("a rerun stores nothing twice and does not recompute", async () => {
    await storeFittingListings("u1", listings, [want()]);
    const again = await storeFittingListings("u1", listings, [want()]);
    expect(again).toEqual({ fitting: 1, created: 0, createdBuyers: 0 });
    expect(state.created).toHaveLength(1);
    expect(state.recomputes).toBe(1);
  });

  // Review finding 6: the audit row remembers the listing id (create-only, R3).
  it("a listing a partner deleted is not created again", async () => {
    await storeFittingListings("u1", listings, [want()]);
    state.opps = []; // the partner deleted the opportunity; its audit row stays
    const again = await storeFittingListings("u1", listings, [want()]);
    expect(again).toEqual({ fitting: 1, created: 0, createdBuyers: 0 });
    expect(state.created).toHaveLength(1);
    expect(state.recomputes).toBe(1);
    const renamed = listings.map(l => ({ ...l, url: l.url.replace(/\/[^/]+\/$/, "/slug_changed/") }));
    expect((await storeFittingListings("u1", renamed, [want()])).created).toBe(0);
  });

  it("only collector audit rows count: an ordinary create with the same entity does not block a listing", async () => {
    state.audits = [
      ["u1", "opportunity.create", "Opportunity", "x1", { visibility: "SHARED", listingId: "11100000001" }],
      ["u1", "opportunity.delete", "Opportunity", "x2", { source: "haraj", listingId: "11100000001" }],
      ["u1", "opportunity.create", "Opportunity", "x3", { auto: true, source: "haraj", listingId: "not-an-id" }],
      ["u1", "opportunity.create", "Opportunity", "x4", { auto: true, source: "haraj" }],
    ];
    expect((await storeFittingListings("u1", listings, [want()])).created).toBe(1);
  });

  it("every create writes its audit row with the listing id, never anything else about the ad", async () => {
    const run = [
      { url: "https://haraj.com.sa/22200000001/", title: "مطلوب مولد كهرباء ديزل", priceCents: null, city: "الرياض" },
      { url: "https://haraj.com.sa/22200000002/مولد/", title: "مولد كهرباء ديزل 30 كيلو", priceCents: 1200000, city: "الرياض" },
    ];
    await storeFittingListings("u1", run, []);
    expect(state.audits.map(a => a[4])).toEqual([
      { auto: true, source: "haraj", visibility: "SHARED", listingId: "22200000001" },
      { auto: true, source: "haraj", visibility: "SHARED", listingId: "22200000002" },
    ]);
  });

  // Review finding 5: the read of what is stored and the creates are not one step.
  it("a listing stored by another run after this run's read is not stored twice", async () => {
    await storeFittingListings("u1", listings, [want()]);
    state.staleReads = true; // this run read before the other one wrote
    const second = await storeFittingListings("u1", listings, [want()]);
    expect(second).toEqual({ fitting: 1, created: 0, createdBuyers: 0 });
    expect(state.created).toHaveLength(1);
    expect(state.audits).toHaveLength(1);
    expect(state.recomputes).toBe(1);
  });

  it("the check and the create of one listing run inside one transaction", async () => {
    await storeFittingListings("u1", listings, [want()]);
    expect(state.transactions).toBe(1);
  });

  it("the same listing under a changed slug is still the same listing", async () => {
    await storeFittingListings("u1", listings, [want()]);
    const renamed = listings.map(l => ({ ...l, url: l.url.replace(/\/[^/]+\/$/, "/slug_changed/") }));
    expect(await storeFittingListings("u1", renamed, [want()])).toEqual({ fitting: 1, created: 0, createdBuyers: 0 });
    expect(state.created).toHaveLength(1);
  });

  it("with no fitting want nothing is read or written", async () => {
    const none = { fitting: 0, created: 0, createdBuyers: 0 };
    expect(await storeFittingListings("u1", listings, [])).toEqual(none);
    expect(await storeFittingListings("u1", listings, [want({ requirements: "معدات ثقيلة" })])).toEqual(none);
    expect(state.created).toEqual([]);
    expect(state.recomputes).toBe(0);
  });

  const ad = (n: number, title: string, priceCents: number | null = null): Listing =>
    ({ url: `https://haraj.com.sa/2220000000${n}/`, title, priceCents, city: "الرياض" });
  const offer = (over: Record<string, unknown> = {}) => ({
    id: "s1", category: "SELLER", status: "OPEN", currency: "SAR", offer: "مولد كهرباء ديزل", budgetCents: null, location: null, ownerId: "u1", visibility: "PRIVATE", ...over,
  });

  it("a wanted ad that fits an open SELLER opportunity is stored as a SHARED BUYER pointer (D68)", async () => {
    const wanted = ad(1, "مطلوب مولد كهرباء 0500000009", 900000);
    const r = await storeFittingListings("u1", [{ ...wanted, title: "مطلوب مولد كهرباء" }, ad(2, "مطلوب شقة للايجار")], [offer()]);
    expect(r).toEqual({ fitting: 1, created: 1, createdBuyers: 1 });
    expect(state.created).toEqual([{
      title: "مطلوب مولد كهرباء", category: "BUYER", requirements: "مولد كهرباء", budgetCents: 900000,
      currency: "SAR", location: "الرياض", status: "OPEN", priority: "MEDIUM",
      source: "https://haraj.com.sa/22200000001/", visibility: "SHARED", ownerId: "u1",
    }]);
  });

  it("a wanted ad is never fitted against a want, nor a for-sale ad against an offer", async () => {
    const none = { fitting: 0, created: 0, createdBuyers: 0 };
    expect(await storeFittingListings("u1", [ad(1, "مطلوب مولد كهرباء")], [want({ requirements: "مولد كهرباء" })])).toEqual(none);
    expect(await storeFittingListings("u1", [ad(2, "مولد كهرباء ديزل نظيف")], [offer()])).toEqual(none);
  });

  it("a wanted ad and a for-sale ad of one run that fit each other are both stored; a rerun stores nothing", async () => {
    const run = [ad(1, "مطلوب مولد كهرباء ديزل"), ad(2, "مولد كهرباء ديزل 30 كيلو", 1200000), ad(3, "مطلوب شقة للايجار"), ad(4, "كامري 2021 نظيف")];
    expect(await storeFittingListings("u1", run, [])).toEqual({ fitting: 2, created: 2, createdBuyers: 1 });
    expect(state.created.map(o => o.category).sort()).toEqual(["BUYER", "SELLER"]);
    expect(state.recomputes).toBe(1);
    expect(await storeFittingListings("u1", run, [])).toEqual({ fitting: 2, created: 0, createdBuyers: 0 });
    expect(state.created).toHaveLength(2);
    expect(state.recomputes).toBe(1);
  });

  it("an ad whose only counterpart is already stored but no longer open is not stored", async () => {
    state.opps = [{ id: "old", category: "SELLER", status: "WON", source: "https://haraj.com.sa/22200000002/", ownerId: "u1", visibility: "SHARED" }];
    const r = await storeFittingListings("u1", [ad(1, "مطلوب مولد كهرباء ديزل"), ad(2, "مولد كهرباء ديزل 30 كيلو")], []);
    expect(r).toEqual({ fitting: 2, created: 0, createdBuyers: 0 });
    expect(state.created).toEqual([]);
  });

  it("the per-run cap holds for both sides together and never leaves half a pair", async () => {
    const sellers = Array.from({ length: 40 }, (_, i) => ad(100 + i, `مولد كهرباء ديزل رقم ${i}`));
    const r = await storeFittingListings("u1", [ad(1, "مطلوب مولد كهرباء ديزل"), ...sellers], []);
    expect(r.created).toBe(MAX_NEW_PER_RUN);
    expect(r.createdBuyers).toBe(1);
  });
});
