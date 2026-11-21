/**
 * E2E privacy boundaries — both directions between the two seeded partners.
 *
 * Verified against the actual route behavior (src/app/api/**):
 *  - PRIVATE records: owner only; the other partner gets 404 on detail and the
 *    record is absent from lists/search (404 = no existence disclosure).
 *  - SHARED records: visible to both partners; writes stay owner-only (403).
 *  - Opportunity sharing is a dedicated route: POST /api/opportunities/[id]/share
 *    { visibility: "SHARED" | "PRIVATE" }.
 *  - Private notes are masked for non-owners (field dropped from the JSON).
 *  - Auth: no session or a forged token -> 401; wrong access code -> 401.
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
  type ContactRecord,
  type OpportunityRecord,
  type Tracker,
} from "./helpers";

const tracker: Tracker = newTracker();
const SECRET_NOTES = "E2E owner-only private notes";

// Fixture names (searchable, unique per run, E2E-prefixed).
const nameAPrivate = unique("privacy-a-private-contact");
const nameAShared = unique("privacy-a-shared-contact");
const nameBPrivate = unique("privacy-b-private-contact");
const titleAPrivateOpp = unique("privacy-a-private-opp");
const titleAShareableOpp = unique("privacy-a-shareable-opp");
const titleBOpp = unique("privacy-b-private-opp");

// Fixtures created in beforeAll (definite assignment — set before any test).
let contactAPrivate!: ContactRecord;
let contactAShared!: ContactRecord;
let contactBPrivate!: ContactRecord;
let oppAPrivate!: OpportunityRecord;
let oppAShareable!: OpportunityRecord;
let oppBPrivate!: OpportunityRecord;

async function createContact(
  userId: string,
  payload: Record<string, unknown>
): Promise<ContactRecord> {
  const res = await api("/api/contacts", { method: "POST", userId, body: payload });
  expect(res.status).toBe(201);
  const data = await body<{ contact: ContactRecord }>(res);
  tracker.contacts.push({ id: data.contact.id, owner: userId });
  return data.contact;
}

async function createOpportunity(
  userId: string,
  payload: Record<string, unknown>
): Promise<OpportunityRecord> {
  const res = await api("/api/opportunities", { method: "POST", userId, body: payload });
  expect(res.status).toBe(201);
  const data = await body<{ opportunity: OpportunityRecord }>(res);
  tracker.opportunities.push({ id: data.opportunity.id, owner: userId });
  return data.opportunity;
}

beforeAll(async () => {
  await requireServer();
  // Sign in ONCE per partner for the whole suite (sign-in is rate limited
  // 10/5min/IP); every api() call reuses the memoized token.
  await signAs(IBRAHEM);
  await signAs(BASEM);

  contactAPrivate = await createContact(IBRAHEM, {
    name: nameAPrivate,
    city: "Riyadh",
    notes: SECRET_NOTES,
    visibility: "PRIVATE",
  });
  contactAShared = await createContact(IBRAHEM, {
    name: nameAShared,
    city: "Riyadh",
    notes: SECRET_NOTES,
    visibility: "SHARED",
  });
  oppAPrivate = await createOpportunity(IBRAHEM, {
    title: titleAPrivateOpp,
    category: "BUYER",
    location: "Riyadh",
    contactId: contactAPrivate.id,
    visibility: "PRIVATE",
  });
  // Starts PRIVATE; the share/unshare route test flips it both ways.
  oppAShareable = await createOpportunity(IBRAHEM, {
    title: titleAShareableOpp,
    category: "SELLER",
    location: "Riyadh",
    contactId: contactAShared.id,
    visibility: "PRIVATE",
  });

  contactBPrivate = await createContact(BASEM, {
    name: nameBPrivate,
    city: "Jeddah",
    visibility: "PRIVATE",
  });
  oppBPrivate = await createOpportunity(BASEM, {
    title: titleBOpp,
    category: "SELLER",
    location: "Jeddah",
    contactId: contactBPrivate.id,
    visibility: "PRIVATE",
  });
});

afterAll(async () => {
  const report = await cleanupTracker(tracker);
  console.log(
    `[privacy cleanup] deleted=${report.deleted.length} kept=${report.kept.length} failures=${report.failures.length}`
  );
  expect(report.failures).toEqual([]);
});

describe("privacy boundaries between partners", () => {
  it("owner sees own private records (positive control)", async () => {
    const list = await body<{ contacts: ContactRecord[] }>(
      await api("/api/contacts", { userId: IBRAHEM })
    );
    const ids = list.contacts.map((c) => c.id);
    expect(ids).toContain(contactAPrivate.id);
    expect(ids).toContain(contactAShared.id);

    const detail = await body<{ contact: ContactRecord }>(
      await api(`/api/contacts/${contactAPrivate.id}`, { userId: IBRAHEM })
    );
    expect(detail.contact.name).toBe(nameAPrivate);
    expect(detail.contact.notes).toBe(SECRET_NOTES);
  });

  it("partner B cannot see A's PRIVATE contact: absent from list, detail 404, absent from search", async () => {
    const list = await body<{ contacts: ContactRecord[] }>(
      await api("/api/contacts", { userId: BASEM })
    );
    expect(list.contacts.some((c) => c.id === contactAPrivate.id)).toBe(false);

    const detail = await api(`/api/contacts/${contactAPrivate.id}`, { userId: BASEM });
    expect(detail.status).toBe(404); // no existence disclosure for invisible records

    const search = await body<{ contacts: ContactRecord[] }>(
      await api(`/api/search?q=${encodeURIComponent(nameAPrivate)}`, { userId: BASEM })
    );
    expect(search.contacts.some((c) => c.id === contactAPrivate.id)).toBe(false);
  });

  it("partner B sees A's SHARED contact, but private notes are masked", async () => {
    const list = await body<{ contacts: ContactRecord[] }>(
      await api("/api/contacts", { userId: BASEM })
    );
    const shared = list.contacts.find((c) => c.id === contactAShared.id);
    expect(shared).toBeDefined();
    expect(shared?.name).toBe(nameAShared);
    // Non-owner view masks notes (the route drops the field entirely).
    expect(shared?.notes == null).toBe(true);

    const detail = await body<{ contact: ContactRecord }>(
      await api(`/api/contacts/${contactAShared.id}`, { userId: BASEM })
    );
    expect(detail.contact.id).toBe(contactAShared.id);
    expect(detail.contact.notes == null).toBe(true);

    // Positive control — the owner still sees the notes.
    const own = await body<{ contact: ContactRecord }>(
      await api(`/api/contacts/${contactAShared.id}`, { userId: IBRAHEM })
    );
    expect(own.contact.notes).toBe(SECRET_NOTES);

    // Visible but not owned: writes stay owner-only (403).
    const patch = await api(`/api/contacts/${contactAShared.id}`, {
      method: "PATCH",
      userId: BASEM,
      body: { name: unique("privacy-forbidden-rename") },
    });
    expect(patch.status).toBe(403);
  });

  it("share route: B sees A's opportunity only while it is shared (and can never write it)", async () => {
    // While PRIVATE: invisible to B.
    const before = await api(`/api/opportunities/${oppAShareable.id}`, { userId: BASEM });
    expect(before.status).toBe(404);

    // A shares it via the dedicated route.
    const share = await body<{ opportunity: OpportunityRecord }>(
      await api(`/api/opportunities/${oppAShareable.id}/share`, {
        method: "POST",
        userId: IBRAHEM,
        body: { visibility: "SHARED" },
      })
    );
    expect(share.opportunity.visibility).toBe("SHARED");

    // B now sees it in list and detail...
    const list = await body<{ opportunities: OpportunityRecord[] }>(
      await api("/api/opportunities", { userId: BASEM })
    );
    expect(list.opportunities.some((o) => o.id === oppAShareable.id)).toBe(true);
    const visible = await api(`/api/opportunities/${oppAShareable.id}`, { userId: BASEM });
    expect(visible.status).toBe(200);

    // ...but a SHARED record is still owner-only for writes (403, not 404 —
    // B can see it, so existence is not hidden, only authority is).
    const patch = await api(`/api/opportunities/${oppAShareable.id}`, {
      method: "PATCH",
      userId: BASEM,
      body: { title: unique("privacy-forbidden-opp-rename") },
    });
    expect(patch.status).toBe(403);
    const del = await api(`/api/opportunities/${oppAShareable.id}`, {
      method: "DELETE",
      userId: BASEM,
    });
    expect(del.status).toBe(403);

    // A unshares; B loses access again (404 + absent from list).
    const unshare = await body<{ opportunity: OpportunityRecord }>(
      await api(`/api/opportunities/${oppAShareable.id}/share`, {
        method: "POST",
        userId: IBRAHEM,
        body: { visibility: "PRIVATE" },
      })
    );
    expect(unshare.opportunity.visibility).toBe("PRIVATE");
    const after = await api(`/api/opportunities/${oppAShareable.id}`, { userId: BASEM });
    expect(after.status).toBe(404);
    const listAfter = await body<{ opportunities: OpportunityRecord[] }>(
      await api("/api/opportunities", { userId: BASEM })
    );
    expect(listAfter.opportunities.some((o) => o.id === oppAShareable.id)).toBe(false);
  });

  it("B cannot PATCH or DELETE A's PRIVATE opportunity (404 — no existence disclosure)", async () => {
    const patch = await api(`/api/opportunities/${oppAPrivate.id}`, {
      method: "PATCH",
      userId: BASEM,
      body: { title: unique("privacy-forbidden-opp-edit") },
    });
    expect(patch.status).toBe(404); // invisible -> 404 at the visibility check

    const del = await api(`/api/opportunities/${oppAPrivate.id}`, {
      method: "DELETE",
      userId: BASEM,
    });
    expect(del.status).toBe(404);

    // Integrity: A's record is untouched and still present.
    const still = await api(`/api/opportunities/${oppAPrivate.id}`, { userId: IBRAHEM });
    expect(still.status).toBe(200);
  });

  it("mirror: A cannot see B's PRIVATE contact (list, detail, search)", async () => {
    const list = await body<{ contacts: ContactRecord[] }>(
      await api("/api/contacts", { userId: IBRAHEM })
    );
    expect(list.contacts.some((c) => c.id === contactBPrivate.id)).toBe(false);

    const detail = await api(`/api/contacts/${contactBPrivate.id}`, { userId: IBRAHEM });
    expect(detail.status).toBe(404);

    const search = await body<{ contacts: ContactRecord[] }>(
      await api(`/api/search?q=${encodeURIComponent(nameBPrivate)}`, { userId: IBRAHEM })
    );
    expect(search.contacts.some((c) => c.id === contactBPrivate.id)).toBe(false);
  });

  it("mirror: A cannot PATCH or DELETE B's PRIVATE opportunity (404)", async () => {
    const patch = await api(`/api/opportunities/${oppBPrivate.id}`, {
      method: "PATCH",
      userId: IBRAHEM,
      body: { title: unique("privacy-forbidden-b-edit") },
    });
    expect(patch.status).toBe(404);

    const del = await api(`/api/opportunities/${oppBPrivate.id}`, {
      method: "DELETE",
      userId: IBRAHEM,
    });
    expect(del.status).toBe(404);
  });

  it("global search: A's private contact never surfaces for B; the shared record does", async () => {
    const privateHit = await body<{ contacts: ContactRecord[] }>(
      await api(`/api/search?q=${encodeURIComponent(nameAPrivate)}`, { userId: BASEM })
    );
    expect(privateHit.contacts.some((c) => c.id === contactAPrivate.id)).toBe(false);

    const sharedHit = await body<{ contacts: ContactRecord[] }>(
      await api(`/api/search?q=${encodeURIComponent(nameAShared)}`, { userId: BASEM })
    );
    expect(sharedHit.contacts.some((c) => c.id === contactAShared.id)).toBe(true);

    // The owner's own search still finds the private record (search works —
    // the negative result above is a visibility boundary, not a broken query).
    const ownHit = await body<{ contacts: ContactRecord[] }>(
      await api(`/api/search?q=${encodeURIComponent(nameAPrivate)}`, { userId: IBRAHEM })
    );
    expect(ownHit.contacts.some((c) => c.id === contactAPrivate.id)).toBe(true);
  });

  it("unauthenticated requests are rejected with 401", async () => {
    const list = await api("/api/contacts"); // no session at all
    expect(list.status).toBe(401);

    const create = await api("/api/contacts", {
      method: "POST",
      body: { name: unique("privacy-unauth") },
    });
    expect(create.status).toBe(401);

    const search = await api(`/api/search?q=${encodeURIComponent(nameAShared)}`);
    expect(search.status).toBe(401);

    // Well-formed but forged token (right shape, wrong signature).
    const forged = `v2.${IBRAHEM}.00000000-0000-0000-0000-000000000000.9999999999999.forged-signature`;
    const forgedRes = await api("/api/contacts", { token: forged });
    expect(forgedRes.status).toBe(401);
  });

  it("sign-in with a wrong access code is rejected with 401", async () => {
    const res = await api("/api/session", {
      method: "POST",
      body: { userId: IBRAHEM, code: "wrong-e2e-code" },
    });
    expect(res.status).toBe(401);
    const data = await body<{ error?: string }>(res);
    expect(data.error).toMatch(/access code/i);
  });
});
