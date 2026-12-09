/**
 * Unit tests — src/lib/daily-brief.ts (D54, #37): the three brief rules are
 * deterministic, capped at one item each, and every item carries its reason.
 */
import { describe, expect, it } from "vitest";
import { buildDailyBrief, STALE_DEAL_DAYS } from "@/lib/daily-brief";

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
    expect(items[0]).toMatchObject({ otherTitle: "B1", score: 90, matched: 2, total: 3 });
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
