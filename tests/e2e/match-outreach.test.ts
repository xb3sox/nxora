/**
 * E2E — D72: the suggestion gate and the outreach status of a match.
 *
 *  - Gate: an ordinary BUYER↔SELLER pair is suggested only when the request
 *    fits the offer (the matcher's own criterion) — in the computed list of
 *    GET /api/matches?opportunityId= and in the stored rows alike.
 *  - PATCH /api/matches { opportunityAId, opportunityBId, outreach }: session
 *    required (401); both sides visible and one of them the caller's own (404
 *    otherwise — R1); SENT | INTERESTED | NOT_INTERESTED only (400); the two
 *    fields come back from the scoped GET; one audit row per change; a
 *    partner's private side never reaches the other partner.
 *
 * Synthetic records only. A = IBRAHEM, B = BASEM.
 */
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { db } from "@/lib/db";
import { BASEM, IBRAHEM, api, body, cleanupTracker, newTracker, requireServer, signAs, unique, type OpportunityRecord, type Tracker } from "./helpers";

interface Row { a: OpportunityRecord; b: OpportunityRecord; status: string; score: number; outreach: string | null; outreachAt: string | null }

const A = IBRAHEM;
const B = BASEM;
const tracker: Tracker = newTracker();
// One invented word no other record holds (longer than 3 characters: the matcher's criterion needs that).
const word = `zqout${Date.now().toString(36)}`;
let want: OpportunityRecord;
let related: OpportunityRecord;
let unrelated: OpportunityRecord;
let privateOfB: OpportunityRecord;
let dismissed: OpportunityRecord;

async function createOpp(userId: string, payload: Record<string, unknown>): Promise<OpportunityRecord> {
  const res = await api("/api/opportunities", { method: "POST", userId, body: payload });
  expect(res.status).toBe(201);
  const { opportunity } = await body<{ opportunity: OpportunityRecord }>(res);
  tracker.opportunities.push({ id: opportunity.id, owner: userId });
  return opportunity;
}
const scoped = async (userId: string, id = want.id) => {
  const res = await api(`/api/matches?opportunityId=${id}`, { userId });
  expect(res.status).toBe(200);
  const text = await res.clone().text();
  return { text, rows: (await body<{ matches: Row[] }>(res)).matches };
};
const other = (row: Row, self = want.id) => (row.a.id === self ? row.b : row.a);
const rowFor = (rows: Row[], id: string) => rows.find((r) => other(r).id === id);
const stored = (x: string, y: string) => {
  const [opportunityAId, opportunityBId] = [x, y].sort();
  return db.match.findUnique({ where: { opportunityAId_opportunityBId: { opportunityAId, opportunityBId } } });
};
const mark = (userId: string | undefined, x: string, y: string, outreach: unknown) =>
  api("/api/matches", { method: "PATCH", userId, body: { opportunityAId: x, opportunityBId: y, outreach } });

beforeAll(async () => {
  await requireServer();
  await signAs(A);
  await signAs(B);
  want = await createOpp(A, { title: unique("outreach-want"), category: "BUYER", requirements: word, visibility: "SHARED" });
  related = await createOpp(A, { title: unique("outreach-related"), category: "SELLER", offer: `${word} in good condition`, visibility: "SHARED" });
  // Same category, currency and status as `related` — score 50 on those alone — but nothing the request asks for.
  unrelated = await createOpp(A, { title: unique("outreach-unrelated"), category: "SELLER", offer: "Refrigerated 3PL warehousing across Riyadh", visibility: "SHARED" });
  privateOfB = await createOpp(B, { title: unique("outreach-private"), category: "SELLER", offer: `${word} private stock`, visibility: "PRIVATE" });
  dismissed = await createOpp(A, { title: unique("outreach-dismissed"), category: "SELLER", offer: `${word} second unit`, visibility: "SHARED" });
});

afterAll(async () => {
  const report = await cleanupTracker(tracker);
  expect(report.failures).toEqual([]);
});

describe("suggestion gate (D72)", () => {
  it("a related pair is suggested; an unrelated one that still scores 50 is not", async () => {
    const { rows } = await scoped(A);
    expect(rowFor(rows, related.id)).toMatchObject({ status: "SUGGESTED", outreach: null, outreachAt: null });
    expect(rowFor(rows, related.id)!.score).toBeGreaterThanOrEqual(40);
    expect(rowFor(rows, unrelated.id)).toBeUndefined();
  });

  it("the stored rows follow the same rule", async () => {
    expect(await stored(want.id, related.id)).toMatchObject({ status: "SUGGESTED" });
    expect(await stored(want.id, unrelated.id)).toBeNull();
  });

  it("the computed queue never lists the unrelated pair", async () => {
    const res = await api("/api/matches", { userId: A });
    expect(res.status).toBe(200);
    const { matches } = await body<{ matches: Row[] }>(res);
    expect(matches.some((m) => [m.a.id, m.b.id].includes(unrelated.id) && [m.a.id, m.b.id].includes(want.id))).toBe(false);
  });
});

describe("PATCH /api/matches — outreach status (D72)", () => {
  it("401 without a session", async () => {
    expect((await mark(undefined, want.id, related.id, "SENT")).status).toBe(401);
    expect((await stored(want.id, related.id))?.outreach).toBeNull();
  });

  it("400 for a value outside SENT | INTERESTED | NOT_INTERESTED, and for a missing side", async () => {
    for (const bad of ["sent", "MAYBE", "", null, 1]) {
      const res = await mark(A, want.id, related.id, bad);
      expect(res.status).toBe(400);
    }
    expect((await api("/api/matches", { method: "PATCH", userId: A, body: { opportunityAId: want.id, outreach: "SENT" } })).status).toBe(400);
    expect((await stored(want.id, related.id))?.outreach).toBeNull();
  });

  it("404 for a pair with a side the caller cannot see, and for ids that do not exist", async () => {
    const res = await mark(A, want.id, privateOfB.id, "SENT");
    expect(res.status).toBe(404);
    expect(await res.text()).not.toContain(privateOfB.title);
    expect((await mark(A, want.id, "cmzzzzzzzzzzzzzzzzzzzzzzz", "SENT")).status).toBe(404);
    expect((await stored(want.id, privateOfB.id))?.outreach ?? null).toBeNull();
  });

  it("404 for a pair the caller sees but owns no side of", async () => {
    expect((await mark(B, want.id, related.id, "SENT")).status).toBe(404);
    expect((await stored(want.id, related.id))?.outreach).toBeNull();
  });

  it("404 for a pair that is not a match (no stored row, not a suggestion)", async () => {
    expect((await mark(A, want.id, unrelated.id, "SENT")).status).toBe(404);
    expect(await stored(want.id, unrelated.id)).toBeNull();
  });

  it("happy path: SENT is stored with its time, returned by the scoped GET, audited; the decision is untouched", async () => {
    const before = Date.now();
    const res = await mark(A, related.id, want.id, "SENT"); // either order
    expect(res.status).toBe(200);
    const { match } = await body<{ match: { id: string; status: string; outreach: string; outreachAt: string } }>(res);
    expect(match).toMatchObject({ status: "SUGGESTED", outreach: "SENT" });
    expect(Date.parse(match.outreachAt)).toBeGreaterThanOrEqual(before - 1000);
    const row = rowFor((await scoped(A)).rows, related.id)!;
    expect(row).toMatchObject({ status: "SUGGESTED", outreach: "SENT", outreachAt: match.outreachAt });
    // The other partner sees both SHARED sides, so sees the same status.
    expect(rowFor((await scoped(B)).rows, related.id)).toMatchObject({ outreach: "SENT" });
    const log = await db.auditLog.findFirst({ where: { action: "match.outreach", entityId: match.id }, orderBy: { createdAt: "desc" } });
    expect(log).toMatchObject({ userId: A, entity: "Match" });
    expect(JSON.parse(log!.meta)).toMatchObject({ outreach: "SENT" });
  });

  it("the answer can be changed: INTERESTED, NOT_INTERESTED, and back", async () => {
    for (const outreach of ["INTERESTED", "NOT_INTERESTED", "INTERESTED"]) {
      expect((await mark(A, want.id, related.id, outreach)).status).toBe(200);
      expect(rowFor((await scoped(A)).rows, related.id)).toMatchObject({ outreach });
    }
    // Nothing is deleted or decided by an answer.
    expect(await stored(want.id, related.id)).toMatchObject({ status: "SUGGESTED", outreach: "INTERESTED" });
  });

  it("a late SENT (a stale card in another tab) never replaces an answer or its date", async () => {
    const answered = await stored(want.id, related.id);
    const res = await mark(A, want.id, related.id, "SENT");
    expect(res.status).toBe(200);
    expect((await body<{ match: { outreach: string } }>(res)).match.outreach).toBe("INTERESTED");
    const after = await stored(want.id, related.id);
    expect(after).toMatchObject({ outreach: "INTERESTED" });
    expect(after!.outreachAt).toEqual(answered!.outreachAt);
  });

  it("the status survives a recompute that re-inserts the suggestion with a new score", async () => {
    const scoreBefore = (await stored(want.id, related.id))!.score;
    for (const id of [want.id, related.id]) {
      const res = await api(`/api/opportunities/${id}`, { method: "PATCH", userId: A, body: { location: "Riyadh" } });
      expect(res.status).toBe(200);
    }
    const row = await stored(want.id, related.id);
    expect(row!.score).toBeGreaterThan(scoreBefore);
    expect(row).toMatchObject({ status: "SUGGESTED", outreach: "INTERESTED" });
    expect(row!.outreachAt).not.toBeNull();
  });

  it("accepting keeps the status; the accepted row still carries it", async () => {
    const res = await api("/api/matches", { method: "POST", userId: A, body: { opportunityAId: want.id, opportunityBId: related.id, status: "ACCEPTED" } });
    expect(res.status).toBe(200);
    expect(rowFor((await scoped(A)).rows, related.id)).toMatchObject({ status: "ACCEPTED", outreach: "INTERESTED" });
    expect((await mark(A, want.id, related.id, "NOT_INTERESTED")).status).toBe(200);
    expect(await stored(want.id, related.id)).toMatchObject({ status: "ACCEPTED", outreach: "NOT_INTERESTED" });
  });

  it("a dismissed pair is not a match any more: 404, nothing written", async () => {
    const res = await api("/api/matches", { method: "POST", userId: A, body: { opportunityAId: want.id, opportunityBId: dismissed.id, status: "DISMISSED" } });
    expect(res.status).toBe(200);
    expect((await mark(A, want.id, dismissed.id, "SENT")).status).toBe(404);
    expect(await stored(want.id, dismissed.id)).toMatchObject({ status: "DISMISSED", outreach: null });
  });

  it("a partner's private side stays invisible to the other partner, status included", async () => {
    // B owns the private offer and sees A's SHARED request: B may record the outreach.
    expect(rowFor((await scoped(B)).rows, privateOfB.id)).toMatchObject({ status: "SUGGESTED", outreach: null });
    expect((await mark(B, want.id, privateOfB.id, "INTERESTED")).status).toBe(200);
    expect(rowFor((await scoped(B)).rows, privateOfB.id)).toMatchObject({ outreach: "INTERESTED" });
    // A owns the request, but never learns the private offer exists.
    const forA = await scoped(A);
    expect(rowFor(forA.rows, privateOfB.id)).toBeUndefined();
    expect(forA.text).not.toContain(privateOfB.id);
    expect(forA.text).not.toContain(privateOfB.title);
    expect((await mark(A, want.id, privateOfB.id, "NOT_INTERESTED")).status).toBe(404);
    expect((await stored(want.id, privateOfB.id))?.outreach).toBe("INTERESTED");
    expect((await scoped(A, privateOfB.id)).rows).toEqual([]);
  });
});
