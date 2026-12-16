/** Unit tests — outreach status helpers of the match card (D72). */
import { describe, expect, it } from "vitest";
import { OUTREACH_STATES, isOutreachState, notInterestedLast, outreachAfterSend } from "@/lib/match-outreach";

describe("match outreach (D72)", () => {
  it("knows exactly three states", () => {
    expect([...OUTREACH_STATES]).toEqual(["SENT", "INTERESTED", "NOT_INTERESTED"]);
    expect(isOutreachState("SENT")).toBe(true);
    expect(isOutreachState("sent")).toBe(false);
    expect(isOutreachState(null)).toBe(false);
  });

  it("a send marks SENT only when nothing is recorded yet", () => {
    expect(outreachAfterSend(null)).toBe("SENT");
    expect(outreachAfterSend(undefined)).toBe("SENT");
    expect(outreachAfterSend("SENT")).toBeNull();
    expect(outreachAfterSend("INTERESTED")).toBeNull();
    expect(outreachAfterSend("NOT_INTERESTED")).toBeNull();
  });

  it("NOT_INTERESTED rows go last; every other row keeps its place; nothing is dropped", () => {
    const rows = [
      { id: 1, outreach: "NOT_INTERESTED" }, { id: 2, outreach: null }, { id: 3, outreach: "INTERESTED" },
      { id: 4, outreach: "NOT_INTERESTED" }, { id: 5 }, { id: 6, outreach: "SENT" },
    ];
    expect(notInterestedLast(rows).map((r) => r.id)).toEqual([2, 3, 5, 6, 1, 4]);
    expect(rows.map((r) => r.id)).toEqual([1, 2, 3, 4, 5, 6]); // input untouched
  });
});
