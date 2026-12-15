/**
 * Unit tests — Haraj rules, fixes after the independent review of D68/D69.
 * Synthetic titles only; nothing here touches the network or a database.
 */
import { describe, expect, it } from "vitest";
import { listingsFit, type Listing } from "@/lib/listings/haraj";

const ad = (title: string, priceCents: number | null = null, n = 1): Listing => ({ url: `https://haraj.com.sa/7770000000${n}/`, title, priceCents, city: null });

describe("1. a wanted ad of one word and a number needs both", () => {
  it("the year or model of a one-word wanted ad is not ignored", () => {
    expect(listingsFit(ad("مطلوب ايفون 15", null, 1), ad("ايفون 11 نظيف", null, 2))).toBe(false);
    expect(listingsFit(ad("مطلوب كامري 2021", null, 1), ad("كامري 2005 نظيف", null, 2))).toBe(false);
    expect(listingsFit(ad("مطلوب ايفون 15", null, 1), ad("ايفون 15 برو نظيف", null, 2))).toBe(true);
    expect(listingsFit(ad("مطلوب كامري 2021", null, 1), ad("كامري 2021 نظيف", null, 2))).toBe(true);
  });

  it("two words still decide without the number, and a number is never one of them", () => {
    expect(listingsFit(ad("مطلوب تويوتا كامري 2021", null, 1), ad("تويوتا كامري 2019", null, 2))).toBe(true);
    expect(listingsFit(ad("مطلوب تويوتا كامري 2021", null, 1), ad("تويوتا هايلكس 2021", null, 2))).toBe(false);
    expect(listingsFit(ad("مطلوب كامري 2021", null, 1), ad("هايلكس 2021", null, 2))).toBe(false);
    expect(listingsFit(ad("مطلوب كامري", null, 1), ad("كامري نظيف", null, 2))).toBe(true);
    expect(listingsFit(ad("مطلوب 2021", null, 1), ad("كامري 2021", null, 2))).toBe(true);
  });
});
