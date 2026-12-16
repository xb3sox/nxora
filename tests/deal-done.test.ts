/**
 * Unit tests — "Deal done" sheet rules (D72, src/lib/deal-done.ts): which
 * calls one save makes to the existing deal routes, and that a failure stops
 * the run with nothing retried.
 */
import { describe, expect, it } from "vitest";
import { BLANK_DEAL_DONE, dealDoneError, feeAlreadyRecorded, planDealDone, runDealDone, type DealDoneCall } from "@/lib/deal-done";

const form = { ...BLANK_DEAL_DONE, price: "58500", fee: "1500" };
const draft = { opportunityId: "opp-1", title: "Camry × ad", titleAr: "كامري × إعلان", counterparty: "Fahad", counterpartyAr: "", currency: "SAR" };
const base = { userId: "me", partnerId: "partner", currency: "SAR" };
const shape = (calls: DealDoneCall[], id = "D1") => calls.map((c) => `${c.step} ${c.method} ${c.path(id)}`);

describe("dealDoneError", () => {
  it("needs a fee above zero that the routes would accept", () => {
    expect(dealDoneError(form, true)).toBeNull();
    for (const fee of ["", "  ", "0", "-5", "abc", "12abc", "0.001", "99999999999"]) expect(dealDoneError({ ...form, fee }, true)).toBe("fee");
    expect(dealDoneError({ ...form, fee: " 1500.50 " }, true)).toBeNull();
  });

  it("the sale price is optional, and checked only when the deal is created here", () => {
    expect(dealDoneError({ ...form, price: "" }, true)).toBeNull();
    expect(dealDoneError({ ...form, price: "0" }, true)).toBeNull();
    expect(dealDoneError({ ...form, price: "x" }, true)).toBe("price");
    expect(dealDoneError({ ...form, price: "-1" }, true)).toBe("price");
    expect(dealDoneError({ ...form, price: "x" }, false)).toBeNull();
  });
});

describe("planDealDone", () => {
  it("from an accepted match: create, split 100% to me, EARNED, WON — no PAYMENT unless received", () => {
    const calls = planDealDone({ ...base, form, draft, hasAgreement: false });
    expect(shape(calls)).toEqual([
      "deal POST /api/deals",
      "split PUT /api/deals/D1/ledger",
      "earned POST /api/deals/D1/ledger",
      "won PATCH /api/deals/D1",
    ]);
    expect(calls[0].json).toEqual({ title: "Camry × ad", titleAr: "كامري × إعلان", counterparty: "Fahad", counterpartyAr: null, value: "58500", currency: "SAR", opportunityId: "opp-1" });
    expect(calls[1].json).toEqual({ splits: [{ userId: "me", percent: 100 }] });
    expect(calls[2].json).toEqual({ type: "EARNED", amount: "1500", currency: "SAR" });
    expect(calls[3].json).toEqual({ status: "WON" });
  });

  it("fee received: a PAYMENT for the same amount, after EARNED and before WON", () => {
    const calls = planDealDone({ ...base, form: { ...form, fee: " 1500.50 ", received: true }, draft, hasAgreement: false });
    expect(calls.map((c) => c.step)).toEqual(["deal", "split", "earned", "payment", "won"]);
    expect(calls[2].json).toEqual({ type: "EARNED", amount: "1500.50", currency: "SAR" });
    expect(calls[3].json).toEqual({ type: "PAYMENT", amount: "1500.50", currency: "SAR" });
  });

  it("split 50/50 with the partner; without a partner the fee is 100% mine", () => {
    const half = { ...form, split: "HALF" as const };
    expect(planDealDone({ ...base, form: half, draft, hasAgreement: false })[1].json).toEqual({ splits: [{ userId: "me", percent: 50 }, { userId: "partner", percent: 50 }] });
    expect(planDealDone({ ...base, partnerId: null, form: half, draft, hasAgreement: false })[1].json).toEqual({ splits: [{ userId: "me", percent: 100 }] });
  });

  it("an existing deal is not created again; an existing agreement is not replaced", () => {
    expect(planDealDone({ ...base, form, draft: null, hasAgreement: false }).map((c) => c.step)).toEqual(["split", "earned", "won"]);
    expect(planDealDone({ ...base, form: { ...form, split: "HALF" }, draft: null, hasAgreement: true }).map((c) => c.step)).toEqual(["earned", "won"]);
  });

  it("never plans a PAYOUT, an EXPECTED or an ADJUSTMENT", () => {
    for (const received of [true, false]) for (const hasAgreement of [true, false]) {
      const types = planDealDone({ ...base, form: { ...form, received }, draft: null, hasAgreement }).map((c) => c.json.type).filter(Boolean);
      expect(types.every((t) => t === "EARNED" || t === "PAYMENT")).toBe(true);
    }
  });
});

describe("runDealDone", () => {
  const calls = planDealDone({ ...base, form: { ...form, received: true }, draft, hasAgreement: false });

  it("runs every call in order with the created deal's id", async () => {
    const sent: string[] = [];
    const out = await runDealDone(calls, null, async (c) => { sent.push(`${c.method} ${c.path}`); return c.path === "/api/deals" ? { deal: { id: "D9" } } : {}; });
    expect(out).toMatchObject({ ok: true, dealId: "D9", error: null });
    expect(out.progress.every((p) => p.state === "done")).toBe(true);
    expect(sent).toEqual(["POST /api/deals", "PUT /api/deals/D9/ledger", "POST /api/deals/D9/ledger", "POST /api/deals/D9/ledger", "PATCH /api/deals/D9"]);
  });

  it("stops at the first failure: later steps are not sent and nothing is sent twice", async () => {
    const sent: string[] = [];
    const out = await runDealDone(calls, null, async (c) => {
      sent.push(`${c.method} ${c.path} ${String(c.json.type ?? "")}`.trim());
      if (c.json.type === "PAYMENT") throw new Error("Collection would exceed the earned commission pool");
      return c.path === "/api/deals" ? { deal: { id: "D9" } } : {};
    });
    expect(out.ok).toBe(false);
    expect(out.dealId).toBe("D9");
    expect(out.error).toBe("Collection would exceed the earned commission pool");
    expect(out.progress).toEqual([
      { step: "deal", state: "done" }, { step: "split", state: "done" }, { step: "earned", state: "done" },
      { step: "payment", state: "failed" }, { step: "won", state: "pending" },
    ]);
    expect(sent).toHaveLength(4);
    expect(new Set(sent).size).toBe(4);
  });

  it("a create that returns no deal stops the run before any money step", async () => {
    const sent: string[] = [];
    const out = await runDealDone(calls, null, async (c) => { sent.push(c.path); return {}; });
    expect(out).toMatchObject({ ok: false, dealId: null });
    expect(out.progress[0]).toEqual({ step: "deal", state: "failed" });
    expect(sent).toEqual(["/api/deals"]);
  });

  it("an existing deal's id is used as given", async () => {
    const existing = planDealDone({ ...base, form, draft: null, hasAgreement: true });
    const sent: string[] = [];
    const out = await runDealDone(existing, "D5", async (c) => { sent.push(c.path); return {}; });
    expect(out).toMatchObject({ ok: true, dealId: "D5" });
    expect(sent).toEqual(["/api/deals/D5/ledger", "/api/deals/D5"]);
  });
});

describe("feeAlreadyRecorded", () => {
  it("a ledger with an EARNED or PAYMENT entry already holds a fee; the sheet would record it twice", () => {
    expect(feeAlreadyRecorded([{ type: "EXPECTED" }, { type: "AGREEMENT" }, { type: "NOTE" }])).toBe(false);
    expect(feeAlreadyRecorded([])).toBe(false);
    expect(feeAlreadyRecorded(undefined)).toBe(false);
    expect(feeAlreadyRecorded([{ type: "EXPECTED" }, { type: "EARNED" }])).toBe(true);
    expect(feeAlreadyRecorded([{ type: "PAYMENT" }])).toBe(true);
  });
});
