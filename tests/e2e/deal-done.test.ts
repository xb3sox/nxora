/**
 * E2E — the "Deal done" sheet (D72) through the calls it makes: the plan of
 * src/lib/deal-done.ts, run against the EXISTING deal routes exactly as the
 * sheet runs it. No route was changed for it; this pins that the plan is one
 * those routes accept, and that a refused step stops the run with the earlier
 * steps recorded and nothing sent twice.
 *
 * A = IBRAHEM, B = BASEM. Deals with ledger history cannot be deleted (409 by
 * design, R3) and are kept.
 */
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { BLANK_DEAL_DONE, dealDoneError, planDealDone, runDealDone } from "@/lib/deal-done";
import {
  BASEM, IBRAHEM, api, body, cleanupTracker, newTracker, requireServer, signAs, unique,
  type CommissionState, type DealRecord, type OpportunityRecord, type Tracker,
} from "./helpers";

const A = IBRAHEM;
const B = BASEM;
const tracker: Tracker = newTracker();
let want: OpportunityRecord;

/** The sheet's own transport: one call, the response body back, an Error on a refusal. */
const sendAs = (userId: string, log: string[] = []) => async (c: { method: string; path: string; json: Record<string, unknown> }) => {
  log.push(`${c.method} ${c.path}${c.json.type ? ` ${String(c.json.type)}` : ""}`);
  const res = await api(c.path, { method: c.method, userId, body: c.json });
  const data = await body<{ error?: string }>(res);
  if (!res.ok) throw new Error(data.error ?? `HTTP ${res.status}`);
  return data;
};
const getDeal = async (id: string, userId = A) => {
  const res = await api(`/api/deals/${id}`, { userId });
  expect(res.status).toBe(200);
  return body<{ deal: DealRecord; commission: CommissionState }>(res);
};
const sum = (deal: DealRecord, type: string) => deal.ledger.filter((e) => e.type === type).reduce((s, e) => s + e.amountCents, 0);

beforeAll(async () => {
  await requireServer();
  await signAs(A);
  await signAs(B);
  const res = await api("/api/opportunities", { method: "POST", userId: A, body: { title: unique("dealdone-want"), category: "BUYER", requirements: "dealdone", visibility: "SHARED" } });
  expect(res.status).toBe(201);
  want = (await body<{ opportunity: OpportunityRecord }>(res)).opportunity;
  tracker.opportunities.push({ id: want.id, owner: A });
});

afterAll(async () => {
  const report = await cleanupTracker(tracker);
  expect(report.failures).toEqual([]);
});

describe("Deal done (D72) — the calls of one save", () => {
  it("from an accepted match, fee received, 100% mine: deal WON, fee earned and collected, no payout", async () => {
    const form = { ...BLANK_DEAL_DONE, price: "58500", fee: "1500.50", received: true };
    expect(dealDoneError(form, true)).toBeNull();
    const draft = { opportunityId: want.id, title: unique("dealdone-deal"), counterparty: "E2E seller", currency: "SAR" };
    const log: string[] = [];
    const out = await runDealDone(planDealDone({ form, draft, hasAgreement: false, userId: A, partnerId: B, currency: "SAR" }), null, sendAs(A, log));
    expect(out).toMatchObject({ ok: true, error: null });
    tracker.deals.push({ id: out.dealId!, owner: A });
    expect(log).toEqual([
      "POST /api/deals",
      `PUT /api/deals/${out.dealId}/ledger`,
      `POST /api/deals/${out.dealId}/ledger EARNED`,
      `POST /api/deals/${out.dealId}/ledger PAYMENT`,
      `PATCH /api/deals/${out.dealId}`,
    ]);

    const { deal, commission } = await getDeal(out.dealId!);
    expect(deal).toMatchObject({ status: "WON", valueCents: 5_850_000, currency: "SAR", opportunityId: want.id, ownerId: A });
    expect(deal.closedAt).not.toBeNull();
    expect(deal.agreements.map((a) => [a.userId, a.percent])).toEqual([[A, 100]]);
    // Integer minor units (R2): 1500.50 SAR = 150,050 halalas, once each.
    expect(sum(deal, "EARNED")).toBe(150_050);
    expect(sum(deal, "PAYMENT")).toBe(150_050);
    expect(deal.ledger.filter((e) => e.type === "EARNED")).toHaveLength(1);
    expect(deal.ledger.filter((e) => e.type === "PAYMENT")).toHaveLength(1);
    expect(deal.ledger.some((e) => e.type === "PAYOUT")).toBe(false);
    expect(deal.ledger.map((e) => e.type)).toEqual(["EXPECTED", "AGREEMENT", "EARNED", "PAYMENT"]);
    expect(commission).toMatchObject({ earnedPoolCents: 150_050, collectedCents: 150_050, paidOutCents: 0 });
  });

  it("fee not received, split 50/50: EARNED only, both partners in the agreement and able to see the deal", async () => {
    const form = { ...BLANK_DEAL_DONE, price: "", fee: "2000", split: "HALF" as const };
    const draft = { title: unique("dealdone-half"), currency: "SAR" };
    const out = await runDealDone(planDealDone({ form, draft, hasAgreement: false, userId: A, partnerId: B, currency: "SAR" }), null, sendAs(A));
    expect(out.ok).toBe(true);
    tracker.deals.push({ id: out.dealId!, owner: A });
    const { deal, commission } = await getDeal(out.dealId!, B);
    expect(deal.status).toBe("WON");
    expect(deal.agreements.map((a) => [a.userId, a.percent]).sort()).toEqual([[A, 50], [B, 50]].sort());
    expect(sum(deal, "EARNED")).toBe(200_000);
    expect(sum(deal, "PAYMENT")).toBe(0);
    expect(sum(deal, "PAYOUT")).toBe(0);
    expect(commission.collectedCents).toBe(0);
  });

  it("an existing deal with an agreement: the agreement is not replaced, the deal is not created again", async () => {
    const created = await api("/api/deals", { method: "POST", userId: A, body: { title: unique("dealdone-existing"), value: "10000" } });
    expect(created.status).toBe(201);
    const { deal: d } = await body<{ deal: DealRecord }>(created);
    tracker.deals.push({ id: d.id, owner: A });
    expect((await api(`/api/deals/${d.id}/ledger`, { method: "PUT", userId: A, body: { splits: [{ userId: A, percent: 70 }, { userId: B, percent: 30 }] } })).status).toBe(200);

    const log: string[] = [];
    const form = { ...BLANK_DEAL_DONE, fee: "900", received: true, split: "HALF" as const };
    const out = await runDealDone(planDealDone({ form, draft: null, hasAgreement: true, userId: A, partnerId: B, currency: "SAR" }), d.id, sendAs(A, log));
    expect(out).toMatchObject({ ok: true, dealId: d.id });
    expect(log).toEqual([`POST /api/deals/${d.id}/ledger EARNED`, `POST /api/deals/${d.id}/ledger PAYMENT`, `PATCH /api/deals/${d.id}`]);
    const { deal } = await getDeal(d.id);
    expect(deal.status).toBe("WON");
    expect(deal.agreements.map((a) => [a.userId, a.percent]).sort()).toEqual([[A, 70], [B, 30]].sort());
    expect(deal.ledger.filter((e) => e.type === "AGREEMENT")).toHaveLength(1);
    expect(sum(deal, "EARNED")).toBe(90_000);
    expect(sum(deal, "PAYMENT")).toBe(90_000);
  });

  it("a refused step stops the run: the earlier entry stays, later steps are not sent, nothing is sent twice", async () => {
    const created = await api("/api/deals", { method: "POST", userId: A, body: { title: unique("dealdone-stopped"), value: "5000" } });
    const { deal: d } = await body<{ deal: DealRecord }>(created);
    tracker.deals.push({ id: d.id, owner: A });
    expect((await api(`/api/deals/${d.id}/ledger`, { method: "PUT", userId: A, body: { splits: [{ userId: A, percent: 50 }, { userId: B, percent: 50 }] } })).status).toBe(200);

    // B participates (may append to the ledger) but is not the owner: the routes refuse B the status change.
    const log: string[] = [];
    const form = { ...BLANK_DEAL_DONE, fee: "300", received: true };
    const out = await runDealDone(planDealDone({ form, draft: null, hasAgreement: true, userId: B, partnerId: A, currency: "SAR" }), d.id, sendAs(B, log));
    expect(out.ok).toBe(false);
    expect(out.error).toBe("Only the deal owner can edit it");
    expect(out.progress).toEqual([{ step: "earned", state: "done" }, { step: "payment", state: "done" }, { step: "won", state: "failed" }]);
    expect(log).toHaveLength(3);
    const { deal } = await getDeal(d.id);
    expect(deal.status).toBe("ACTIVE");
    expect(deal.ledger.filter((e) => e.type === "EARNED").map((e) => e.amountCents)).toEqual([30_000]);
    expect(deal.ledger.filter((e) => e.type === "PAYMENT").map((e) => e.amountCents)).toEqual([30_000]);
  });

  it("the routes' own limits still answer: without an agreement the EARNED step is refused and nothing after it runs", async () => {
    const created = await api("/api/deals", { method: "POST", userId: A, body: { title: unique("dealdone-noagreement") } });
    const { deal: d } = await body<{ deal: DealRecord }>(created);
    tracker.deals.push({ id: d.id, owner: A });
    // A plan built as if an agreement existed (it does not): the ledger route's 409 is what stops it.
    const log: string[] = [];
    const out = await runDealDone(planDealDone({ form: { ...BLANK_DEAL_DONE, fee: "100", received: true }, draft: null, hasAgreement: true, userId: A, partnerId: B, currency: "SAR" }), d.id, sendAs(A, log));
    expect(out.ok).toBe(false);
    expect(out.error).toBe("Define a commission agreement before recording earned commissions");
    expect(out.progress).toEqual([{ step: "earned", state: "failed" }, { step: "payment", state: "pending" }, { step: "won", state: "pending" }]);
    expect(log).toHaveLength(1);
    const { deal } = await getDeal(d.id);
    expect(deal.status).toBe("ACTIVE");
    expect(deal.ledger).toEqual([]);
  });
});
