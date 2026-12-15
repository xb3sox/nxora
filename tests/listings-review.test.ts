/**
 * Unit tests — Haraj rules, fixes after the independent review of D68/D69.
 * Synthetic titles only; nothing here touches the network or a database.
 */
import { describe, expect, it } from "vitest";
import { fitsWant, isWantedTitle, listingOpportunity, listingsFit, type Listing } from "@/lib/listings/haraj";
import { keywords } from "@/lib/listings/fit";

const ad = (title: string, priceCents: number | null = null, n = 1): Listing => ({ url: `https://haraj.com.sa/7770000000${n}/`, title, priceCents, city: null });
const want = (requirements: string | null, over: Record<string, unknown> = {}) => ({ id: "w", category: "BUYER", status: "OPEN", currency: "SAR", requirements, budgetCents: null, source: null, ...over });
const offer = (text: string | null, over: Record<string, unknown> = {}) => ({ id: "s", category: "SELLER", status: "OPEN", currency: "SAR", offer: text, budgetCents: null, source: null, ...over });
const fits = (title: string, requirements: string | null) => fitsWant(ad(title), want(requirements));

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

describe("8. more spare-part and scrap wording, more ways to say wanted", () => {
  it.each(["قطعة غيار كامري", "قطع كامري 2015", "كامري قطع", "تشاليح كامري", "كامري سكراب", "سكراب كامري 2010", "كامري 2012 للتشاليح", "قطعه غيار اصلية كامري"])(
    "does not fit a want for the thing itself: %s", (title) => {
      expect(fits(title, "كامري")).toBe(false);
      expect(listingsFit(ad("مطلوب كامري", null, 1), ad(title, null, 2))).toBe(false);
    });

  it("a want that says the same still takes such an ad", () => {
    expect(fits("قطعة غيار كامري", "قطعة غيار كامري")).toBe(true);
    expect(fits("قطع كامري 2015", "قطع كامري")).toBe(true);
    expect(fits("تشاليح كامري", "تشاليح كامري")).toBe(true);
    expect(fits("كامري سكراب", "كامري سكراب")).toBe(true);
    expect(fits("سكراب كامري", "تشليح كامري")).toBe(false); // no synonyms: every word of a partner's want is needed
    expect(fits("تشليح كامري", "قطع غيار كامري")).toBe(false);
  });

  it("words that only look like them are left alone", () => {
    expect(fits("كامري 2021 قطعة واحدة", "كامري")).toBe(true);
    expect(fits("قطعة ارض سكنية", "ارض")).toBe(true);
    expect(fits("ارض قطعة 15", "ارض")).toBe(true);
    expect(fits("قطع اراضي سكنية للبيع", "اراضي")).toBe(true); // plots of land, not parts
    expect(fits("قطع ارض في الرياض", "ارض")).toBe(true);
  });

  it.each(["ابي كامري", "اريد كامري", "أريد كامري 2021", "أبي شقة للايجار", "ابي كامري للبيع"])("wanted: %s", (title) => {
    expect(isWantedTitle(title)).toBe(true);
    expect(listingOpportunity(ad(title)).category).toBe("BUYER");
  });

  it("the new markers count as the first word only, and a seller's own verb decides", () => {
    for (const title of ["ابي ابيع كامري", "اريد بيع كامري", "ابغى ابيع كامري", "كامري ابي فيها 50 الف", "سيارة ابي المرحوم", "ابي مشتري لكامري", "ابي فيها 50 الف"])
      expect(isWantedTitle(title)).toBe(false);
  });

  it("the marker is not part of what is asked for", () => {
    expect(listingOpportunity(ad("ابي كامري")).requirements).toBe("كامري");
    expect(listingOpportunity(ad("أريد تويوتا كامري")).requirements).toBe("تويوتا كامري");
    expect(listingsFit(ad("ابي كامري", null, 1), ad("كامري نظيف", null, 2))).toBe(true);
    expect(fitsWant(ad("اريد كامري"), offer("كامري 2021 نظيف"))).toBe(true);
    expect(keywords("اريد كامري")).toEqual(["كامري"]);
  });
});
