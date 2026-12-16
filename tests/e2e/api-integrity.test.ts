/**
 * API integrity (D51) — the financial and validation rules the routes enforce:
 *
 *  #38 commission splits never total more than 100% and a refused request
 *      changes nothing;
 *  #39 a deal with real financial history cannot be deleted;
 *  #40 amounts beyond the Int columns are refused with 400, never 500;
 *  #41 bad request bodies answer 400 and stay out of the error buffer;
 *  #42 match decisions never overwrite a real pipeline status;
 *  #47 GET /api/matches shows suggestions without persisting anything.
 *
 * A = IBRAHEM, B = BASEM. Deals that end up with ledger history are kept by
 * design (the route refuses to delete them) — see cleanupTracker.
 *
 * The validation block (#41) runs as BASEM and the rest as IBRAHEM, and
 * statuses are read in one list call: the API allows 300 requests a minute
 * per user and the suites run in parallel.
 */
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import {
  BASE, BASEM, IBRAHEM, api, body, cleanupTracker, newTracker, requireServer, signAs, unique,
  type CommissionState, type ContactRecord, type DealRecord, type OpportunityRecord, type Tracker,
} from "./helpers";

const tracker: Tracker = newTracker();
const taskIds: Array<{ id: string; owner: string }> = [];
const GHOST = "cmzzzzzzzzzzzzzzzzzzzzzzz";
const TOO_LARGE = "Amount exceeds the maximum of 21,474,836.47";
/** The partner the validation block (#41) runs as. */
const V = BASEM;
let startedAt = 0;

/** Send a raw (possibly malformed) body with a real session. */
async function raw(pathname: string, text: string, method = "POST"): Promise<Response> {
  return fetch(`${BASE}${pathname}`, {
    method,
    headers: { "content-type": "application/json", "x-nexora-session": await signAs(V) },
    body: text,
  });
}
async function errorOf(res: Response): Promise<string> {
  return (await body<{ error: string }>(res)).error;
}
async function newDeal(extra: Record<string, unknown> = {}, owner = IBRAHEM): Promise<DealRecord> {
  const res = await api("/api/deals", { method: "POST", userId: owner, body: { title: unique("integrity-deal"), ...extra } });
  expect(res.status).toBe(201);
  const { deal } = await body<{ deal: DealRecord }>(res);
  tracker.deals.push({ id: deal.id, owner });
  return deal;
}
async function getDeal(id: string, owner = IBRAHEM): Promise<{ deal: DealRecord; commission: CommissionState }> {
  const res = await api(`/api/deals/${id}`, { userId: owner });
  expect(res.status).toBe(200);
  return body(res);
}
async function newOpp(extra: Record<string, unknown> = {}, owner = IBRAHEM): Promise<OpportunityRecord> {
  const res = await api("/api/opportunities", {
    method: "POST", userId: owner, body: { title: unique("integrity-opp"), category: "BUYER", ...extra },
  });
  expect(res.status).toBe(201);
  const { opportunity } = await body<{ opportunity: OpportunityRecord }>(res);
  tracker.opportunities.push({ id: opportunity.id, owner });
  return opportunity;
}
/** A complementary pair that scores above the suggestion threshold. */
async function newPair(): Promise<[OpportunityRecord, OpportunityRecord]> {
  const topic = unique("coldchain").toLowerCase();
  const shared = { currency: "SAR", location: "Riyadh", timeline: "Q1 2027" };
  const buyer = await newOpp({ ...shared, category: "BUYER", budget: "10000", requirements: `${topic} reefer trucks` });
  const seller = await newOpp({ ...shared, category: "SELLER", budget: "9500", offer: `${topic} reefer trucks` });
  return [buyer, seller];
}
/** Current pipeline status of each opportunity, in the order asked (one list call). */
async function statuses(...ids: string[]): Promise<string[]> {
  const res = await api("/api/opportunities?q=E2E-integrity-opp", { userId: IBRAHEM });
  expect(res.status).toBe(200);
  const { opportunities } = await body<{ opportunities: OpportunityRecord[] }>(res);
  return ids.map((id) => opportunities.find((o) => o.id === id)?.status ?? "missing");
}
async function decide(a: string, b: string, status: string): Promise<Response> {
  return api("/api/matches", { method: "POST", userId: IBRAHEM, body: { opportunityAId: a, opportunityBId: b, status } });
}
async function setStatus(id: string, status: string): Promise<void> {
  const res = await api(`/api/opportunities/${id}`, { method: "PATCH", userId: IBRAHEM, body: { status } });
  expect(res.status).toBe(200);
}

beforeAll(async () => {
  await requireServer();
  await signAs(IBRAHEM);
  await signAs(BASEM);
  startedAt = Date.now();
});

afterAll(async () => {
  for (const t of taskIds) await api(`/api/tasks/${t.id}`, { method: "DELETE", userId: t.owner });
  const report = await cleanupTracker(tracker);
  expect(report.failures).toEqual([]);
});

describe("#38 commission splits", () => {
  let deal!: DealRecord;
  const put = (splits: unknown) => api(`/api/deals/${deal.id}/ledger`, { method: "PUT", userId: IBRAHEM, body: { splits } });

  beforeAll(async () => {
    deal = await newDeal({ value: "100" });
  });

  it("two successive PUTs naming different partners replace the set: the total never passes 100", async () => {
    expect((await put([{ userId: IBRAHEM, percent: 100 }])).status).toBe(200);
    expect((await put([{ userId: BASEM, percent: 100 }])).status).toBe(200);
    const { deal: d } = await getDeal(deal.id);
    expect(d.agreements.map((a) => [a.userId, a.percent])).toEqual([[BASEM, 100]]);
    expect(d.agreements.reduce((s, a) => s + a.percent, 0)).toBeLessThanOrEqual(100);
    // The partner named in the split can see the deal they are owed a share of.
    expect((await api(`/api/deals/${deal.id}`, { userId: BASEM })).status).toBe(200);
  });

  it("after re-splitting, the settled amount never exceeds the basis", async () => {
    const post = (type: string, amount: string) =>
      api(`/api/deals/${deal.id}/ledger`, { method: "POST", userId: IBRAHEM, body: { type, amount } });
    expect((await post("EARNED", "100")).status).toBe(201);
    expect((await post("PAYMENT", "100")).status).toBe(201);
    expect((await put([{ userId: IBRAHEM, percent: 60 }, { userId: BASEM, percent: 40 }])).status).toBe(200);
    expect((await put([{ userId: IBRAHEM, percent: 70 }])).status).toBe(200);
    const { commission } = await getDeal(deal.id);
    const basis = commission.collectedCents + commission.adjustmentsCents;
    expect(basis).toBe(10_000);
    expect(commission.settledCents).toBe(7_000);
    expect(commission.settledCents).toBeLessThanOrEqual(basis);
  });

  it("a refused request changes nothing (validated before any write)", async () => {
    const before = await getDeal(deal.id);
    const refused: Array<[unknown, string]> = [
      [[{ userId: IBRAHEM, percent: 50 }, { userId: GHOST, percent: 50 }], "Invalid split partner"],
      [[{ userId: BASEM, percent: 10 }, { userId: IBRAHEM, percent: "abc" }], "Invalid percent"],
      [[{ userId: BASEM, percent: 10 }, { userId: IBRAHEM, percent: null }], "Invalid percent"],
      [[{ userId: IBRAHEM, percent: 50.5 }, { userId: BASEM, percent: 49.5 }], "Invalid percent"],
      [[{ userId: IBRAHEM, percent: 60 }, { userId: BASEM, percent: 41 }], "Commission percentages exceed 100%"],
      [[{ userId: IBRAHEM, percent: 30 }, { userId: IBRAHEM, percent: 30 }], "Duplicate split partner"],
      [[{ userId: IBRAHEM, percent: 30, basis: "vibes" }], "Invalid commission basis"],
      [[], "Splits required"],
      ["nope", "Splits required"],
    ];
    for (const [splits, message] of refused) {
      const res = await put(splits);
      expect(res.status, JSON.stringify(splits)).toBe(400);
      expect(await errorOf(res)).toBe(message);
    }
    const after = await getDeal(deal.id);
    expect(after.deal.agreements).toEqual(before.deal.agreements);
    expect(after.deal.ledger).toHaveLength(before.deal.ledger.length);
    expect(after.deal.participants).toHaveLength(before.deal.participants.length);
  });

  it("a ledger entry in another currency than the deal's is refused (400)", async () => {
    const res = await api(`/api/deals/${deal.id}/ledger`, {
      method: "POST", userId: IBRAHEM, body: { type: "PAYOUT", amount: "10", currency: "USD" },
    });
    expect(res.status).toBe(400);
    expect(await errorOf(res)).toBe("Ledger currency must match the deal currency");
    const same = await api(`/api/deals/${deal.id}/ledger`, {
      method: "POST", userId: IBRAHEM, body: { type: "NOTE", note: "same currency is fine", currency: "SAR" },
    });
    expect(same.status).toBe(201);
  });
});

describe("#39 deal deletion", () => {
  it("a value-0 deal with one money entry cannot be deleted and the entry survives", async () => {
    const deal = await newDeal();
    expect((await getDeal(deal.id)).deal.ledger).toHaveLength(0);
    // An ADJUSTMENT: since D70 a PAYOUT is refused on a deal that has earned nothing.
    const entry = await api(`/api/deals/${deal.id}/ledger`, { method: "POST", userId: IBRAHEM, body: { type: "ADJUSTMENT", amount: "25" } });
    expect(entry.status).toBe(201);
    const payout = await api(`/api/deals/${deal.id}/ledger`, { method: "POST", userId: IBRAHEM, body: { type: "PAYOUT", amount: "25" } });
    expect(payout.status).toBe(409);
    const del = await api(`/api/deals/${deal.id}`, { method: "DELETE", userId: IBRAHEM });
    expect(del.status).toBe(409);
    const { deal: d } = await getDeal(deal.id);
    expect(d.ledger.map((e) => [e.type, e.amountCents])).toEqual([["ADJUSTMENT", 2_500]]);
  });

  it("a deal with a commission agreement cannot be deleted", async () => {
    const deal = await newDeal();
    const put = await api(`/api/deals/${deal.id}/ledger`, {
      method: "PUT", userId: IBRAHEM, body: { splits: [{ userId: IBRAHEM, percent: 100 }] },
    });
    expect(put.status).toBe(200);
    expect((await api(`/api/deals/${deal.id}`, { method: "DELETE", userId: IBRAHEM })).status).toBe(409);
    expect((await getDeal(deal.id)).deal.agreements).toHaveLength(1);
  });

  it("a manual entry on a valued deal blocks deletion even when it is the second entry of the same type", async () => {
    const deal = await newDeal({ value: "500" });
    const extra = await api(`/api/deals/${deal.id}/ledger`, { method: "POST", userId: IBRAHEM, body: { type: "NOTE", note: "call notes" } });
    expect(extra.status).toBe(201);
    expect((await api(`/api/deals/${deal.id}`, { method: "DELETE", userId: IBRAHEM })).status).toBe(409);
  });

  it("a fresh draft deal still deletes (with or without the auto-created EXPECTED entry)", async () => {
    for (const extra of [{}, { value: "500" }]) {
      const deal = await newDeal(extra);
      expect((await api(`/api/deals/${deal.id}`, { method: "DELETE", userId: IBRAHEM })).status).toBe(200);
      expect((await api(`/api/deals/${deal.id}`, { userId: IBRAHEM })).status).toBe(404);
    }
  });
});

describe("#40 amounts beyond the 32-bit column", () => {
  it("a SAR 30,000,000 deal, budget and ledger entry answer 400, never 500", async () => {
    const deal = await api("/api/deals", { method: "POST", userId: IBRAHEM, body: { title: unique("integrity-big"), value: 30_000_000 } });
    expect(deal.status).toBe(400);
    expect(await errorOf(deal)).toBe(TOO_LARGE);

    const opp = await api("/api/opportunities", { method: "POST", userId: IBRAHEM, body: { title: unique("integrity-big"), budget: "30000000" } });
    expect(opp.status).toBe(400);
    expect(await errorOf(opp)).toBe(TOO_LARGE);

    const existing = await newOpp({ budget: "1000" });
    const patch = await api(`/api/opportunities/${existing.id}`, { method: "PATCH", userId: IBRAHEM, body: { budget: 30_000_000 } });
    expect(patch.status).toBe(400);
    expect(await errorOf(patch)).toBe(TOO_LARGE);

    const host = await newDeal();
    for (const amount of ["30000000", "-30000000"]) {
      const entry = await api(`/api/deals/${host.id}/ledger`, { method: "POST", userId: IBRAHEM, body: { type: "ADJUSTMENT", amount } });
      expect(entry.status).toBe(400);
      expect(await errorOf(entry)).toBe(TOO_LARGE);
    }
    expect((await getDeal(host.id)).deal.ledger).toHaveLength(0);
  });

  it("boundary: 21,474,836.47 saves exactly; one halala more is refused", async () => {
    const max = await newDeal({ value: "21474836.47" });
    expect(max.valueCents).toBe(2_147_483_647);
    const { deal } = await getDeal(max.id);
    expect(deal.ledger.map((e) => e.amountCents)).toEqual([2_147_483_647]);

    const over = await api("/api/deals", { method: "POST", userId: IBRAHEM, body: { title: unique("integrity-big"), value: "21474836.48" } });
    expect(over.status).toBe(400);

    const budget = await newOpp({ budget: 21_474_836.47 });
    expect(budget.budgetCents).toBe(2_147_483_647);
  });
});

describe("#41 invalid request bodies", () => {
  let opp!: OpportunityRecord;
  let contact!: ContactRecord;
  let deal!: DealRecord;
  let taskId = "";

  beforeAll(async () => {
    opp = await newOpp({ location: "Jeddah" }, V);
    const c = await api("/api/contacts", { method: "POST", userId: V, body: { name: unique("integrity-contact") } });
    contact = (await body<{ contact: ContactRecord }>(c)).contact;
    tracker.contacts.push({ id: contact.id, owner: V });
    deal = await newDeal({}, V);
    const t = await api("/api/tasks", { method: "POST", userId: V, body: { title: unique("integrity-task") } });
    taskId = (await body<{ task: { id: string } }>(t)).task.id;
    taskIds.push({ id: taskId, owner: V });
  });

  it("malformed JSON answers 400 on every mutating route, including ones that read the body themselves", async () => {
    const targets: Array<[string, string]> = [
      ["/api/contacts", "POST"],
      [`/api/contacts/${contact.id}`, "PATCH"],
      ["/api/companies", "POST"],
      ["/api/opportunities", "POST"],
      [`/api/opportunities/${opp.id}`, "PATCH"],
      ["/api/tasks", "POST"],
      [`/api/tasks/${taskId}`, "PATCH"],
      ["/api/deals", "POST"],
      [`/api/deals/${deal.id}`, "PATCH"],
      [`/api/deals/${deal.id}/ledger`, "POST"],
      [`/api/deals/${deal.id}/ledger`, "PUT"],
      ["/api/matches", "POST"],
      ["/api/evidence", "POST"], // not on the shared parser: handled once in handleError
      ["/api/introductions", "POST"],
    ];
    for (const [pathname, method] of targets) {
      const res = await raw(pathname, "{not json", method);
      expect(res.status, `${method} ${pathname}`).toBe(400);
      expect(await errorOf(res)).toBe("Invalid JSON body");
    }
    const empty = await raw("/api/contacts", "");
    expect(empty.status).toBe(400);
    expect(await errorOf(empty)).toBe("Invalid JSON body");
  });

  it("a body that is not an object answers 400", async () => {
    for (const text of ["null", "[]", '"hello"', "5"]) {
      const res = await raw("/api/opportunities", text);
      expect(res.status, text).toBe(400);
      expect(await errorOf(res)).toBe("Invalid request body");
    }
  });

  it("contacts: wrong types, empty name and unknown enum values are refused", async () => {
    const post = (b: unknown) => api("/api/contacts", { method: "POST", userId: V, body: b });
    const patch = (b: unknown) => api(`/api/contacts/${contact.id}`, { method: "PATCH", userId: V, body: b });
    const name = unique("integrity-contact");
    const cases: Array<[Promise<Response>, string]> = [
      [post({ name: 5 }), "Name is required"],
      [post({ name: "   " }), "Name is required"],
      [post({}), "Name is required"],
      [post({ name, visibility: "PUBLIC" }), "Invalid visibility"],
      [post({ name, language: "FR" }), "Invalid language"],
      [post({ name, email: { a: 1 } }), "Invalid request body"],
      [post({ name, tags: "vip" }), "Invalid request body"],
      [post({ name, companyId: GHOST }), "Invalid related record"],
      [patch({ name: "" }), "Name is required"],
      [patch({ name: null }), "Name is required"],
      [patch({ visibility: null }), "Invalid visibility"],
      [patch({ phone: 966500000000 }), "Invalid request body"],
    ];
    for (const [pending, message] of cases) {
      const res = await pending;
      expect(res.status, message).toBe(400);
      expect(await errorOf(res)).toBe(message);
    }
    const list = await body<{ contacts: ContactRecord[] }>(await api(`/api/contacts?q=${encodeURIComponent(name)}`, { userId: V }));
    expect(list.contacts).toHaveLength(0); // nothing was stored
  });

  it("opportunities: wrong types, empty title, bad enum and null status are refused and nothing is stored", async () => {
    const post = (b: unknown) => api("/api/opportunities", { method: "POST", userId: V, body: b });
    const patch = (b: unknown) => api(`/api/opportunities/${opp.id}`, { method: "PATCH", userId: V, body: b });
    const title = unique("integrity-opp");
    const cases: Array<[Promise<Response>, string]> = [
      [post({ title: 5 }), "Title is required"],
      [post({ title: "" }), "Title is required"],
      [post({ title, category: "BANANA" }), "Invalid category"],
      [post({ title, priority: "ASAP" }), "Invalid priority"],
      [post({ title, visibility: "PUBLIC" }), "Invalid visibility"],
      [post({ title, currency: "riyals" }), "Invalid currency"],
      [post({ title, budget: "a lot" }), "Invalid budget"],
      [post({ title, budget: -5 }), "Invalid budget"],
      [post({ title, budget: true }), "Invalid budget"],
      [post({ title, contactId: GHOST }), "Invalid related record"],
      [patch({ status: "BANANA" }), "Invalid status"],
      [patch({ status: null }), "Invalid status"],
      [patch({ title: "" }), "Title is required"],
      [patch({ title: null }), "Title is required"],
      [patch({ category: 7 }), "Invalid category"],
      [patch({ description: 42 }), "Invalid request body"],
      [patch({ currency: null }), "Invalid currency"],
    ];
    for (const [pending, message] of cases) {
      const res = await pending;
      expect(res.status, message).toBe(400);
      expect(await errorOf(res)).toBe(message);
    }
    const current = await body<{ opportunity: OpportunityRecord }>(await api(`/api/opportunities/${opp.id}`, { userId: V }));
    expect(current.opportunity).toMatchObject({ title: opp.title, status: "OPEN", category: "BUYER", currency: "SAR" });
  });

  it("tasks: bad date, unknown assignee, unknown related record and bad enums are refused", async () => {
    const post = (b: unknown) => api("/api/tasks", { method: "POST", userId: V, body: b });
    const patch = (b: unknown) => api(`/api/tasks/${taskId}`, { method: "PATCH", userId: V, body: b });
    const title = unique("integrity-task");
    const cases: Array<[Promise<Response>, string]> = [
      [post({ title: ["x"] }), "Title is required"],
      [post({ title, dueAt: "next tuesday-ish" }), "Invalid due date"],
      [post({ title, dueAt: 20261209 }), "Invalid due date"],
      [post({ title, assigneeId: GHOST }), "Invalid assignee"],
      [post({ title, priority: "ASAP" }), "Invalid priority"],
      [post({ title, relatedType: "OPPORTUNITY", relatedId: GHOST }), "Invalid related record"],
      [post({ title, relatedType: "PLANET", relatedId: opp.id }), "Invalid related record"],
      [post({ title, relatedId: opp.id }), "Invalid related record"],
      [patch({ status: "BANANA" }), "Invalid status"],
      [patch({ title: "" }), "Title is required"],
      [patch({ dueAt: "not a date" }), "Invalid due date"],
      [patch({ priority: null }), "Invalid priority"],
      [patch({ relatedType: "OPPORTUNITY", relatedId: GHOST }), "Invalid related record"],
    ];
    for (const [pending, message] of cases) {
      const res = await pending;
      expect(res.status, message).toBe(400);
      expect(await errorOf(res)).toBe(message);
    }
    const { tasks } = await body<{ tasks: Array<{ id: string; title: string }> }>(await api("/api/tasks", { userId: V }));
    expect(tasks.some((t) => t.title === title)).toBe(false);
  });

  it("deals: wrong types, empty title, bad status and unknown opportunity are refused", async () => {
    const post = (b: unknown) => api("/api/deals", { method: "POST", userId: V, body: b });
    const patch = (b: unknown) => api(`/api/deals/${deal.id}`, { method: "PATCH", userId: V, body: b });
    const ledger = (b: unknown) => api(`/api/deals/${deal.id}/ledger`, { method: "POST", userId: V, body: b });
    const title = unique("integrity-deal");
    const cases: Array<[Promise<Response>, string]> = [
      [post({ title: 5 }), "Title is required"],
      [post({ title: " " }), "Title is required"],
      [post({ title, value: "12abc" }), "Invalid value"],
      [post({ title, value: -1 }), "Invalid value"],
      [post({ title, currency: 5 }), "Invalid currency"],
      [post({ title, opportunityId: GHOST }), "Invalid opportunity reference"],
      [post({ title, opportunityId: 12 }), "Invalid opportunity reference"],
      [patch({ status: "BANANA" }), "Invalid status"],
      [patch({ status: null }), "Invalid status"],
      [patch({ title: "" }), "Title is required"],
      [ledger({ type: "GIFT", amount: "5" }), "Invalid ledger type"],
      [ledger({ amount: "5" }), "Invalid ledger type"],
      [ledger({ type: "PAYOUT", amount: "five" }), "Invalid amount"],
      [ledger({ type: "PAYOUT", amount: {} }), "Invalid amount"],
      [ledger({ type: "PAYOUT" }), "Amount required"],
    ];
    for (const [pending, message] of cases) {
      const res = await pending;
      expect(res.status, message).toBe(400);
      expect(await errorOf(res)).toBe(message);
    }
    const { deals } = await body<{ deals: DealRecord[] }>(await api("/api/deals", { userId: V }));
    expect(deals.some((d) => d.title === title)).toBe(false);
    expect((await getDeal(deal.id, V)).deal).toMatchObject({ title: deal.title, status: "ACTIVE" });
  });

  it("the payloads the app itself sends are still accepted", async () => {
    // Opportunity form: every field a string, blank budget and contact sent as null.
    const form = {
      title: unique("integrity-form"), category: "SELLER", description: "", requirements: "", offer: "pallets",
      budget: null, currency: "USD", location: "", timeline: "", priority: "HIGH", visibility: "PRIVATE", contactId: null,
    };
    const created = await api("/api/opportunities", { method: "POST", userId: V, body: form });
    expect(created.status).toBe(201);
    const { opportunity } = await body<{ opportunity: OpportunityRecord }>(created);
    tracker.opportunities.push({ id: opportunity.id, owner: V });
    expect(opportunity).toMatchObject({ category: "SELLER", budgetCents: null, currency: "USD", priority: "HIGH" });
    const edited = await api(`/api/opportunities/${opportunity.id}`, {
      method: "PATCH", userId: V, body: { ...form, budget: "1250.50", contactId: contact.id },
    });
    expect(edited.status).toBe(200);
    expect((await body<{ opportunity: OpportunityRecord }>(edited)).opportunity).toMatchObject({ budgetCents: 125_050, contactId: contact.id });

    // Contact form: blank strings for the optional fields, tags as an array.
    const person = { name: unique("integrity-form"), title: "", email: "", phone: "", city: "", companyId: "", notes: "", tags: ["vip"], visibility: "PRIVATE" };
    const c = await api("/api/contacts", { method: "POST", userId: V, body: person });
    expect(c.status).toBe(201);
    const made = (await body<{ contact: ContactRecord }>(c)).contact;
    tracker.contacts.push({ id: made.id, owner: V });
    expect((await api(`/api/contacts/${made.id}`, { method: "PATCH", userId: V, body: { ...person, city: "Riyadh" } })).status).toBe(200);

    // Task dialog: date-only due date, link to an opportunity; the editor clears it with nulls.
    const t = await api("/api/tasks", {
      method: "POST", userId: V,
      body: { title: unique("integrity-form"), dueAt: "2027-01-15", priority: "URGENT", relatedType: "OPPORTUNITY", relatedId: opp.id, assigneeId: IBRAHEM },
    });
    expect(t.status).toBe(201);
    const task = (await body<{ task: { id: string; assigneeId: string; relatedId: string | null } }>(t)).task;
    taskIds.push({ id: task.id, owner: V });
    expect(task).toMatchObject({ assigneeId: IBRAHEM, relatedId: opp.id });
    const cleared = await api(`/api/tasks/${task.id}`, {
      method: "PATCH", userId: V, body: { title: "E2E-renamed", priority: "LOW", dueAt: null, relatedType: null, relatedId: null },
    });
    expect(cleared.status).toBe(200);
    expect((await body<{ task: { relatedType: string | null; dueAt: string | null } }>(cleared)).task).toMatchObject({ relatedType: null, dueAt: null });

    // Deal dialog: blank optionals sent as null.
    const d = await newDeal({ titleAr: null, counterparty: null, counterpartyAr: null, value: null, currency: "SAR", opportunityId: null }, V);
    expect(d.valueCents).toBe(0);
    expect((await api(`/api/deals/${d.id}`, { method: "DELETE", userId: V })).status).toBe(200);
  });

  it("none of those 400s reached the Mission Control error buffer", async () => {
    const res = await api("/api/mission-control/errors", { userId: V });
    expect(res.status).toBe(200);
    const { events } = await body<{ events: Array<{ kind: string; path: string; createdAt: string }> }>(res);
    const watched = /^\/api\/(contacts|companies|opportunities|tasks|deals|matches|evidence|introductions)(\/|$)/;
    const fresh = events.filter((e) => new Date(e.createdAt).getTime() >= startedAt && watched.test(e.path));
    expect(fresh).toEqual([]);
  });
});

describe("#42 match decisions and pipeline status", () => {
  it("accept promotes OPEN to MATCHED; dismissing it returns both sides to OPEN", async () => {
    const [buyer, seller] = await newPair();
    expect((await decide(buyer.id, seller.id, "ACCEPTED")).status).toBe(200);
    expect(await statuses(buyer.id, seller.id)).toEqual(["MATCHED", "MATCHED"]);
    expect((await decide(seller.id, buyer.id, "DISMISSED")).status).toBe(200);
    expect(await statuses(buyer.id, seller.id)).toEqual(["OPEN", "OPEN"]);
  });

  it("accept leaves WON, LOST, NEGOTIATION and ARCHIVED untouched; a later dismiss does not touch them either", async () => {
    for (const stage of ["WON", "LOST", "NEGOTIATION", "ARCHIVED"]) {
      const [buyer, seller] = await newPair();
      await setStatus(buyer.id, stage);
      expect((await decide(buyer.id, seller.id, "ACCEPTED")).status).toBe(200);
      expect([stage, ...(await statuses(buyer.id, seller.id))]).toEqual([stage, stage, "MATCHED"]);
      expect((await decide(buyer.id, seller.id, "DISMISSED")).status).toBe(200);
      expect([stage, ...(await statuses(buyer.id, seller.id))]).toEqual([stage, stage, "OPEN"]);
    }
  });

  it("a side that keeps another accepted match stays MATCHED", async () => {
    const [buyer, seller] = await newPair();
    const second = await newOpp({ category: "SELLER", currency: "SAR", location: "Riyadh", timeline: "Q1 2027", budget: "9000" });
    expect((await decide(buyer.id, seller.id, "ACCEPTED")).status).toBe(200);
    expect((await decide(buyer.id, second.id, "ACCEPTED")).status).toBe(200);
    expect((await decide(buyer.id, seller.id, "DISMISSED")).status).toBe(200);
    expect(await statuses(buyer.id, seller.id, second.id)).toEqual(["MATCHED", "OPEN", "MATCHED"]);
    // Returning the last one to SUGGESTED releases both.
    expect((await decide(buyer.id, second.id, "SUGGESTED")).status).toBe(200);
    expect(await statuses(buyer.id, second.id)).toEqual(["OPEN", "OPEN"]);
  });

  it("dismissing a pair that was never accepted changes no status", async () => {
    const [buyer, seller] = await newPair();
    await setStatus(buyer.id, "MATCHED"); // set by its owner, not by a match
    expect((await decide(buyer.id, seller.id, "DISMISSED")).status).toBe(200);
    expect(await statuses(buyer.id, seller.id)).toEqual(["MATCHED", "OPEN"]);
  });
});

describe("#47 reading matches", () => {
  type Scoped = { matches: Array<{ a: { id: string }; b: { id: string }; score: number; status: string; reasons: unknown[] }> };
  const scoped = async (id: string) => body<Scoped>(await api(`/api/matches?opportunityId=${id}`, { userId: IBRAHEM }));
  const other = (m: Scoped["matches"][number], id: string) => (m.a.id === id ? m.b.id : m.a.id);

  it("the detail view lists an explained suggestion, then the accepted decision; a dismissed pair disappears", async () => {
    const [buyer, seller] = await newPair();
    const first = (await scoped(buyer.id)).matches.find((m) => other(m, buyer.id) === seller.id);
    expect(first).toBeDefined();
    expect(first?.status).toBe("SUGGESTED");
    expect(first?.score).toBeGreaterThanOrEqual(40);
    expect(first?.reasons.length).toBeGreaterThan(0);
    // Reading twice gives the same answer (nothing is recomputed into the database).
    expect((await scoped(buyer.id)).matches).toEqual((await scoped(buyer.id)).matches);

    await decide(buyer.id, seller.id, "ACCEPTED");
    const accepted = (await scoped(seller.id)).matches.find((m) => other(m, seller.id) === buyer.id);
    expect(accepted).toMatchObject({ status: "ACCEPTED", score: first?.score });
    expect(accepted?.reasons).toEqual(first?.reasons);

    await decide(buyer.id, seller.id, "DISMISSED");
    expect((await scoped(buyer.id)).matches.some((m) => other(m, buyer.id) === seller.id)).toBe(false);
  });

  it("an opportunity the caller cannot see yields an empty list, not an error", async () => {
    const res = await api("/api/opportunities", {
      method: "POST", userId: BASEM, body: { title: unique("integrity-private"), category: "SELLER", visibility: "PRIVATE" },
    });
    const hidden = (await body<{ opportunity: OpportunityRecord }>(res)).opportunity;
    tracker.opportunities.push({ id: hidden.id, owner: BASEM });
    expect((await scoped(hidden.id)).matches).toEqual([]);
    expect((await scoped(GHOST)).matches).toEqual([]);
  });
});
