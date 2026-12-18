/**
 * Unit tests — src/lib/daily-brief.ts (D54, #37): the three brief rules are
 * deterministic, capped at one item each, and every item carries its reason.
 */
import { describe, expect, it } from "vitest";
import { buildDailyBrief, HARAJ_BRIEF_MAX, STALE_DEAL_DAYS } from "@/lib/daily-brief";

const NOW = new Date("2026-12-09T12:00:00Z");
const daysAgo = (n: number) => new Date(NOW.getTime() - n * 24 * 3600 * 1000);
const empty = { now: NOW, matches: [], deals: [], ledger: [], tasks: [] };

describe("buildDailyBrief", () => {
  it("is empty when nothing qualifies", () => {
    expect(buildDailyBrief(empty)).toEqual([]);
  });

  it("returns at most three items in match, deal, task order", () => {
    const items = buildDailyBrief({
      now: NOW,
      matches: [
        { a: { id: "a1", title: "A1" }, b: { id: "b1", title: "B1" }, score: 90, reasons: [{ matched: true }, { matched: true }, { matched: false }] },
        { a: { id: "a2", title: "A2" }, b: { id: "b2", title: "B2" }, score: 80, reasons: [] },
      ],
      deals: [
        { id: "d1", title: "D1", status: "ACTIVE", createdAt: daysAgo(10) },
        { id: "d2", title: "D2", status: "ACTIVE", createdAt: daysAgo(20) },
      ],
      ledger: [],
      tasks: [
        { id: "t1", title: "T1", status: "OPEN", dueAt: daysAgo(1) },
        { id: "t2", title: "T2", status: "OPEN", dueAt: daysAgo(5) },
      ],
    });
    expect(items.map((i) => `${i.kind}:${i.id}`)).toEqual(["match:a1", "deal:d2", "task:t2"]);
    expect(items[0]).toMatchObject({ otherId: "b1", otherTitle: "B1", score: 90, matched: 2, total: 3 });
    expect(items[1]).toMatchObject({ lastActivityAt: daysAgo(20).toISOString() });
    expect(items[2]).toMatchObject({ dueAt: daysAgo(5).toISOString() });
  });

  it("measures deal staleness from the latest ledger entry", () => {
    const items = buildDailyBrief({
      ...empty,
      deals: [
        { id: "old-but-busy", title: "X", status: "ACTIVE", createdAt: daysAgo(30) },
        { id: "quiet", title: "Y", status: "ACTIVE", createdAt: daysAgo(10) },
      ],
      ledger: [{ dealId: "old-but-busy", createdAt: daysAgo(1) }],
    });
    expect(items).toHaveLength(1);
    expect(items[0]).toMatchObject({ kind: "deal", id: "quiet" });
  });

  it("skips closed deals and deals active within the stale window", () => {
    const items = buildDailyBrief({
      ...empty,
      deals: [
        { id: "won", title: "W", status: "WON", createdAt: daysAgo(40) },
        { id: "settled", title: "S", status: "SETTLED", createdAt: daysAgo(40) },
        { id: "fresh", title: "F", status: "ACTIVE", createdAt: daysAgo(STALE_DEAL_DAYS - 1) },
      ],
    });
    expect(items).toEqual([]);
  });

  it("only lists follow-ups that are open and past due", () => {
    const items = buildDailyBrief({
      ...empty,
      tasks: [
        { id: "done", title: "D", status: "DONE", dueAt: daysAgo(9) },
        { id: "undated", title: "U", status: "OPEN", dueAt: null },
        { id: "future", title: "F", status: "OPEN", dueAt: new Date(NOW.getTime() + 3600_000) },
      ],
    });
    expect(items).toEqual([]);
  });
});

describe("buildDailyBrief — new Haraj matches (D69)", () => {
  const SAR = (n: number) => n * 100;
  const hoursAgo = (n: number) => new Date(NOW.getTime() - n * 3600 * 1000);
  const want = { id: "want", title: "Camry for Fahad", category: "BUYER", currency: "SAR", budgetCents: SAR(75000), location: "Riyadh", source: null, createdAt: daysAgo(9) };
  const ad = (n: number, price: number | null, city: string | null = null) =>
    ({ id: `ad${n}`, title: `Ad ${n}`, category: "SELLER", currency: "SAR", budgetCents: price, location: city, source: `https://haraj.com.sa/1100000000${n}/x/`, createdAt: hoursAgo(n) });
  const row = (a: Record<string, unknown> & { id: string; title: string }, b: Record<string, unknown> & { id: string; title: string }, computedAt = hoursAgo(2)) => ({ a, b, computedAt });

  it("lists them after the top match, best first, with what the reason line needs", () => {
    const items = buildDailyBrief({
      ...empty,
      matches: [{ a: { id: "x", title: "X" }, b: { id: "y", title: "Y" }, score: 90, reasons: [] }],
      harajMatches: [row(want, ad(1, SAR(80000), "الرياض")), row(ad(2, SAR(70000), "جدة"), want), row(want, ad(3, SAR(60000), "الرياض"))],
      deals: [{ id: "d", title: "D", status: "ACTIVE", createdAt: daysAgo(10) }],
    });
    expect(items.map((i) => `${i.kind}:${i.kind === "haraj" ? i.title : i.id}`)).toEqual(["match:x", "haraj:Ad 3", "haraj:Ad 2", "haraj:Ad 1", "deal:d"]);
    expect(items[1]).toMatchObject({ id: "want", otherTitle: "Camry for Fahad", fit: { savingCents: SAR(15000), sameCity: true } });
    expect(items[3]).toMatchObject({ fit: { savingCents: -SAR(5000) } });
  });

  it("is capped, skips matches older than a day and pairs without a Haraj side", () => {
    const items = buildDailyBrief({
      ...empty,
      harajMatches: [
        row(want, ad(1, SAR(10000))), row(want, ad(2, SAR(20000))), row(want, ad(3, SAR(30000))), row(want, ad(4, SAR(40000))),
        row(want, ad(5, SAR(1000)), hoursAgo(25)),
        row(want, { ...ad(6, SAR(500)), source: "Referral" }),
      ],
    });
    expect(items).toHaveLength(HARAJ_BRIEF_MAX);
    expect(items.map((i) => i.title)).toEqual(["Ad 1", "Ad 2", "Ad 3"]);
  });

  it("does not repeat the pair already shown as the top match", () => {
    const items = buildDailyBrief({
      ...empty,
      matches: [{ a: ad(1, SAR(10000)), b: want, score: 80, reasons: [] }],
      harajMatches: [row(want, ad(1, SAR(10000))), row(want, ad(2, SAR(20000)))],
    });
    expect(items.map((i) => `${i.kind}:${i.title}`)).toEqual(["match:Ad 1", "haraj:Ad 2"]);
  });

  it("two ads: the for-sale ad is the headline and the wanted ad is opened", () => {
    const wantedAd = { ...ad(7, null), id: "wanted", title: "مطلوب كامري", category: "BUYER" };
    const [item] = buildDailyBrief({ ...empty, harajMatches: [row(wantedAd, ad(8, SAR(5000)))] });
    expect(item).toMatchObject({ kind: "haraj", id: "wanted", title: "Ad 8", otherTitle: "مطلوب كامري" });
  });
});
