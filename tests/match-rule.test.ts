/**
 * Unit tests — the one suggestion rule (D72, src/lib/match-rule.ts): a pair is
 * suggested only when the matcher's requirements↔offer criterion matched.
 * The score and the reasons stay the matcher's own.
 */
import { describe, expect, it } from "vitest";
import { scorePair } from "@/lib/listings/fit";
import { REQUIRED_CRITERION, requestFitsOffer, suggestPair } from "@/lib/match-rule";
import { scoreOpposites, SUGGESTION_THRESHOLD } from "@/lib/matching";

const base = { status: "OPEN", currency: "SAR" };
const camry = { ...base, id: "want", category: "BUYER", title: "كامري 2021", requirements: "كامري 2021" };
const warehouse = { ...base, id: "3pl", category: "SELLER", title: "3PL warehousing", offer: "Refrigerated 3PL warehousing across Riyadh" };
const camrySeller = { ...base, id: "car", category: "SELLER", title: "Camry", offer: "تويوتا كامري 2021 فل كامل" };

describe("suggestPair (D72)", () => {
  it("an unrelated BUYER↔SELLER pair is no longer suggested, though it still reaches the threshold", () => {
    const engine = scoreOpposites(camry, warehouse);
    expect(engine.score).toBe(50); // category + currency + status
    expect(engine.score).toBeGreaterThanOrEqual(SUGGESTION_THRESHOLD);
    expect(scorePair(camry, warehouse).suggest).toBe(true); // the old answer
    expect(suggestPair(camry, warehouse)).toEqual({ ...engine, suggest: false });
  });

  it("a pair whose request is in the offer is suggested, with the matcher's score and reasons untouched", () => {
    const engine = scoreOpposites(camry, camrySeller);
    expect(suggestPair(camry, camrySeller)).toEqual({ ...engine, suggest: true });
    expect(suggestPair(camrySeller, camry).suggest).toBe(true);
  });

  it("no request text on either side: not suggested (the criterion is missing information)", () => {
    const blank = { ...camry, requirements: null };
    expect(scoreOpposites(blank, camrySeller).missing).toContainEqual({ key: "reqOfferMissing" });
    expect(suggestPair(blank, camrySeller).suggest).toBe(false);
  });

  it("the criterion alone is not enough: the pair must still reach the threshold", () => {
    // Two buyers are capped at 35 whatever their texts say.
    const other = { ...camry, id: "want-2", offer: "كامري 2021" };
    const scored = suggestPair(camry, other);
    expect(requestFitsOffer(scored)).toBe(true);
    expect(scored.score).toBeLessThan(SUGGESTION_THRESHOLD);
    expect(scored.suggest).toBe(false);
  });

  it("INVESTOR↔PARTNERSHIP pairs follow the same rule", () => {
    const investor = { ...base, id: "inv", category: "INVESTOR", requirements: "logistics platform" };
    const fit = { ...base, id: "jv", category: "PARTNERSHIP", offer: "JV for a logistics platform" };
    const noFit = { ...base, id: "jv-2", category: "PARTNERSHIP", offer: "Brokerage licenses in 4 ports" };
    expect(suggestPair(investor, fit).suggest).toBe(true);
    expect(suggestPair(investor, noFit).suggest).toBe(false);
  });

  it("a Haraj pair is answered exactly as the content rule answers it", () => {
    const ad = { ...camrySeller, offer: "تويوتا كامري 2021", source: "https://haraj.com.sa/11100000001/x/" };
    expect(suggestPair(camry, ad)).toEqual(scorePair(camry, ad));
    expect(suggestPair(camry, ad).suggest).toBe(true);
    const corolla = { ...ad, offer: "تويوتا كورولا 2021" };
    expect(suggestPair(camry, corolla)).toEqual(scorePair(camry, corolla));
    expect(suggestPair(camry, corolla).suggest).toBe(false);
  });

  it("reads the criterion by its key", () => {
    expect(REQUIRED_CRITERION).toBe("reqOfferFit");
    expect(requestFitsOffer({ reasons: [{ key: "reqOfferFit", weight: 10, matched: false, detail: { key: "reqOfferNoOverlap" } }] })).toBe(false);
    expect(requestFitsOffer({ reasons: [] })).toBe(false);
  });
});
