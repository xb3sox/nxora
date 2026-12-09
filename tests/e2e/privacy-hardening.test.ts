/**
 * Privacy hardening (D49): the audit trail, evidence, contact merge, deal
 * ledger and match decisions never confirm or reveal records the caller
 * cannot see. A = IBRAHEM, B = BASEM.
 */
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import {
  BASEM, IBRAHEM, api, body, cleanupTracker, newTracker, requireServer, signAs, unique,
  type ContactRecord, type DealRecord, type OpportunityRecord, type Tracker,
} from "./helpers";

const tracker: Tracker = newTracker();
const evidenceIds: string[] = [];
const GHOST = "cmzzzzzzzzzzzzzzzzzzzzzzz";

async function contact(userId: string, visibility: string): Promise<ContactRecord> {
  const res = await api("/api/contacts", { method: "POST", userId, body: { name: unique("hardening-contact"), visibility } });
  expect(res.status).toBe(201);
  const { contact: c } = await body<{ contact: ContactRecord }>(res);
  tracker.contacts.push({ id: c.id, owner: userId });
  return c;
}
async function opp(userId: string, category: string, visibility: string): Promise<OpportunityRecord> {
  const res = await api("/api/opportunities", {
    method: "POST", userId, body: { title: unique("hardening-opp"), category, location: "Riyadh", visibility },
  });
  expect(res.status).toBe(201);
  const { opportunity } = await body<{ opportunity: OpportunityRecord }>(res);
  tracker.opportunities.push({ id: opportunity.id, owner: userId });
  return opportunity;
}

let aContact!: ContactRecord;
let bPrivateContact!: ContactRecord;

beforeAll(async () => {
  await requireServer();
  await signAs(IBRAHEM);
  await signAs(BASEM);
  aContact = await contact(IBRAHEM, "PRIVATE");
  bPrivateContact = await contact(BASEM, "PRIVATE");
});

afterAll(async () => {
  for (const id of evidenceIds) await api(`/api/evidence/${id}`, { method: "DELETE", userId: IBRAHEM });
  await cleanupTracker(tracker);
});

describe("audit trail", () => {
  it("shows the other partner's rows without record ids or meta", async () => {
    const res = await api("/api/audit?limit=100", { userId: IBRAHEM });
    expect(res.status).toBe(200);
    const { entries } = await body<{ entries: Array<{ userId: string; entityId: string | null; meta: Record<string, unknown> }> }>(res);
    const theirs = entries.filter((e) => e.userId === BASEM);
    expect(theirs.length).toBeGreaterThan(0); // B just created a contact
    for (const e of theirs) {
      expect(e.entityId).toBeNull();
      expect(e.meta).toEqual({});
    }
    expect(JSON.stringify(entries)).not.toContain(bPrivateContact.id);
    // The reader's own rows keep their record ids.
    expect(entries.some((e) => e.userId === IBRAHEM && e.entityId === aContact.id)).toBe(true);
  });
});

describe("existence is not confirmed for records you cannot see", () => {
  it("contact merge: a foreign private id answers exactly like a missing id", async () => {
    const foreign = await api("/api/contacts/merge", { method: "POST", userId: IBRAHEM, body: { primaryId: aContact.id, secondaryId: bPrivateContact.id } });
    const ghost = await api("/api/contacts/merge", { method: "POST", userId: IBRAHEM, body: { primaryId: aContact.id, secondaryId: GHOST } });
    expect(foreign.status).toBe(404);
    expect(ghost.status).toBe(404);
    expect(await foreign.text()).toBe(await ghost.text());
  });

  it("commission agreements: a non-participant gets 404 on PUT", async () => {
    const created = await body<{ deal: DealRecord }>(
      await api("/api/deals", { method: "POST", userId: BASEM, body: { title: unique("hardening-deal"), value: "100", currency: "SAR" } }),
    );
    tracker.deals.push({ id: created.deal.id, owner: BASEM });
    const put = (id: string) => api(`/api/deals/${id}/ledger`, { method: "PUT", userId: IBRAHEM, body: { splits: [{ userId: IBRAHEM, percent: 10 }] } });
    const foreign = await put(created.deal.id);
    const ghost = await put(GHOST);
    expect(foreign.status).toBe(404);
    expect(ghost.status).toBe(404);
    expect(await foreign.text()).toBe(await ghost.text());
  });
});

describe("evidence on a contact", () => {
  it("is verifiable by its owner, hidden from the other partner, and clears its stamp when unverified", async () => {
    const made = await api("/api/evidence", { method: "POST", userId: IBRAHEM, body: { subjectType: "CONTACT", subjectId: aContact.id, content: "E2E hardening evidence" } });
    expect(made.status).toBe(201);
    const { evidence } = await body<{ evidence: { id: string } }>(made);
    evidenceIds.push(evidence.id);

    const verified = await api(`/api/evidence/${evidence.id}`, { method: "PATCH", userId: IBRAHEM, body: { status: "VERIFIED" } });
    expect(verified.status).toBe(200);
    expect((await body<{ evidence: { verifiedAt: string | null } }>(verified)).evidence.verifiedAt).not.toBeNull();

    // The other partner cannot see the private contact: both verbs answer 404.
    expect((await api(`/api/evidence/${evidence.id}`, { method: "PATCH", userId: BASEM, body: { status: "DISPUTED" } })).status).toBe(404);
    expect((await api(`/api/evidence/${evidence.id}`, { method: "DELETE", userId: BASEM })).status).toBe(404);

    const reset = await api(`/api/evidence/${evidence.id}`, { method: "PATCH", userId: IBRAHEM, body: { status: "UNVERIFIED" } });
    const after = (await body<{ evidence: { verifiedAt: string | null; reviewerId: string | null } }>(reset)).evidence;
    expect(after.verifiedAt).toBeNull();
    expect(after.reviewerId).toBeNull();
  });
});

describe("match decisions", () => {
  it("need the caller to own one side", async () => {
    const b1 = await opp(BASEM, "BUYER", "SHARED");
    const b2 = await opp(BASEM, "SELLER", "SHARED");
    const res = await api("/api/matches", { method: "POST", userId: IBRAHEM, body: { opportunityAId: b1.id, opportunityBId: b2.id, status: "ACCEPTED" } });
    expect(res.status).toBe(404);
    const still = await body<{ opportunity: OpportunityRecord }>(await api(`/api/opportunities/${b1.id}`, { userId: BASEM }));
    expect(still.opportunity.status).toBe("OPEN");
  });

  it("never overwrite a status that is past OPEN", async () => {
    const mine = await opp(IBRAHEM, "BUYER", "PRIVATE");
    const theirs = await opp(BASEM, "SELLER", "SHARED");
    expect((await api(`/api/opportunities/${mine.id}`, { method: "PATCH", userId: IBRAHEM, body: { status: "WON" } })).status).toBe(200);
    const res = await api("/api/matches", { method: "POST", userId: IBRAHEM, body: { opportunityAId: mine.id, opportunityBId: theirs.id, status: "ACCEPTED" } });
    expect(res.status).toBe(200);
    const after = await body<{ opportunity: OpportunityRecord }>(await api(`/api/opportunities/${mine.id}`, { userId: IBRAHEM }));
    expect(after.opportunity.status).toBe("WON");
  });
});
