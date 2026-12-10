/**
 * Match notifications (issue #36, D58): a new match at or above the threshold
 * is announced in the bell to each partner who owns one side and can see BOTH
 * opportunities — once, with both titles and the top reasons — never to a
 * partner who cannot see one of them (R1) or who owns neither (D49/D60). Every R1 case runs in both directions.
 *
 * The de-duplication check reads the AuditLog rows directly, so this suite
 * expects to run on the same checkout as the server (as linked-visibility).
 */
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { db } from "@/lib/db";
import {
  BASEM, IBRAHEM, api, body, cleanupTracker, newTracker, requireServer, signAs, unique,
  type OpportunityRecord, type Tracker,
} from "./helpers";

const tracker: Tracker = newTracker();

type Side = { id: string; title: string; titleAr: string | null; mine: boolean };
type Notice = { id: string; a: Side; b: Side; score: number; reasons: string[]; notifiedAt: string };

/** A buyer/seller pair built to clear the threshold on every criterion. */
const FIT = { currency: "SAR", location: "Riyadh", timeline: "Q1 2027", budget: "10000" };
async function opp(userId: string, category: "BUYER" | "SELLER", visibility: "PRIVATE" | "SHARED"): Promise<OpportunityRecord> {
  const tag = unique("notify");
  const res = await api("/api/opportunities", {
    method: "POST",
    userId,
    body: {
      title: tag, category, visibility, ...FIT,
      ...(category === "BUYER" ? { requirements: `refrigerated trucks ${tag}` } : { offer: `refrigerated trucks ${tag}` }),
    },
  });
  expect(res.status).toBe(201);
  const { opportunity } = await body<{ opportunity: OpportunityRecord }>(res);
  tracker.opportunities.push({ id: opportunity.id, owner: userId });
  return opportunity;
}
async function notices(userId: string): Promise<Notice[]> {
  const res = await api("/api/matches/notifications", { userId });
  expect(res.status).toBe(200);
  return (await body<{ notifications: Notice[] }>(res)).notifications;
}
const about = (list: Notice[], x: string, y: string) =>
  list.filter((n) => [n.a.id, n.b.id].sort().join("|") === [x, y].sort().join("|"));

beforeAll(async () => {
  await requireServer();
  await signAs(IBRAHEM);
  await signAs(BASEM);
});

afterAll(async () => {
  const report = await cleanupTracker(tracker);
  await db.$disconnect();
  expect(report.failures).toEqual([]);
});

describe("match notifications", () => {
  it("a shared match reaches both partners with both titles and the top reasons, once", async () => {
    const buyer = await opp(IBRAHEM, "BUYER", "SHARED");
    const seller = await opp(BASEM, "SELLER", "SHARED");
    for (const userId of [IBRAHEM, BASEM]) {
      const [n, ...extra] = about(await notices(userId), buyer.id, seller.id);
      expect(extra).toEqual([]);
      expect(n.score).toBeGreaterThanOrEqual(40);
      expect([n.a.title, n.b.title].sort()).toEqual([buyer.title, seller.title].sort());
      expect(n.reasons.length).toBeGreaterThan(0);
      expect(n.reasons.length).toBeLessThanOrEqual(2);
      // The caller's own side is marked so the bell opens it.
      expect([n.a, n.b].find((s) => s.mine)?.id).toBe(userId === IBRAHEM ? buyer.id : seller.id);
    }

    // Another recompute (an edit) never announces the same match twice.
    const res = await api(`/api/opportunities/${seller.id}`, { method: "PATCH", userId: BASEM, body: { description: "edited" } });
    expect(res.status).toBe(200);
    for (const userId of [IBRAHEM, BASEM]) expect(about(await notices(userId), buyer.id, seller.id)).toHaveLength(1);
    const key = [buyer.id, seller.id].sort().join("|");
    const rows = await db.auditLog.findMany({ where: { action: "match.notify", entityId: key } });
    expect(rows.map((r) => r.userId).sort()).toEqual([IBRAHEM, BASEM].sort());
  });

  it("a decision clears the notification", async () => {
    const buyer = await opp(IBRAHEM, "BUYER", "SHARED");
    const seller = await opp(IBRAHEM, "SELLER", "PRIVATE");
    expect(about(await notices(IBRAHEM), buyer.id, seller.id)).toHaveLength(1);
    const res = await api("/api/matches", {
      method: "POST", userId: IBRAHEM, body: { opportunityAId: buyer.id, opportunityBId: seller.id, status: "DISMISSED" },
    });
    expect(res.status).toBe(200);
    expect(about(await notices(IBRAHEM), buyer.id, seller.id)).toHaveLength(0);
  });

  for (const [owner, other] of [[IBRAHEM, BASEM], [BASEM, IBRAHEM]] as const) {
    const who = owner === IBRAHEM ? "Ibrahem" : "Basem";
    it(`D49/D60: a match between two of ${who}'s shared opportunities is announced to ${who} only`, async () => {
      const buyer = await opp(owner, "BUYER", "SHARED");
      const seller = await opp(owner, "SELLER", "SHARED");
      expect(about(await notices(owner), buyer.id, seller.id)).toHaveLength(1);
      // The other partner sees both records but owns neither: nothing to act on, no notice.
      expect(about(await notices(other), buyer.id, seller.id)).toEqual([]);
      const key = [buyer.id, seller.id].sort().join("|");
      const rows = await db.auditLog.findMany({ where: { action: "match.notify", entityId: key } });
      expect(rows.map((r) => r.userId)).toEqual([owner]);
    });

    it(`R1: ${who}'s private side is never announced to the other partner`, async () => {
      const hidden = await opp(owner, "BUYER", "PRIVATE");
      const shared = await opp(other, "SELLER", "SHARED");
      // The owner sees both sides and is told.
      expect(about(await notices(owner), hidden.id, shared.id)).toHaveLength(1);
      // The other partner gets nothing that names or points at the private side.
      const raw = JSON.stringify(await notices(other));
      expect(raw).not.toContain(hidden.id);
      expect(raw).not.toContain(hidden.title);
      const key = [hidden.id, shared.id].sort().join("|");
      expect(await db.auditLog.count({ where: { action: "match.notify", entityId: key, userId: other } })).toBe(0);
    });

    it(`R1: a notification ${who} already got disappears once a side turns private`, async () => {
      const mine = await opp(other, "BUYER", "SHARED");
      const theirs = await opp(owner, "SELLER", "SHARED");
      expect(about(await notices(other), mine.id, theirs.id)).toHaveLength(1);
      const res = await api(`/api/opportunities/${theirs.id}/share`, { method: "POST", userId: owner, body: { visibility: "PRIVATE" } });
      expect(res.status).toBe(200);
      const raw = JSON.stringify(await notices(other));
      expect(raw).not.toContain(theirs.id);
      expect(raw).not.toContain(theirs.title);
    });
  }
});
