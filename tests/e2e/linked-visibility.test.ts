/**
 * Linked-record visibility (D50): a contact or company a partner may not see
 * can neither be linked on write nor read back through a record that points
 * at it. Every case runs in both directions (owner → viewer swapped).
 *
 * Fixtures the public API cannot create or remove (a relationship edge, a
 * company row) go through the database directly, so this suite expects to run
 * on the same checkout as the server (the default for local and CI runs).
 */
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { db } from "@/lib/db";
import {
  BASE, BASEM, IBRAHEM, api, body, cleanupTracker, newTracker, requireServer, signAs, unique,
  type ContactRecord, type OpportunityRecord, type Tracker,
} from "./helpers";

const tracker: Tracker = newTracker();
const inboxIds: Array<{ id: string; owner: string }> = [];
const companyIds: string[] = [];
const GHOST = "cmzzzzzzzzzzzzzzzzzzzzzzz";

type Linked = { id: string; name: string; company?: { id: string; name: string } | null } | null;
type WithContact = { id: string; contact: Linked };

async function contact(userId: string, extra: Record<string, unknown>): Promise<ContactRecord> {
  const res = await api("/api/contacts", { method: "POST", userId, body: { name: unique("linked-contact"), ...extra } });
  expect(res.status).toBe(201);
  const { contact: c } = await body<{ contact: ContactRecord }>(res);
  tracker.contacts.push({ id: c.id, owner: userId });
  return c;
}
async function company(userId: string, visibility: string): Promise<{ id: string; name: string }> {
  const res = await api("/api/companies", { method: "POST", userId, body: { name: unique("linked-company"), visibility } });
  expect(res.status).toBe(201);
  const { company: c } = await body<{ company: { id: string; name: string } }>(res);
  companyIds.push(c.id);
  return c;
}
async function opp(userId: string, extra: Record<string, unknown>): Promise<Response> {
  const res = await api("/api/opportunities", {
    method: "POST", userId, body: { title: unique("linked-opp"), category: "OTHER", visibility: "PRIVATE", ...extra },
  });
  if (res.status === 201) {
    const { opportunity } = await body<{ opportunity: OpportunityRecord }>(res.clone());
    tracker.opportunities.push({ id: opportunity.id, owner: userId });
  }
  return res;
}
async function capture(userId: string, extra: Record<string, unknown>): Promise<Response> {
  const res = await api("/api/inbox", { method: "POST", userId, body: { content: unique("linked-capture"), ...extra } });
  if (res.status === 201) inboxIds.push({ id: (await body<{ item: { id: string } }>(res.clone())).item.id, owner: userId });
  return res;
}
async function webhook(userId: string, extra: Record<string, unknown>): Promise<Response> {
  const { token } = await body<{ token: string }>(await api("/api/integrations/token", { userId }));
  const res = await fetch(`${BASE}/api/integrations/webhook`, {
    method: "POST",
    headers: { "content-type": "application/json", authorization: `Bearer ${token}` },
    body: JSON.stringify({ content: unique("linked-hook"), ...extra }),
  });
  if (res.status === 201) inboxIds.push({ id: (await body<{ item: { id: string } }>(res.clone())).item.id, owner: userId });
  return res;
}
const edge = (fromContactId: string, toContactId: string, ownerUserId: string) =>
  db.relationship.create({ data: { fromContactId, toContactId, ownerUserId, strength: 5 } });

beforeAll(async () => {
  await requireServer();
  await signAs(IBRAHEM);
  await signAs(BASEM);
});

afterAll(async () => {
  for (const i of inboxIds) await api(`/api/inbox/${i.id}`, { method: "DELETE", userId: i.owner });
  // Contact DELETE removes its relationship edges and introductions.
  const report = await cleanupTracker(tracker);
  await db.company.deleteMany({ where: { id: { in: companyIds } } });
  await db.$disconnect();
  expect(report.failures).toEqual([]);
});

describe.each([
  { dir: "A's records, B viewing", owner: IBRAHEM, viewer: BASEM },
  { dir: "B's records, A viewing", owner: BASEM, viewer: IBRAHEM },
])("$dir", ({ owner, viewer }) => {
  describe("write: a link to a record you cannot see is refused", () => {
    let foreignContact!: ContactRecord;
    let foreignCompany!: { id: string; name: string };

    beforeAll(async () => {
      foreignContact = await contact(owner, { visibility: "PRIVATE" });
      foreignCompany = await company(owner, "PRIVATE");
    });

    it("opportunity POST and PATCH with a foreign private contactId → 400", async () => {
      expect((await opp(viewer, { contactId: foreignContact.id })).status).toBe(400);
      expect((await opp(viewer, { contactId: GHOST })).status).toBe(400);

      const own = await body<{ opportunity: OpportunityRecord }>(await opp(viewer, {}));
      const patch = await api(`/api/opportunities/${own.opportunity.id}`, {
        method: "PATCH", userId: viewer, body: { contactId: foreignContact.id },
      });
      expect(patch.status).toBe(400);
      const after = await body<{ opportunity: OpportunityRecord }>(await api(`/api/opportunities/${own.opportunity.id}`, { userId: viewer }));
      expect(after.opportunity.contactId).toBeNull();
    });

    it("inbox capture and webhook with a foreign private contactId → 400", async () => {
      expect((await capture(viewer, { contactId: foreignContact.id })).status).toBe(400);
      expect((await webhook(viewer, { contactId: foreignContact.id })).status).toBe(400);
    });

    it("contact POST and PATCH with a foreign private companyId → 400", async () => {
      const post = await api("/api/contacts", { method: "POST", userId: viewer, body: { name: unique("linked-contact"), companyId: foreignCompany.id } });
      // Track a wrongly accepted record so a regression never leaves data behind.
      if (post.status === 201) tracker.contacts.push({ id: (await body<{ contact: ContactRecord }>(post.clone())).contact.id, owner: viewer });
      expect(post.status).toBe(400);

      const own = await contact(viewer, {});
      const patch = await api(`/api/contacts/${own.id}`, { method: "PATCH", userId: viewer, body: { companyId: foreignCompany.id } });
      expect(patch.status).toBe(400);
    });

    it("the owner can still link their own private records", async () => {
      expect((await opp(owner, { contactId: foreignContact.id })).status).toBe(201);
      expect((await capture(owner, { contactId: foreignContact.id })).status).toBe(201);
      expect((await webhook(owner, { contactId: foreignContact.id })).status).toBe(201);
      await contact(owner, { companyId: foreignCompany.id });
    });
  });

  describe("read: a contact un-shared after it was linked", () => {
    let shared!: ContactRecord;
    const sharedPhone = `055${String(Date.now()).slice(-7)}`;
    let viewerOpp!: OpportunityRecord;
    let captureId!: string;

    const detail = async () =>
      (await body<{ opportunity: WithContact }>(await api(`/api/opportunities/${viewerOpp.id}`, { userId: viewer }))).opportunity;
    const listed = async () =>
      (await body<{ opportunities: WithContact[] }>(await api("/api/opportunities", { userId: viewer }))).opportunities.find((o) => o.id === viewerOpp.id);
    const inboxItem = async () =>
      (await body<{ items: WithContact[] }>(await api("/api/inbox", { userId: viewer }))).items.find((i) => i.id === captureId);
    const dashboard = async () => {
      const text = await (await api("/api/dashboard", { userId: viewer })).text();
      const recent = (JSON.parse(text) as { recentCaptures: WithContact[] }).recentCaptures.find((i) => i.id === captureId);
      return { text, recent };
    };
    const intros = async () =>
      (await body<{ introductions: Array<{ via: { id: string }; target: { id: string } }> }>(await api("/api/introductions", { userId: viewer }))).introductions;

    beforeAll(async () => {
      shared = await contact(owner, { visibility: "SHARED", phone: sharedPhone });
      viewerOpp = (await body<{ opportunity: OpportunityRecord }>(await opp(viewer, { contactId: shared.id, priority: "URGENT" }))).opportunity;
      captureId = (await body<{ item: { id: string } }>(await capture(viewer, { contactId: shared.id }))).item.id;
      const target = await contact(viewer, {});
      await edge(shared.id, target.id, viewer);
      const intro = await api("/api/introductions", { method: "POST", userId: viewer, body: { targetContactId: target.id, viaContactId: shared.id } });
      expect(intro.status).toBe(201);
    });

    it("while shared, the link is returned everywhere", async () => {
      expect((await detail()).contact?.id).toBe(shared.id);
      expect((await listed())?.contact?.id).toBe(shared.id);
      expect((await inboxItem())?.contact?.id).toBe(shared.id);
      const dash = await dashboard();
      expect(dash.recent?.contact?.id).toBe(shared.id);
      expect(dash.text).toContain(shared.name);
      expect((await intros()).some((i) => i.via.id === shared.id)).toBe(true);
    });

    it("after the owner un-shares it, every payload carries contact: null and the introduction is hidden", async () => {
      const unshare = await api(`/api/contacts/${shared.id}`, { method: "PATCH", userId: owner, body: { visibility: "PRIVATE" } });
      expect(unshare.status).toBe(200);

      expect((await detail()).contact).toBeNull();
      const row = await listed();
      expect(row).toBeDefined();
      expect(row?.contact).toBeNull();
      const item = await inboxItem();
      expect(item).toBeDefined();
      expect(item?.contact).toBeNull();
      const dash = await dashboard();
      expect(dash.recent).toBeDefined();
      expect(dash.recent?.contact).toBeNull();
      expect(dash.text).not.toContain(shared.name);
      expect((await intros()).some((i) => i.via.id === shared.id)).toBe(false);

      const matches = await (await api(`/api/matches?opportunityId=${viewerOpp.id}`, { userId: viewer })).text();
      expect(matches).not.toContain(shared.name);
      expect(matches).not.toContain(sharedPhone); // GET /api/matches sends a visible contact's phone (D69)
    });

    it("an unchanged link still saves, and it cannot be re-pointed at another hidden contact", async () => {
      const title = unique("linked-opp-renamed");
      const same = await api(`/api/opportunities/${viewerOpp.id}`, {
        method: "PATCH", userId: viewer, body: { title, contactId: shared.id },
      });
      expect(same.status).toBe(200);
      const saved = await body<{ opportunity: OpportunityRecord }>(same);
      expect(saved.opportunity.title).toBe(title);
      expect(saved.opportunity.contactId).toBe(shared.id);

      const other = await contact(owner, { visibility: "PRIVATE" });
      const repoint = await api(`/api/opportunities/${viewerOpp.id}`, { method: "PATCH", userId: viewer, body: { contactId: other.id } });
      expect(repoint.status).toBe(400);
    });

    it("the owner still sees their own contact", async () => {
      const res = await api(`/api/contacts/${shared.id}`, { userId: owner });
      expect(res.status).toBe(200);
    });
  });

  describe("read: a private company behind a shared contact", () => {
    let hidden!: { id: string; name: string };
    let person!: ContactRecord;
    let target!: ContactRecord;
    let viewerOpp!: OpportunityRecord;

    beforeAll(async () => {
      hidden = await company(owner, "PRIVATE");
      person = await contact(owner, { visibility: "SHARED", companyId: hidden.id });
      target = await contact(viewer, {});
      await edge(person.id, target.id, viewer);
      viewerOpp = (await body<{ opportunity: OpportunityRecord }>(await opp(viewer, { contactId: person.id }))).opportunity;
    });

    it("contacts list and contact detail return the contact without the company", async () => {
      const listText = await (await api("/api/contacts", { userId: viewer })).text();
      const row = (JSON.parse(listText) as { contacts: Array<{ id: string; company: unknown }> }).contacts.find((c) => c.id === person.id);
      expect(row).toBeDefined();
      expect(row?.company).toBeNull();
      expect(listText).not.toContain(hidden.name);

      const byCompany = await body<{ contacts: Array<{ id: string }> }>(
        await api(`/api/contacts?q=${encodeURIComponent(hidden.name)}`, { userId: viewer }),
      );
      expect(byCompany.contacts.some((c) => c.id === person.id)).toBe(false);

      const detailText = await (await api(`/api/contacts/${person.id}`, { userId: viewer })).text();
      expect((JSON.parse(detailText) as { contact: { company: unknown } }).contact.company).toBeNull();
      expect(detailText).not.toContain(hidden.name);
    });

    it("search finds the contact by name without the company, and nothing by the company's name", async () => {
      const byName = await (await api(`/api/search?q=${encodeURIComponent(person.name)}`, { userId: viewer })).text();
      const hit = (JSON.parse(byName) as { contacts: Array<{ id: string; company: unknown }> }).contacts.find((c) => c.id === person.id);
      expect(hit).toBeDefined();
      expect(hit?.company).toBeNull();
      expect(byName).not.toContain(hidden.name);

      const byCompany = await body<{ contacts: unknown[]; companies: unknown[] }>(
        await api(`/api/search?q=${encodeURIComponent(hidden.name)}`, { userId: viewer }),
      );
      expect(byCompany.contacts).toEqual([]);
      expect(byCompany.companies).toEqual([]);
    });

    it("opportunity list, detail and CSV export do not carry the company", async () => {
      const list = await (await api("/api/opportunities", { userId: viewer })).text();
      expect(list).toContain(person.name);
      expect(list).not.toContain(hidden.name);

      const res = await api("/api/opportunities/export", { userId: viewer });
      expect(res.status).toBe(200);
      const csv = await res.text();
      expect(csv).toContain(viewerOpp.title);
      expect(csv).toContain(person.name);
      expect(csv).not.toContain(hidden.name);
    });

    it("relationship paths and the contact's relationship edges do not carry the company", async () => {
      const text = await (await api(`/api/relationships/paths?targetContactId=${target.id}`, { userId: viewer })).text();
      const { paths } = JSON.parse(text) as { paths: Array<{ via: { id: string; company: unknown } }> };
      const via = paths.find((p) => p.via.id === person.id)?.via;
      expect(via).toBeDefined();
      expect(via?.company).toBeNull();
      expect(text).not.toContain(hidden.name);

      const detail = await (await api(`/api/contacts/${target.id}`, { userId: viewer })).text();
      expect(detail).toContain(person.name);
      expect(detail).not.toContain(hidden.name);
    });

    it("the owner still sees the company on their contact", async () => {
      const own = await body<{ contact: { company: { id: string } | null } }>(await api(`/api/contacts/${person.id}`, { userId: owner }));
      expect(own.contact.company?.id).toBe(hidden.id);
      const csv = await (await api("/api/search?q=" + encodeURIComponent(hidden.name), { userId: owner })).text();
      expect(csv).toContain(hidden.name);
    });
  });
});
