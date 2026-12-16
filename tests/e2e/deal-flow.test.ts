/**
 * E2E commercial loop: opportunities -> match -> deal -> ledger/commission.
 *
 * Verified against the actual routes (src/app/api/deals/**, src/lib/money.ts):
 *  - POST /api/deals: { title, opportunityId?, counterparty?, value (major
 *    units), currency? } -> 201; creator becomes owner + LEAD participant at
 *    100%; value > 0 appends an EXPECTED ledger entry (minor units).
 *  - Commission split is PUT /api/deals/[id]/ledger { splits: [{ userId,
 *    percent, basis? }] } (owner-only, total <= 100) — it upserts
 *    CommissionAgreements and appends an AGREEMENT ledger row.
 *  - Entitlement math (GET /api/deals/[id] -> commission.perUser) is
 *    percentOf(basis, pct) === Math.floor(basis * pct / 100) — integer minor
 *    units, floored per partner (src/lib/money.ts).
 *  - EARNED entries require an existing agreement (409 first).
 *  - Ledger is append-only: no DELETE/PATCH handlers on the ledger route
 *    (405) and no per-entry route exists (404).
 *  - DELETE /api/deals/[id] is refused with 409 once the ledger has more than
 *    one entry (financial history) — "close it instead of deleting".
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
  type CommissionState,
  type ContactRecord,
  type DealRecord,
  type LedgerEntryRecord,
  type OpportunityRecord,
  type Tracker,
} from "./helpers";

const tracker: Tracker = newTracker();

// Fixture names (E2E-prefixed, unique per run).
const nameBuyer = unique("dealflow-buyer-contact");
const nameSeller = unique("dealflow-seller-contact");
const titleBuyerOpp = unique("dealflow-buyer-opp");
const titleSellerOpp = unique("dealflow-seller-opp");
const dealTitle = unique("dealflow-deal");
const counterparty = unique("dealflow-counterparty");

// Exact integer fixtures (all money in integer minor units):
// deal value 10,000.00 SAR = 1,000,000 halalas; split 60/40.
const DEAL_VALUE_CENTS = 1_000_000;
const SPLIT_A = 60;
const SPLIT_B = 40;
// Odd second collection: 1,234.57 SAR = 123,457 halalas -> collected 1,123,457,
// which does NOT divide by the split — pins the engine's floor rule.
const ODD_PAYMENT_CENTS = 123_457;
const COLLECTED_TOTAL_CENTS = DEAL_VALUE_CENTS + ODD_PAYMENT_CENTS; // 1,123,457

let contactBuyer!: ContactRecord;
let contactSeller!: ContactRecord;
let oppBuyer!: OpportunityRecord;
let oppSeller!: OpportunityRecord;
let deal!: DealRecord;

async function createContact(payload: Record<string, unknown>): Promise<ContactRecord> {
  const res = await api("/api/contacts", { method: "POST", userId: IBRAHEM, body: payload });
  expect(res.status).toBe(201);
  const data = await body<{ contact: ContactRecord }>(res);
  tracker.contacts.push({ id: data.contact.id, owner: IBRAHEM });
  return data.contact;
}

async function createOpportunity(payload: Record<string, unknown>): Promise<OpportunityRecord> {
  const res = await api("/api/opportunities", { method: "POST", userId: IBRAHEM, body: payload });
  expect(res.status).toBe(201);
  const data = await body<{ opportunity: OpportunityRecord }>(res);
  tracker.opportunities.push({ id: data.opportunity.id, owner: IBRAHEM });
  return data.opportunity;
}

async function appendLedger(
  payload: Record<string, unknown>,
  userId = IBRAHEM
): Promise<Response> {
  return api(`/api/deals/${deal.id}/ledger`, { method: "POST", userId, body: payload });
}

async function getDeal(): Promise<{ deal: DealRecord; commission: CommissionState }> {
  const res = await api(`/api/deals/${deal.id}`, { userId: IBRAHEM });
  expect(res.status).toBe(200);
  return body<{ deal: DealRecord; commission: CommissionState }>(res);
}

beforeAll(async () => {
  await requireServer();
  // Sign in ONCE as the deal owner for the whole suite (rate-limited endpoint).
  await signAs(IBRAHEM);

  contactBuyer = await createContact({ name: nameBuyer, city: "Riyadh" });
  contactSeller = await createContact({ name: nameSeller, city: "Riyadh" });

  // Two complementary opportunities: BUYER <-> SELLER, same currency,
  // overlapping location/timeline and requirements <-> offer keywords.
  oppBuyer = await createOpportunity({
    title: titleBuyerOpp,
    category: "BUYER",
    budget: "10000",
    currency: "SAR",
    location: "Riyadh",
    timeline: "Q1 2027",
    requirements: "bulk steel pipes delivery",
    contactId: contactBuyer.id,
    visibility: "PRIVATE",
  });
  oppSeller = await createOpportunity({
    title: titleSellerOpp,
    category: "SELLER",
    budget: "9500",
    currency: "SAR",
    location: "Riyadh",
    timeline: "Q1 2027",
    offer: "bulk steel pipes delivery",
    contactId: contactSeller.id,
    visibility: "PRIVATE",
  });

  const dealRes = await api("/api/deals", {
    method: "POST",
    userId: IBRAHEM,
    body: {
      title: dealTitle,
      opportunityId: oppBuyer.id,
      counterparty,
      value: "10000", // major units; API stores Math.round(v * 100)
      currency: "SAR",
    },
  });
  expect(dealRes.status).toBe(201);
  const data = await body<{ deal: DealRecord }>(dealRes);
  deal = data.deal;
  tracker.deals.push({ id: deal.id, owner: IBRAHEM });
});

afterAll(async () => {
  const report = await cleanupTracker(tracker);
  console.log(
    `[deal-flow cleanup] deleted=${report.deleted.length} kept=${report.kept.length} failures=${report.failures.length}`
  );
  // The commission deal is intentionally kept when it has financial history
  // (409 by design — append-only ledger); everything else must be gone.
  expect(report.failures).toEqual([]);
});

describe("deal flow: commercial loop with exact integer commission math", () => {
  it("created deal is retrievable: ACTIVE, integer minor units, owner is LEAD at 100%, EXPECTED ledger entry seeded", async () => {
    const { deal: d, commission } = await getDeal();
    expect(d.id).toBe(deal.id);
    expect(d.title).toBe(dealTitle);
    expect(d.status).toBe("ACTIVE");
    expect(d.valueCents).toBe(DEAL_VALUE_CENTS); // "10000" * 100, integer
    expect(d.currency).toBe("SAR");
    expect(d.ownerId).toBe(IBRAHEM);
    expect(d.opportunityId).toBe(oppBuyer.id);

    expect(d.participants).toHaveLength(1);
    expect(d.participants[0]).toMatchObject({
      userId: IBRAHEM,
      role: "LEAD",
      sharePercent: 100,
    });

    expect(d.ledger).toHaveLength(1);
    expect(d.ledger[0]).toMatchObject({ type: "EXPECTED", amountCents: DEAL_VALUE_CENTS });

    // EXPECTED is a projection, not earned commission.
    expect(commission.earnedPoolCents).toBe(0);
    expect(commission.collectedCents).toBe(0);
  });

  it("the complementary BUYER/SELLER pair surfaces in the match engine", async () => {
    const res = await api("/api/matches", { userId: IBRAHEM });
    expect(res.status).toBe(200);
    const data = await body<{
      matches: Array<{ a: { id: string }; b: { id: string }; score: number }>;
      engine: string;
    }>(res);
    expect(data.engine).toBe("deterministic-rules-v2");
    const pair = data.matches.find(
      (m) =>
        (m.a.id === oppBuyer.id && m.b.id === oppSeller.id) ||
        (m.a.id === oppSeller.id && m.b.id === oppBuyer.id)
    );
    expect(pair).toBeDefined();
    expect(pair ? pair.score : 0).toBeGreaterThanOrEqual(40); // suggestion threshold
  });

  it("EARNED ledger entries require a commission agreement first (409)", async () => {
    const res = await appendLedger({ type: "EARNED", amount: "10000" });
    expect(res.status).toBe(409);
    const data = await body<{ error?: string }>(res);
    expect(data.error).toMatch(/agreement/i);
  });

  it("invalid ledger type is rejected (400)", async () => {
    const res = await appendLedger({ type: "BOGUS", amount: "1" });
    expect(res.status).toBe(400);
  });

  it("60/40 commission split: entitlements are integer-exact and sum EXACTLY to the collected total", async () => {
    // Set the split (the actual "participants with percentages" mechanism).
    const put = await api(`/api/deals/${deal.id}/ledger`, {
      method: "PUT",
      userId: IBRAHEM,
      body: {
        splits: [
          { userId: IBRAHEM, percent: SPLIT_A, basis: "collected" },
          { userId: BASEM, percent: SPLIT_B, basis: "collected" },
        ],
      },
    });
    expect(put.status).toBe(200);
    expect(await body<{ ok?: boolean }>(put)).toMatchObject({ ok: true });

    // Commission confirmed + full collection, both 10,000.00 SAR.
    const earned = await appendLedger({ type: "EARNED", amount: "10000" });
    expect(earned.status).toBe(201);
    expect(await body<{ entry: LedgerEntryRecord }>(earned)).toMatchObject({
      entry: { type: "EARNED", amountCents: DEAL_VALUE_CENTS },
    });
    const payment = await appendLedger({ type: "PAYMENT", amount: "10000" });
    expect(payment.status).toBe(201);

    const { deal: d, commission } = await getDeal();
    // Agreements persisted as integer percents; split recorded in the ledger.
    expect(d.agreements).toHaveLength(2);
    const agreeA = d.agreements.find((a) => a.userId === IBRAHEM);
    const agreeB = d.agreements.find((a) => a.userId === BASEM);
    expect(agreeA?.percent).toBe(SPLIT_A);
    expect(agreeB?.percent).toBe(SPLIT_B);
    expect(d.ledger.some((e) => e.type === "AGREEMENT")).toBe(true);

    // Ledger sums: earned pool and collection both 1,000,000 minor units.
    expect(commission.earnedPoolCents).toBe(DEAL_VALUE_CENTS);
    expect(commission.collectedCents).toBe(DEAL_VALUE_CENTS);
    expect(commission.adjustmentsCents).toBe(0);
    expect(commission.paidOutCents).toBe(0);
    expect(commission.outstandingCents).toBe(DEAL_VALUE_CENTS); // earned - paid

    // Per-partner entitlements: Math.floor(basis * pct / 100), integer-exact.
    const entA = commission.perUser.find((p) => p.userId === IBRAHEM);
    const entB = commission.perUser.find((p) => p.userId === BASEM);
    expect(entA?.entitledCents).toBe(Math.floor((DEAL_VALUE_CENTS * SPLIT_A) / 100));
    expect(entA?.entitledCents).toBe(600_000);
    expect(entB?.entitledCents).toBe(Math.floor((DEAL_VALUE_CENTS * SPLIT_B) / 100));
    expect(entB?.entitledCents).toBe(400_000);

    // 60/40 floors exactly on this basis: entitlements sum EXACTLY to the
    // collected total — no float drift, no lost halala.
    expect(commission.settledCents).toBe(600_000 + 400_000);
    expect(commission.settledCents).toBe(commission.collectedCents);
    for (const p of commission.perUser) {
      expect(Number.isInteger(p.entitledCents)).toBe(true);
    }

    // FIXED (was deals visibility bug): a partner added to a commission split
    // becomes a DealParticipant (CONTRIBUTOR) — they can SEE the deal they are
    // owed a share of (previously 404: visibility gated on owner/participants
    // but the split only created CommissionAgreement rows).
    const asB = await api(`/api/deals/${deal.id}`, { method: "GET", userId: BASEM });
    expect(asB.status).toBe(200);
    const dealB = await body<{ deal: { participants?: Array<{ userId: string; role: string }> } }>(asB);
    expect(dealB.deal.participants?.some((p) => p.userId === BASEM && p.role === "CONTRIBUTOR")).toBe(true);
  });

  it("payouts track money out and zero the outstanding balance", async () => {
    // At this point the pool is still the round 1,000,000 (earned == collected).
    const payoutA = await appendLedger({ type: "PAYOUT", amount: "6000" });
    expect(payoutA.status).toBe(201);
    const payoutB = await appendLedger({ type: "PAYOUT", amount: "4000" });
    expect(payoutB.status).toBe(201);

    const { commission } = await getDeal();
    expect(commission.paidOutCents).toBe(600_000 + 400_000);
    expect(commission.outstandingCents).toBe(0); // earnedPool - paidOut
    expect(commission.collectedCents).toBe(DEAL_VALUE_CENTS); // payouts do not touch collection
    const entA = commission.perUser.find((p) => p.userId === IBRAHEM);
    const entB = commission.perUser.find((p) => p.userId === BASEM);
    expect(entA?.entitledCents).toBe(600_000);
    expect(entB?.entitledCents).toBe(400_000);
  });

  it("floor rounding rule: a non-divisible collected amount floors each entitlement (no float drift)", async () => {
    // Top up the earned pool with an odd EARNED first (the ledger now enforces
    // payments ≤ earned — collecting more than was earned is 409). Earned
    // becomes 1,123,457; the odd PAYMENT of 1,234.57 brings collected to the
    // same 1,123,457, which does not divide by 60/40. The engine floors per
    // partner (percentOf in src/lib/money.ts).
    const topUp = await appendLedger({ type: "EARNED", amount: "1234.57" });
    expect(topUp.status).toBe(201);

    const res = await appendLedger({ type: "PAYMENT", amount: "1234.57" });
    expect(res.status).toBe(201);
    expect(await body<{ entry: LedgerEntryRecord }>(res)).toMatchObject({
      entry: { type: "PAYMENT", amountCents: ODD_PAYMENT_CENTS },
    });

    const { commission } = await getDeal();
    expect(commission.earnedPoolCents).toBe(COLLECTED_TOTAL_CENTS); // 1,123,457
    expect(commission.collectedCents).toBe(COLLECTED_TOTAL_CENTS); // 1,123,457

    const entA = commission.perUser.find((p) => p.userId === IBRAHEM);
    const entB = commission.perUser.find((p) => p.userId === BASEM);
    expect(entA?.entitledCents).toBe(Math.floor((COLLECTED_TOTAL_CENTS * SPLIT_A) / 100));
    expect(entA?.entitledCents).toBe(674_074);
    expect(entB?.entitledCents).toBe(Math.floor((COLLECTED_TOTAL_CENTS * SPLIT_B) / 100));
    expect(entB?.entitledCents).toBe(449_382);

    // settled = sum of floored entitlements (1 halala of floor dust remains —
    // the documented per-partner floor, never a rounded/float total).
    expect(commission.settledCents).toBe(674_074 + 449_382);
    expect(commission.settledCents).toBe(1_123_456);
    expect(commission.settledCents).toBe(
      Math.floor((COLLECTED_TOTAL_CENTS * SPLIT_A) / 100) +
        Math.floor((COLLECTED_TOTAL_CENTS * SPLIT_B) / 100)
    );
  });

  it("over-payout is refused (409): payouts can never exceed the earned pool (D70)", async () => {
    const { commission } = await getDeal();
    const headroomCents = commission.earnedPoolCents - commission.paidOutCents;
    expect(headroomCents).toBeGreaterThanOrEqual(0);
    const res = await appendLedger({ type: "PAYOUT", amount: ((headroomCents + 1) / 100).toFixed(2) });
    expect(res.status).toBe(409);
    expect(await body<{ error?: string }>(res)).toMatchObject({
      error: expect.stringMatching(/payout would exceed the earned commission pool/i),
    });
    expect((await getDeal()).commission.paidOutCents).toBe(commission.paidOutCents);
  });

  it("two payouts sent together cannot both take the last of the pool (D70)", async () => {
    const before = (await getDeal()).commission;
    const headroomCents = before.earnedPoolCents - before.paidOutCents;
    expect(headroomCents).toBeGreaterThan(0);
    const amount = (headroomCents / 100).toFixed(2);
    const [x, y] = await Promise.all([
      appendLedger({ type: "PAYOUT", amount }),
      appendLedger({ type: "PAYOUT", amount }),
    ]);
    expect([x.status, y.status].sort()).toEqual([201, 409]);
    expect((await getDeal()).commission.paidOutCents).toBe(before.earnedPoolCents);
  });

  it("over-collection is refused (409): payments can never exceed the earned pool", async () => {
    // The ledger enforces the MC ledger-integrity invariant at write time.
    const earnedNow = (await getDeal()).commission.earnedPoolCents;
    const paidNow = (await getDeal()).commission.collectedCents;
    const headroom = earnedNow - paidNow; // 0 here — everything is collected
    expect(headroom).toBe(0);
    const res = await appendLedger({ type: "PAYMENT", amount: "0.01" });
    expect(res.status).toBe(409);
    expect(await body<{ error?: string }>(res)).toMatchObject({
      error: expect.stringMatching(/exceed the earned commission pool/i),
    });
  });

  it("status transitions: ACTIVE -> WON -> SETTLED stamp closedAt", async () => {
    const won = await body<{ deal: DealRecord }>(
      await api(`/api/deals/${deal.id}`, {
        method: "PATCH",
        userId: IBRAHEM,
        body: { status: "WON" },
      })
    );
    expect(won.deal.status).toBe("WON");
    expect(won.deal.closedAt).not.toBeNull();

    const settled = await body<{ deal: DealRecord }>(
      await api(`/api/deals/${deal.id}`, {
        method: "PATCH",
        userId: IBRAHEM,
        body: { status: "SETTLED" },
      })
    );
    expect(settled.deal.status).toBe("SETTLED");
    expect(settled.deal.closedAt).not.toBeNull();
  });

  it("a SETTLED deal with financial history cannot be deleted (409)", async () => {
    const res = await api(`/api/deals/${deal.id}`, { method: "DELETE", userId: IBRAHEM });
    expect(res.status).toBe(409);
    const data = await body<{ error?: string }>(res);
    expect(data.error).toMatch(/financial history/i);

    // The deal is untouched.
    const still = await api(`/api/deals/${deal.id}`, { userId: IBRAHEM });
    expect(still.status).toBe(200);
  });

  it("ledger is append-only: DELETE/PATCH on the ledger route are refused (405) and no per-entry route exists (404)", async () => {
    const del = await api(`/api/deals/${deal.id}/ledger`, { method: "DELETE", userId: IBRAHEM });
    expect(del.status).toBe(405); // route exports POST/PUT only

    const patch = await api(`/api/deals/${deal.id}/ledger`, {
      method: "PATCH",
      userId: IBRAHEM,
      body: { type: "NOTE" },
    });
    expect(patch.status).toBe(405);

    // No /api/deals/[id]/ledger/[entryId] route exists at all. (The POST
    // /api/deals response does not embed the ledger — read it via GET.)
    const before = await getDeal();
    const entryId = before.deal.ledger[0]?.id ?? "none";
    expect(entryId).not.toBe("none");
    const entryPath = await api(`/api/deals/${deal.id}/ledger/${entryId}`, {
      method: "DELETE",
      userId: IBRAHEM,
    });
    expect(entryPath.status).toBe(404);

    // Entries still intact after the attempts.
    const { deal: d } = await getDeal();
    expect(d.ledger.length).toBeGreaterThanOrEqual(7); // EXPECTED+AGREEMENT+EARNED+3 money entries
    expect(d.ledger.some((e) => e.type === "EXPECTED")).toBe(true);
  });

  it("boundary: a deal whose ledger has exactly ONE entry is deletable", async () => {
    // The 409 guard (D51) allows deletion only while the ledger is empty or
    // holds just the EXPECTED entry deal creation wrote itself, and there is
    // no commission agreement — a fresh draft like this one must be deletable.
    const created = await body<{ deal: DealRecord }>(
      await api("/api/deals", {
        method: "POST",
        userId: IBRAHEM,
        body: { title: unique("dealflow-boundary-deal"), value: "500", currency: "SAR" },
      })
    );
    tracker.deals.push({ id: created.deal.id, owner: IBRAHEM }); // cleanup safety net
    expect(created.deal.valueCents).toBe(50_000);

    const fetched = await body<{ deal: DealRecord }>(
      await api(`/api/deals/${created.deal.id}`, { userId: IBRAHEM })
    );
    expect(fetched.deal.ledger).toHaveLength(1);

    const del = await api(`/api/deals/${created.deal.id}`, { method: "DELETE", userId: IBRAHEM });
    expect(del.status).toBe(200);
    expect(await body<{ ok?: boolean }>(del)).toMatchObject({ ok: true });

    const gone = await api(`/api/deals/${created.deal.id}`, { userId: IBRAHEM });
    expect(gone.status).toBe(404);
  });

  it("nonexistent deal id -> 404", async () => {
    const res = await api("/api/deals/e2enonexistentdeal000000000", { userId: IBRAHEM });
    expect(res.status).toBe(404);
  });

  it("unauthenticated deal access -> 401 (no session, forged token)", async () => {
    const list = await api("/api/deals");
    expect(list.status).toBe(401);

    const forged = `v2.${IBRAHEM}.00000000-0000-0000-0000-000000000000.9999999999999.forged-signature`;
    const detail = await api(`/api/deals/${deal.id}`, { token: forged });
    expect(detail.status).toBe(401);
  });
});
