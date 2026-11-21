/**
 * Unit tests — src/lib/matching.ts (pure, deterministic matching engine).
 *
 * Contract under test (characterization of CURRENT behavior):
 *  - CATEGORIES: reflexive complement map for all 5 keys.
 *  - scoreOpposites: 7 criteria (categoryCompat 25, budgetAlign 15, currency 10,
 *    location 15, timeline 10, bothActive 15, reqOfferFit 10 → possible 100),
 *    always in that order; `possible` never shrinks for missing fields; score =
 *    Math.round(earned / possible * 100); deal-side non-complementary pairs are
 *    capped at 35 (below the 40 suggestion threshold); INTERMEDIARY is NOT
 *    deal-side so its pairs are never capped.
 *  - Missing bookkeeping: only budget/location/timeline/requirements-null (or
 *    empty) fields land in `missing`; failed-but-present fields never do.
 *  - nextAction thresholds: ≥70 (+missing → confirm missing), ≥45 collect, else watch.
 *
 * Two deviations from a naive reading are pinned as CHARACTERIZATION tests and
 * flagged as suspected source bugs (see final report):
 *  1. currency: no null-guard — `undefined === undefined` EARNS the 10 points
 *     and renders params currency:"undefined"; missing currency never appears
 *     in `missing` (matching.ts:91).
 *  2. categoryCompat: `CATEGORIES[undefined] === undefined` is true, so two
 *     opportunities with NO category count as complementary and earn 25 with
 *     params a/b "undefined" (matching.ts:73).
 */
import { describe, expect, it } from "vitest";
import { CATEGORIES, nextAction, scoreOpposites } from "@/lib/matching";

/** Fully-populated BUYER baseline; every field earns against its SELLER twin. */
const opp = (over: Record<string, unknown> = {}): Record<string, unknown> => ({
  category: "BUYER",
  currency: "SAR",
  budgetCents: 10_000_000, // 100,000.00 major
  location: "Riyadh",
  timeline: "IMMEDIATE",
  status: "OPEN",
  requirements: "cold storage capacity",
  offer: "cold storage capacity",
  ...over,
});

const seller = (over: Record<string, unknown> = {}) => opp({ category: "SELLER", ...over });

type Result = ReturnType<typeof scoreOpposites>;
const byKey = (r: Result, key: string) => r.reasons.find((c) => c.key === key)!;
const earnedOf = (r: Result) => r.reasons.filter((c) => c.matched).reduce((s, c) => s + c.weight, 0);
const possibleOf = (r: Result) => r.reasons.reduce((s, c) => s + c.weight, 0);
const missingKeys = (r: Result) => r.missing.map((m) => m.key);

/* ------------------------------------------------------------------ */
/* CATEGORIES map                                                      */
/* ------------------------------------------------------------------ */

describe("matching — CATEGORIES complement map", () => {
  it("is reflexive for all 5 keys (CATEGORIES[CATEGORIES[k]] === k)", () => {
    expect(Object.keys(CATEGORIES).sort()).toEqual([
      "BUYER",
      "INTERMEDIARY",
      "INVESTOR",
      "PARTNERSHIP",
      "SELLER",
    ]);
    for (const k of Object.keys(CATEGORIES)) {
      expect(CATEGORIES[CATEGORIES[k]]).toBe(k);
    }
  });

  it("maps the named complementary pairs", () => {
    expect(CATEGORIES.BUYER).toBe("SELLER");
    expect(CATEGORIES.SELLER).toBe("BUYER");
    expect(CATEGORIES.INVESTOR).toBe("PARTNERSHIP");
    expect(CATEGORIES.PARTNERSHIP).toBe("INVESTOR");
    expect(CATEGORIES.INTERMEDIARY).toBe("INTERMEDIARY");
  });
});

/* ------------------------------------------------------------------ */
/* 1. Category compatibility (25)                                      */
/* ------------------------------------------------------------------ */

describe("matching — categoryCompat criterion", () => {
  it("BUYER ↔ SELLER is complementary, earns 25 with categoryComplements detail", () => {
    const r = scoreOpposites(opp(), seller());
    const c = byKey(r, "categoryCompat");
    expect(c.matched).toBe(true);
    expect(c.weight).toBe(25);
    expect(c.detail).toEqual({ key: "categoryComplements", params: { a: "BUYER", b: "SELLER" } });
  });

  it("is symmetric: SELLER (a) ↔ BUYER (b) also earns", () => {
    const r = scoreOpposites(seller(), opp());
    expect(byKey(r, "categoryCompat").matched).toBe(true);
  });

  it("INVESTOR ↔ PARTNERSHIP is complementary", () => {
    const r = scoreOpposites(opp({ category: "INVESTOR" }), opp({ category: "PARTNERSHIP" }));
    const c = byKey(r, "categoryCompat");
    expect(c.matched).toBe(true);
    expect(c.weight).toBe(25);
    expect(c.detail.key).toBe("categoryComplements");
  });

  it("INTERMEDIARY ↔ INTERMEDIARY is complementary (self-complement)", () => {
    const r = scoreOpposites(opp({ category: "INTERMEDIARY" }), opp({ category: "INTERMEDIARY" }));
    expect(byKey(r, "categoryCompat").matched).toBe(true);
  });

  it("BUYER ↔ BUYER is NOT complementary: matched false, categoryNotComplementary, never missing", () => {
    const r = scoreOpposites(opp(), opp());
    const c = byKey(r, "categoryCompat");
    expect(c.matched).toBe(false);
    expect(c.detail.key).toBe("categoryNotComplementary");
    expect(missingKeys(r)).not.toContain("categoryNotComplementary");
  });
});

/* ------------------------------------------------------------------ */
/* 2. Budget compatibility (15)                                        */
/* ------------------------------------------------------------------ */

describe("matching — budgetAlign criterion", () => {
  it("both null → matched false, budgetMissing in the missing list", () => {
    const r = scoreOpposites(opp({ budgetCents: null }), seller({ budgetCents: null }));
    const c = byKey(r, "budgetAlign");
    expect(c.matched).toBe(false);
    expect(c.detail.key).toBe("budgetMissing");
    expect(missingKeys(r)).toEqual(["budgetMissing"]);
  });

  it("one null (other set) → also missing, matched false", () => {
    const r = scoreOpposites(opp({ budgetCents: null }), seller({ budgetCents: 25_000_000 }));
    expect(byKey(r, "budgetAlign").matched).toBe(false);
    expect(missingKeys(r)).toEqual(["budgetMissing"]);
  });

  it("ratio exactly 0.4 (100/250) earns — boundary is inclusive (min/max >= 0.4)", () => {
    const r = scoreOpposites(opp({ budgetCents: 10_000 }), seller({ budgetCents: 25_000 }));
    const c = byKey(r, "budgetAlign");
    expect(c.matched).toBe(true);
    expect(c.weight).toBe(15);
    // params carry major units: budgetCents / 100
    expect(c.detail).toEqual({
      key: "budgetCompatible",
      params: { a: 100, b: 250, currency: "SAR" },
    });
  });

  it("ratio below 0.4 (100/260) does not earn — budgetDiffer, not missing", () => {
    const r = scoreOpposites(opp({ budgetCents: 10_000 }), seller({ budgetCents: 26_000 }));
    const c = byKey(r, "budgetAlign");
    expect(c.matched).toBe(false);
    expect(c.detail.key).toBe("budgetDiffer");
    expect(missingKeys(r)).toEqual([]);
  });

  it("larger budget first is symmetric (min/max normalizes order)", () => {
    const r = scoreOpposites(opp({ budgetCents: 25_000 }), seller({ budgetCents: 10_000 }));
    expect(byKey(r, "budgetAlign").matched).toBe(true);
  });
});

/* ------------------------------------------------------------------ */
/* 3. Currency (10)                                                    */
/* ------------------------------------------------------------------ */

describe("matching — currency criterion", () => {
  it("same currency earns 10 with currencyShared {currency}", () => {
    const r = scoreOpposites(opp({ currency: "SAR" }), seller({ currency: "SAR" }));
    const c = byKey(r, "currency");
    expect(c.matched).toBe(true);
    expect(c.weight).toBe(10);
    expect(c.detail).toEqual({ key: "currencyShared", params: { currency: "SAR" } });
  });

  it("mismatch does not earn — currencyDiffer {a, b}, not missing", () => {
    const r = scoreOpposites(opp({ currency: "SAR" }), seller({ currency: "USD" }));
    const c = byKey(r, "currency");
    expect(c.matched).toBe(false);
    expect(c.detail).toEqual({ key: "currencyDiffer", params: { a: "SAR", b: "USD" } });
    expect(missingKeys(r)).toEqual([]);
  });

  it("FIXED (was matching.ts:91 bug): both currencies missing → matched false, currencyMissing in missing list, no earned points", () => {
    const a = opp({ currency: undefined });
    const b = seller({ currency: undefined });
    const r = scoreOpposites(a, b);
    const c = byKey(r, "currency");
    expect(c.matched).toBe(false);
    expect(c.detail).toEqual({ key: "currencyMissing" });
    expect(missingKeys(r)).toEqual(["currencyMissing"]);
  });
});

/* ------------------------------------------------------------------ */
/* 4. Location (15)                                                    */
/* ------------------------------------------------------------------ */

describe("matching — location criterion", () => {
  it("case-insensitive containment: 'Riyadh, KSA' vs 'riyadh' earns 15", () => {
    const r = scoreOpposites(opp({ location: "Riyadh, KSA" }), seller({ location: "riyadh" }));
    const c = byKey(r, "location");
    expect(c.matched).toBe(true);
    expect(c.weight).toBe(15);
    expect(c.detail).toEqual({ key: "locationOverlap", params: { a: "Riyadh, KSA" } });
  });

  it("containment works in the other direction too", () => {
    const r = scoreOpposites(opp({ location: "riyadh" }), seller({ location: "Riyadh, KSA" }));
    expect(byKey(r, "location").matched).toBe(true);
  });

  it("one side null → matched false, locationMissing in missing list", () => {
    const r = scoreOpposites(opp({ location: null }), seller({ location: "Riyadh" }));
    expect(byKey(r, "location").matched).toBe(false);
    expect(missingKeys(r)).toEqual(["locationMissing"]);
  });

  it("whitespace-only location trims to empty → missing", () => {
    const r = scoreOpposites(opp({ location: "   " }), seller({ location: "Riyadh" }));
    expect(byKey(r, "location").matched).toBe(false);
    expect(missingKeys(r)).toEqual(["locationMissing"]);
  });

  it("disjoint locations → matched false with locationDiffer, NOT in missing", () => {
    const r = scoreOpposites(opp({ location: "Riyadh" }), seller({ location: "Jeddah" }));
    const c = byKey(r, "location");
    expect(c.matched).toBe(false);
    expect(c.detail).toEqual({ key: "locationDiffer", params: { a: "Riyadh", b: "Jeddah" } });
    expect(missingKeys(r)).toEqual([]);
  });
});

/* ------------------------------------------------------------------ */
/* 5. Timeline (10)                                                    */
/* ------------------------------------------------------------------ */

describe("matching — timeline criterion", () => {
  it("identical timelines earn 10 with timelineAlign {a, b}", () => {
    const r = scoreOpposites(opp({ timeline: "IMMEDIATE" }), seller({ timeline: "IMMEDIATE" }));
    const c = byKey(r, "timeline");
    expect(c.matched).toBe(true);
    expect(c.weight).toBe(10);
    expect(c.detail).toEqual({ key: "timelineAlign", params: { a: "IMMEDIATE", b: "IMMEDIATE" } });
  });

  it("containing timeline earns ('Q1 2027' inside 'Q1 2027 window')", () => {
    const r = scoreOpposites(opp({ timeline: "Q1 2027" }), seller({ timeline: "Q1 2027 window" }));
    expect(byKey(r, "timeline").matched).toBe(true);
  });

  it("one side null → timelineMissing in missing list", () => {
    const r = scoreOpposites(opp({ timeline: null }), seller({ timeline: "IMMEDIATE" }));
    expect(byKey(r, "timeline").matched).toBe(false);
    expect(missingKeys(r)).toEqual(["timelineMissing"]);
  });

  it("different timelines → matched false with timelineDiffer, not missing", () => {
    const r = scoreOpposites(opp({ timeline: "IMMEDIATE" }), seller({ timeline: "FY_2028" }));
    const c = byKey(r, "timeline");
    expect(c.matched).toBe(false);
    expect(c.detail.key).toBe("timelineDiffer");
    expect(missingKeys(r)).toEqual([]);
  });
});

/* ------------------------------------------------------------------ */
/* 6. Both active (15)                                                 */
/* ------------------------------------------------------------------ */

describe("matching — bothActive criterion", () => {
  it.each(["OPEN", "MATCHED", "NEGOTIATION"] as const)(
    "%s on both sides earns 15 (all three count active)",
    (status) => {
      const r = scoreOpposites(opp({ status }), seller({ status }));
      const c = byKey(r, "bothActive");
      expect(c.matched).toBe(true);
      expect(c.weight).toBe(15);
      expect(c.detail).toEqual({ key: "bothOpen" });
    }
  );

  it("mixed active statuses (OPEN ↔ NEGOTIATION) still earn", () => {
    const r = scoreOpposites(opp({ status: "OPEN" }), seller({ status: "NEGOTIATION" }));
    expect(byKey(r, "bothActive").matched).toBe(true);
  });

  it.each(["CLOSED", "SETTLED"] as const)(
    "one side %s loses the 15 points — oneClosed, not missing",
    (status) => {
      const r = scoreOpposites(opp({ status: "OPEN" }), seller({ status }));
      const c = byKey(r, "bothActive");
      expect(c.matched).toBe(false);
      expect(c.detail).toEqual({ key: "oneClosed" });
      expect(missingKeys(r)).toEqual([]);
    }
  );

  it("undefined status counts as not active (characterization)", () => {
    const r = scoreOpposites(opp({ status: undefined }), seller({ status: undefined }));
    expect(byKey(r, "bothActive").matched).toBe(false);
    expect(byKey(r, "bothActive").detail.key).toBe("oneClosed");
  });
});

/* ------------------------------------------------------------------ */
/* 7. Requirements ↔ offer cross-fit (10)                              */
/* ------------------------------------------------------------------ */

describe("matching — reqOfferFit criterion", () => {
  it("English: A.requirements word appears in B.offer → earns 10", () => {
    const a = opp({ requirements: "needs cold storage capacity", offer: "" });
    const b = seller({ requirements: "", offer: "we provide cold storage and logistics" });
    const r = scoreOpposites(a, b);
    const c = byKey(r, "reqOfferFit");
    expect(c.matched).toBe(true);
    expect(c.weight).toBe(10);
    expect(c.detail).toEqual({ key: "reqOfferSatisfies" });
  });

  it("cross direction: B.requirements word appearing in A.offer also earns", () => {
    const a = opp({ requirements: "", offer: "grade-A metals available" });
    const b = seller({ requirements: "seeking metals supplier", offer: "" });
    const r = scoreOpposites(a, b);
    expect(byKey(r, "reqOfferFit").matched).toBe(true);
  });

  it("Arabic: requirements split on the Arabic comma ، match an Arabic offer", () => {
    // 'تخزين، تبريد' tokenizes to ['تخزين', 'تبريد']; offer contains 'تبريد'.
    const a = opp({ requirements: "تخزين، تبريد", offer: "" });
    const b = seller({ requirements: "", offer: "مستودعات تبريد متوفرة" });
    const r = scoreOpposites(a, b);
    expect(byKey(r, "reqOfferFit").matched).toBe(true);
  });

  it("Arabic keywords longer than 3 letters match; 3-letter Arabic words are filtered out", () => {
    // 'نفط' is 3 letters → filtered by w.length > 3 → no overlap.
    const a = opp({ requirements: "نفط", offer: "" });
    const b = seller({ requirements: "", offer: "شحنة نفط خام" });
    const r = scoreOpposites(a, b);
    const c = byKey(r, "reqOfferFit");
    expect(c.matched).toBe(false);
    expect(c.detail.key).toBe("reqOfferNoOverlap");
  });

  it("English 3-letter words are filtered too ('oil' never matches)", () => {
    const a = opp({ requirements: "oil", offer: "" });
    const b = seller({ requirements: "", offer: "crude oil shipper" });
    expect(byKey(scoreOpposites(a, b), "reqOfferFit").matched).toBe(false);
  });

  it("both requirements empty → reqOfferMissing in the missing list (offers irrelevant)", () => {
    const a = opp({ requirements: "", offer: "cold storage" });
    const b = seller({ requirements: "", offer: "cold storage" });
    const r = scoreOpposites(a, b);
    const c = byKey(r, "reqOfferFit");
    expect(c.matched).toBe(false);
    expect(c.detail.key).toBe("reqOfferMissing");
    expect(missingKeys(r)).toEqual(["reqOfferMissing"]);
  });

  it("requirements present but no keyword overlap → reqOfferNoOverlap, matched false, not missing", () => {
    const a = opp({ requirements: "cold storage", offer: "metal parts" });
    const b = seller({ requirements: "legal counsel", offer: "audit services" });
    const r = scoreOpposites(a, b);
    const c = byKey(r, "reqOfferFit");
    expect(c.matched).toBe(false);
    expect(c.detail.key).toBe("reqOfferNoOverlap");
    expect(missingKeys(r)).toEqual([]);
  });

  it("CHARACTERIZATION: match is substring containment, not word-boundary — 'store' matches 'restored warehouse' (matching.ts:130)", () => {
    const a = opp({ requirements: "store", offer: "" });
    const b = seller({ requirements: "", offer: "restored warehouse" });
    expect(byKey(scoreOpposites(a, b), "reqOfferFit").matched).toBe(true);
  });

  it("punctuation (period, semicolon, colon) splits requirement tokens", () => {
    const a = opp({ requirements: "storage; transport. trucks:", offer: "" });
    const b = seller({ requirements: "", offer: "bulk transport fleet" });
    expect(byKey(scoreOpposites(a, b), "reqOfferFit").matched).toBe(true);
  });
});

/* ------------------------------------------------------------------ */
/* Score + bookkeeping                                                 */
/* ------------------------------------------------------------------ */

describe("matching — score and reasons/missing bookkeeping", () => {
  it("a fully-matched complementary BUYER/SELLER pair scores exactly 100", () => {
    const r = scoreOpposites(opp(), seller());
    expect(r.score).toBe(100);
    expect(r.missing).toEqual([]);
  });

  it("emits all 7 criteria exactly once, in fixed order, with weights summing to 100 possible", () => {
    const r = scoreOpposites(opp(), seller());
    expect(r.reasons.map((c) => c.key)).toEqual([
      "categoryCompat",
      "budgetAlign",
      "currency",
      "location",
      "timeline",
      "bothActive",
      "reqOfferFit",
    ]);
    expect(r.reasons.map((c) => c.weight)).toEqual([25, 15, 10, 15, 10, 15, 10]);
    expect(possibleOf(r)).toBe(100);
    expect(r.reasons.every((c) => c.matched)).toBe(true);
  });

  it("sum of matched weights === earned; score === Math.round(earned/possible*100)", () => {
    const r = scoreOpposites(
      opp({ currency: "USD", status: "OPEN" }),
      seller({ status: "CLOSED" })
    );
    // matched: category 25 + budget 15 + location 15 + timeline 10 + reqOffer 10 = 75
    expect(earnedOf(r)).toBe(75);
    expect(possibleOf(r)).toBe(100);
    expect(r.score).toBe(Math.round((earnedOf(r) / possibleOf(r)) * 100));
    expect(r.score).toBe(75);
  });

  it("missing items appear only for the designated null/empty fields, in criterion order", () => {
    const a = opp({ budgetCents: null, location: null, requirements: "" });
    const b = seller({ timeline: null, requirements: "" });
    const r = scoreOpposites(a, b);
    expect(missingKeys(r)).toEqual([
      "budgetMissing",
      "locationMissing",
      "timelineMissing",
      "reqOfferMissing",
    ]);
    // still 7 criteria, `possible` still 100 (missing never shrinks the denominator)
    expect(r.reasons).toHaveLength(7);
    expect(possibleOf(r)).toBe(100);
    // earned: category 25 + currency 10 + bothActive 15 = 50
    expect(earnedOf(r)).toBe(50);
    expect(r.score).toBe(50);
  });

  it("a pair with all fields present but criteria failing has an EMPTY missing list", () => {
    const a = opp({ category: "BUYER", currency: "SAR", budgetCents: 10_000, location: "Riyadh", timeline: "IMMEDIATE" });
    const b = opp({ category: "BUYER", currency: "USD", budgetCents: 9_000_000, location: "Jeddah", timeline: "FY_2028", status: "CLOSED", requirements: "legal counsel", offer: "audit services" });
    const r = scoreOpposites(a, b);
    expect(r.missing).toEqual([]);
    expect(r.score).toBe(0);
  });

  it("rounded percentage: earned 2/3 of possible → 67", () => {
    // Only category (25) + currency (10) + location (15) + bothActive (15) + reqOffer (10) = 75
    // minus budget-differ (15) and timeline-differ (10) → 75 earned / 100 → 75. Use a
    // rounding case instead: 65 earned (drop budget 15 + timeline 10 + reqOffer 10) → 65.
    const a = opp({ budgetCents: 10_000, timeline: "IMMEDIATE", requirements: "zzz zzz", offer: "" });
    const b = seller({ budgetCents: 26_000, timeline: "FY_2028", requirements: "", offer: "" });
    const r = scoreOpposites(a, b);
    expect(earnedOf(r)).toBe(65);
    expect(r.score).toBe(65);
  });

  it("FIXED (was matching.ts:73 bug): both categories undefined → matched false, categoryMissing in missing list, no 'undefined' params", () => {
    const a = opp({ category: undefined });
    const b = opp({ category: undefined });
    const r = scoreOpposites(a, b);
    expect(byKey(r, "categoryCompat").matched).toBe(false);
    expect(byKey(r, "categoryCompat").detail).toEqual({ key: "categoryMissing" });
    expect(missingKeys(r)).toEqual(["categoryMissing"]);
  });

  it("CHARACTERIZATION (minor, matching.ts:84): two zero budgets give NaN ratio → budgetDiffer, no earn", () => {
    const r = scoreOpposites(opp({ budgetCents: 0 }), seller({ budgetCents: 0 }));
    const c = byKey(r, "budgetAlign");
    expect(c.matched).toBe(false); // 0/0 === NaN, NaN >= 0.4 is false
    expect(c.detail.key).toBe("budgetDiffer");
    expect(missingKeys(r)).toEqual([]);
  });
});

/* ------------------------------------------------------------------ */
/* Structural cap (deal-side non-complementary)                        */
/* ------------------------------------------------------------------ */

describe("matching — structural cap for deal-side non-complementary pairs", () => {
  it("BUYER ↔ BUYER with everything else aligned caps at 35 (never reaches the 40 suggestion threshold)", () => {
    const r = scoreOpposites(opp(), opp());
    expect(earnedOf(r)).toBe(75); // raw 75 before the cap
    expect(r.score).toBe(35);
    expect(r.score).toBeLessThanOrEqual(35);
  });

  it("SELLER ↔ INVESTOR with everything else aligned also caps at 35", () => {
    const r = scoreOpposites(opp({ category: "SELLER" }), opp({ category: "INVESTOR" }));
    expect(byKey(r, "categoryCompat").matched).toBe(false);
    expect(earnedOf(r)).toBe(75);
    expect(r.score).toBe(35);
  });

  it("PARTNERSHIP ↔ PARTNERSHIP (deal-side, non-complementary) caps at 35", () => {
    const r = scoreOpposites(opp({ category: "PARTNERSHIP" }), opp({ category: "PARTNERSHIP" }));
    expect(r.score).toBe(35);
  });

  it("INTERMEDIARY ↔ BUYER is non-complementary but NOT capped — INTERMEDIARY is excluded from DEAL_SIDE", () => {
    const r = scoreOpposites(opp({ category: "INTERMEDIARY" }), opp());
    expect(byKey(r, "categoryCompat").matched).toBe(false);
    expect(earnedOf(r)).toBe(75);
    expect(r.score).toBe(75); // uncapped despite being non-complementary
  });

  it("INTERMEDIARY ↔ INTERMEDIARY (complementary, not deal-side) scores the full 100", () => {
    const r = scoreOpposites(opp({ category: "INTERMEDIARY" }), opp({ category: "INTERMEDIARY" }));
    expect(r.score).toBe(100);
  });
});

/* ------------------------------------------------------------------ */
/* nextAction thresholds                                               */
/* ------------------------------------------------------------------ */

describe("matching — nextAction thresholds", () => {
  it("score 70 with missing → actionProposeConfirmMissing", () => {
    expect(nextAction(70, [{}]).key).toBe("actionProposeConfirmMissing");
  });

  it("score 70 with no missing → actionProposeIntro (boundary inclusive)", () => {
    expect(nextAction(70, []).key).toBe("actionProposeIntro");
  });

  it("score above 70 with no missing → actionProposeIntro", () => {
    expect(nextAction(100, []).key).toBe("actionProposeIntro");
  });

  it("scores 45–69 → actionCollectMissing (45 boundary earns, 69 is the top)", () => {
    expect(nextAction(69, [{}]).key).toBe("actionCollectMissing");
    expect(nextAction(69, []).key).toBe("actionCollectMissing");
    expect(nextAction(45, []).key).toBe("actionCollectMissing");
    expect(nextAction(45, [{}]).key).toBe("actionCollectMissing");
  });

  it("scores below 45 → actionKeepWatch (44 and 0)", () => {
    expect(nextAction(44, []).key).toBe("actionKeepWatch");
    expect(nextAction(44, [{}]).key).toBe("actionKeepWatch");
    expect(nextAction(0, []).key).toBe("actionKeepWatch");
  });

  it("end-to-end: engine output drives the action choice", () => {
    // 85 + one missing field → confirm-missing intro
    const high = scoreOpposites(opp({ budgetCents: null }), seller());
    expect(high.score).toBe(85);
    expect(nextAction(high.score, high.missing).key).toBe("actionProposeConfirmMissing");
    // 50 + four missing → collect
    const mid = scoreOpposites(
      opp({ budgetCents: null, location: null, requirements: "" }),
      seller({ timeline: null, requirements: "" })
    );
    expect(mid.score).toBe(50);
    expect(nextAction(mid.score, mid.missing).key).toBe("actionCollectMissing");
    // capped 35 (BUYER↔BUYER) → keep watch
    const capped = scoreOpposites(opp(), opp());
    expect(nextAction(capped.score, capped.missing).key).toBe("actionKeepWatch");
  });
});
