/**
 * Introductions (D59) — an introduction request may only name an opportunity
 * the requester can see. An opportunity that is private to the other partner
 * and one that does not exist get the same 400, so the id is never confirmed.
 * Every case runs in both directions (A = IBRAHEM, B = BASEM).
 *
 * The relationship edge an introduction needs has no public write route, so
 * it is created in the database directly: this suite runs on the same
 * checkout as the server (the default for local and CI runs).
 */
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { db } from "@/lib/db";
import {
  BASEM, IBRAHEM, api, body, cleanupTracker, newTracker, requireServer, signAs, unique,
  type ContactRecord, type OpportunityRecord, type Tracker,
} from "./helpers";

const tracker: Tracker = newTracker();
const GHOST = "cmzzzzzzzzzzzzzzzzzzzzzzz";
const REFUSED = { error: "Invalid related record" };

type Intro = { id: string; fromUserId: string; opportunityId: string | null; status: string; message: string | null };
type Side = { user: string; target: ContactRecord; via: ContactRecord; privateOpp: OpportunityRecord; sharedOpp: OpportunityRecord };

async function contact(userId: string): Promise<ContactRecord> {
  const res = await api("/api/contacts", { method: "POST", userId, body: { name: unique("intro-contact"), visibility: "PRIVATE" } });
  expect(res.status).toBe(201);
  const { contact: c } = await body<{ contact: ContactRecord }>(res);
  tracker.contacts.push({ id: c.id, owner: userId });
  return c;
}
async function opp(userId: string, visibility: string): Promise<OpportunityRecord> {
  const res = await api("/api/opportunities", {
    method: "POST", userId, body: { title: unique("intro-opp"), category: "OTHER", visibility },
  });
  expect(res.status).toBe(201);
  const { opportunity } = await body<{ opportunity: OpportunityRecord }>(res);
  tracker.opportunities.push({ id: opportunity.id, owner: userId });
  return opportunity;
}
async function side(user: string): Promise<Side> {
  const [target, via] = [await contact(user), await contact(user)];
  await db.relationship.create({ data: { fromContactId: via.id, toContactId: target.id, ownerUserId: user, strength: 5 } });
  return { user, target, via, privateOpp: await opp(user, "PRIVATE"), sharedOpp: await opp(user, "SHARED") };
}
const request = (s: Side, extra: Record<string, unknown> = {}) =>
  api("/api/introductions", {
    method: "POST", userId: s.user, body: { targetContactId: s.target.id, viaContactId: s.via.id, ...extra },
  });
const list = async (userId: string): Promise<Intro[]> =>
  (await body<{ introductions: Intro[] }>(await api("/api/introductions", { userId }))).introductions;

let a!: Side;
let b!: Side;

beforeAll(async () => {
  await requireServer();
  await signAs(IBRAHEM);
  await signAs(BASEM);
  a = await side(IBRAHEM);
  b = await side(BASEM);
});

afterAll(async () => {
  // Contact DELETE removes its relationship edges and introductions.
  const report = await cleanupTracker(tracker);
  await db.$disconnect();
  expect(report.failures).toEqual([]);
});

describe("POST /api/introductions — the linked opportunity must be visible to the requester", () => {
  it.each([
    ["A names B's private opportunity", () => [a, b] as const],
    ["B names A's private opportunity", () => [b, a] as const],
  ])("%s: refused exactly like an id that does not exist, and nothing is stored", async (_name, pick) => {
    const [me, other] = pick();
    const before = (await list(me.user)).length;

    const hidden = await request(me, { opportunityId: other.privateOpp.id });
    const missing = await request(me, { opportunityId: GHOST });
    expect(hidden.status).toBe(400);
    expect(missing.status).toBe(400);
    expect(await body(hidden)).toEqual(REFUSED);
    expect(await body(missing)).toEqual(REFUSED);

    const after = await list(me.user);
    expect(after).toHaveLength(before);
    expect(after.some((i) => i.opportunityId === other.privateOpp.id)).toBe(false);
  });

  it.each([
    ["A", () => [a, b] as const],
    ["B", () => [b, a] as const],
  ])("%s may name an own opportunity or one the other partner shared", async (_name, pick) => {
    const [me, other] = pick();
    const own = await request(me, { opportunityId: me.privateOpp.id, message: "  please introduce us  " });
    expect(own.status).toBe(201);
    expect((await body<{ introduction: Intro }>(own)).introduction).toMatchObject({
      fromUserId: me.user, opportunityId: me.privateOpp.id, status: "REQUESTED", message: "please introduce us",
    });

    const shared = await request(me, { opportunityId: other.sharedOpp.id });
    expect(shared.status).toBe(201);
    expect((await body<{ introduction: Intro }>(shared)).introduction.opportunityId).toBe(other.sharedOpp.id);
  });

  it("no opportunity at all is still accepted (what the app sends)", async () => {
    for (const extra of [{}, { opportunityId: null }, { opportunityId: "" }]) {
      const res = await request(a, extra);
      expect(res.status, JSON.stringify(extra)).toBe(201);
      expect((await body<{ introduction: Intro }>(res)).introduction.opportunityId).toBeNull();
    }
  });

  it("an opportunity id that is not a string is refused the same way", async () => {
    for (const opportunityId of [42, { id: a.privateOpp.id }, [a.privateOpp.id], true]) {
      const res = await request(a, { opportunityId });
      expect(res.status, JSON.stringify(opportunityId)).toBe(400);
      expect(await body(res)).toEqual(REFUSED);
    }
  });
});

describe("introductions stay with the partner who requested them", () => {
  it("contacts the requester cannot see are refused, in both directions", async () => {
    for (const [me, other] of [[a, b], [b, a]] as const) {
      const res = await api("/api/introductions", {
        method: "POST", userId: me.user, body: { targetContactId: other.target.id, viaContactId: other.via.id },
      });
      expect(res.status).toBe(404);
    }
  });

  it("GET lists only the caller's own requests", async () => {
    const mine = await list(a.user);
    expect(mine.length).toBeGreaterThan(0);
    expect(mine.every((i) => i.fromUserId === a.user)).toBe(true);
    const theirs = await list(b.user);
    expect(theirs.every((i) => i.fromUserId === b.user)).toBe(true);
  });

  it("PATCH changes the status only: it cannot re-point the opportunity, and the other partner gets 404", async () => {
    const created = await request(a, { opportunityId: a.privateOpp.id });
    const { introduction } = await body<{ introduction: Intro }>(created);

    const foreign = await api("/api/introductions", { method: "PATCH", userId: b.user, body: { id: introduction.id, status: "MADE" } });
    expect(foreign.status).toBe(404);
    const ghost = await api("/api/introductions", { method: "PATCH", userId: a.user, body: { id: GHOST, status: "MADE" } });
    expect(ghost.status).toBe(404);
    expect(await body(ghost)).toEqual(await body(foreign));

    const res = await api("/api/introductions", {
      method: "PATCH", userId: a.user, body: { id: introduction.id, status: "MADE", opportunityId: b.privateOpp.id },
    });
    expect(res.status).toBe(200);
    expect((await body<{ introduction: Intro }>(res)).introduction).toMatchObject({ status: "MADE", opportunityId: a.privateOpp.id });

    const bad = await api("/api/introductions", { method: "PATCH", userId: a.user, body: { id: introduction.id, status: "SENT" } });
    expect(bad.status).toBe(400);
  });

  it("requires a session", async () => {
    expect((await api("/api/introductions")).status).toBe(401);
    expect((await api("/api/introductions", { method: "POST", body: { targetContactId: a.target.id, viaContactId: a.via.id } })).status).toBe(401);
    expect((await api("/api/introductions", { method: "PATCH", body: { id: GHOST, status: "MADE" } })).status).toBe(401);
  });
});
