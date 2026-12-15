/**
 * Unit tests — Haraj rules, fixes after the independent review of D68/D69.
 * Synthetic titles only; nothing here touches the network or a database.
 */
import { describe, expect, it } from "vitest";
import { isWantedTitle, listingOpportunity, listingsFit, type Listing } from "@/lib/listings/haraj";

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

describe("2. a for-sale ad that opens with a marker stays for sale", () => {
  it.each([
    "مطلوب 80 الف تويوتا كامري 2018 للبيع", "مطلوب ٨٠ الف تويوتا كامري 2018 للبيع", "محتاج صيانة بسيطة تويوتا كامري 2012 للبيع",
    "مطلوب لها مشتري تويوتا كامري للبيع", "مطلوب فيها 80 الف كامري للبيع", "مطلوب فيه 80 الف جيب للبيع", "مطلوب له 20 الف مولد للبيع",
    "مطلوب مشترٍ جاد", "مطلوب مشتر جاد", "مطلوب لها مشتري", "مطلوب للكامري مشتري جاد", "مطلوب مشتري جاد كامري للبيع", "ابحث عن مشتري لكامري",
  ])("for sale: %s", (title) => {
    expect(isWantedTitle(title)).toBe(false);
    expect(listingOpportunity(ad(title)).category).toBe("SELLER");
  });

  it.each(["مطلوب كامري للبيع", "مطلوبة شقة للبيع", "ابحث عن شقة للبيع في الرياض", "مطلوب 5 مكيفات", "مطلوب كامري 2021"])(
    "still wanted: %s", (title) => expect(isWantedTitle(title)).toBe(true));
});
