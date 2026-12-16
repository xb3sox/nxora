/**
 * E2E — matches with a Haraj ad (D69): GET /api/matches carries the computed
 * `haraj` field and puts those rows best first; the linked contact's phone is
 * sent only to a viewer who can see that contact (R1); the daily brief lists
 * new Haraj matches only for a partner who owns a side.
 *
 * Synthetic records only — invented titles and listing URLs; nothing here
 * talks to Haraj.
 */
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { BASEM, IBRAHEM, api, body, cleanupTracker, newTracker, requireServer, signAs, unique, type OpportunityRecord, type Tracker } from "./helpers";

interface Fit { priceCents: number | null; savingCents: number | null; currency: string; sameCity: boolean; adAt: number }
interface Row { a: OpportunityRecord; b: OpportunityRecord; status: string; haraj: Fit | null }
type BriefItem = { kind: string; id: string; title: string; otherTitle?: string; fit?: Fit };

const tracker: Tracker = newTracker();
// One invented word no other record holds: the content rule needs every word of the want in the ad.
const word = `zq${Date.now().toString(36)}`;
const phone = `055${String(Date.now()).slice(-7)}`;
let want: OpportunityRecord;
const ads: Record<string, OpportunityRecord> = {};

async function createOpp(payload: Record<string, unknown>): Promise<OpportunityRecord> {
  const res = await api("/api/opportunities", { method: "POST", userId: IBRAHEM, body: payload });
  expect(res.status).toBe(201);
  const { opportunity } = await body<{ opportunity: OpportunityRecord }>(res);
  tracker.opportunities.push({ id: opportunity.id, owner: IBRAHEM });
  return opportunity;
}
const listingUrl = (n: number) => `https://haraj.com.sa/119${String(Date.now()).slice(-7)}${n}/e2e-${word}/`;
const ad = (n: number, title: string, budget: number | undefined, location: string) =>
  createOpp({ title, category: "SELLER", offer: title, budget, location, source: listingUrl(n), visibility: "SHARED" });
const scoped = async (userId: string) => {
  const res = await api(`/api/matches?opportunityId=${want.id}`, { userId });
  expect(res.status).toBe(200);
  const text = await res.clone().text();
  return { text, rows: (await body<{ matches: Row[] }>(res)).matches };
};
const other = (row: Row) => (row.a.id === want.id ? row.b : row.a);
const brief = async (userId: string) => (await body<{ brief: BriefItem[] }>(await api("/api/dashboard", { userId }))).brief;

beforeAll(async () => {
  await requireServer();
  await signAs(IBRAHEM);
  await signAs(BASEM);
  const res = await api("/api/contacts", { method: "POST", userId: IBRAHEM, body: { name: unique("haraj-contact"), phone, visibility: "PRIVATE" } });
  expect(res.status).toBe(201);
  const { contact } = await body<{ contact: { id: string } }>(res);
  tracker.contacts.push({ id: contact.id, owner: IBRAHEM });
  want = await createOpp({ title: unique("haraj-want"), category: "BUYER", requirements: word, budget: 75000, location: "Riyadh", contactId: contact.id, visibility: "SHARED" });
  ads.noPrice = await ad(1, `${word} no price`, undefined, "الرياض");
  ads.over = await ad(2, `${word} over`, 80000, "الرياض");
  ads.elsewhere = await ad(3, `${word} elsewhere`, 70000, "جدة");
  ads.best = await ad(4, `${word} best`, 62500, "الرياض");
});

afterAll(async () => {
  const report = await cleanupTracker(tracker);
  expect(report.failures).toEqual([]);
});

describe("GET /api/matches?opportunityId= with Haraj ads", () => {
  it("orders the ads best first and says what the order is made of", async () => {
    const { rows } = await scoped(IBRAHEM);
    const mine = rows.filter((r) => other(r).title.startsWith(word));
    expect(mine.map((r) => other(r).id)).toEqual([ads.best.id, ads.elsewhere.id, ads.over.id, ads.noPrice.id]);
    expect(mine.map((r) => r.haraj)).toMatchObject([
      { priceCents: 6250000, savingCents: 1250000, currency: "SAR", sameCity: true },
      { priceCents: 7000000, savingCents: 500000, sameCity: false },
      { priceCents: 8000000, savingCents: -500000, sameCity: true },
      { priceCents: null, savingCents: null, sameCity: true },
    ]);
    // Rows without a Haraj side carry no fit.
    for (const r of rows.filter((x) => !other(x).title.startsWith(word))) expect(r.haraj).toBeNull();
  });

  it("sends the contact's phone to its owner only (R1)", async () => {
    const owner = await scoped(IBRAHEM);
    const row = owner.rows.find((r) => other(r).id === ads.best.id)!;
    const wantSide = row.a.id === want.id ? row.a : row.b;
    expect((wantSide.contact as { phone?: string } | null)?.phone).toBe(phone);

    // The want and the ads are SHARED, the contact is PRIVATE: same rows, no contact.
    const partner = await scoped(BASEM);
    expect(partner.rows.filter((r) => other(r).title.startsWith(word)).map((r) => other(r).id))
      .toEqual([ads.best.id, ads.elsewhere.id, ads.over.id, ads.noPrice.id]);
    for (const r of partner.rows) expect((r.a.id === want.id ? r.a : r.b).contact).toBeNull();
    expect(partner.text).not.toContain(phone);
  });
});

describe("GET /api/dashboard brief with new Haraj matches", () => {
  it("lists them for the owner, best first, and not for a partner who owns neither side", async () => {
    const mine = (await brief(IBRAHEM)).filter((i) => i.kind === "haraj");
    expect(mine.length).toBeGreaterThan(0);
    expect(mine.length).toBeLessThanOrEqual(3);
    const ours = mine.filter((i) => i.title.startsWith(word));
    // Whatever else is new on this database, ours keep their order and open the want.
    const expected = [ads.best.title, ads.elsewhere.title, ads.over.title, ads.noPrice.title];
    expect(ours.map((i) => i.title)).toEqual(expected.filter((title) => ours.some((i) => i.title === title)));
    for (const i of ours) expect(i.id).toBe(want.id);

    expect((await brief(BASEM)).some((i) => i.title.startsWith(word) || i.otherTitle?.startsWith(word))).toBe(false);
  });
});
