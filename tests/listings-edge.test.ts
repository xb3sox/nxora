/**
 * Unit tests — Haraj content rule, edge cases (D68): whole-word matching,
 * short keywords, Arabic variants, sold ads, placeholder prices, odd wants
 * and odd budgets. Synthetic titles only; nothing here touches the network.
 */
import { describe, expect, it } from "vitest";
import { fitsWant, isSoldTitle, isWantedTitle, keepFitting, listingsFit, parseListingPage, type Listing } from "@/lib/listings/haraj";
import { keywords, normalizeArabic, scorePair, unmatchable } from "@/lib/listings/fit";
import { scoreOpposites, SUGGESTION_THRESHOLD } from "@/lib/matching";

const ad = (title: string, priceCents: number | null = null, n = 1): Listing => ({ url: `https://haraj.com.sa/5550000000${n}/`, title, priceCents, city: null });
const want = (requirements: string | null, over: Record<string, unknown> = {}) => ({ id: "w", category: "BUYER", status: "OPEN", currency: "SAR", requirements, budgetCents: null, source: null, ...over });
const offer = (text: string | null, over: Record<string, unknown> = {}) => ({ id: "s", category: "SELLER", status: "OPEN", currency: "SAR", offer: text, budgetCents: null, source: null, ...over });
const fits = (title: string, requirements: string | null, over: Record<string, unknown> = {}) => fitsWant(ad(title), want(requirements, over));
const SAR = (n: number) => n * 100;

describe("1. short keywords are keywords", () => {
  it.each([
    ["BMW X5", "BMW X5 2019 فل كامل"], ["كيا", "كيا سبورتاج 2020"], ["MG", "MG ZS 2022 للبيع"], ["جيب", "جيب شيروكي 2018"],
    ["فيلا", "فيلا للبيع حي الياسمين"], ["ارض", "ارض سكنية للبيع"], ["شقة", "شقة للايجار حي النرجس"], ["مازدا 6", "مازدا 6 موديل 2019"],
    ["ام جي", "ام جي 5 2023"],
  ])("a want of short words matches: %s ← %s", (requirements, title) => expect(fits(title, requirements)).toBe(true));

  it("every short word is required, as a whole word", () => {
    expect(fits("BMW X6 2019", "BMW X5")).toBe(false);
    expect(fits("مازدا 3 موديل 2019", "مازدا 6")).toBe(false);
    expect(fits("مازدا 3 موديل 2016", "مازدا 6")).toBe(false); // 6 is not inside 2016
    expect(fits("كيان للعقارات", "كيا")).toBe(false);
    expect(fits("جيبوتي رحلات", "جيب")).toBe(false);
    expect(fits("معرض الارضيات", "ارض")).toBe(false);
  });

  it("particles and wanted markers are not keywords", () => {
    expect(keywords("مطلوب كامري في الرياض او جدة")).toEqual(["كامري", "رياض", "جده"]);
    expect(keywords("Looking for a Camry in Riyadh")).toEqual(["camry", "riyadh"]);
    expect(keywords("ابغى سيارة من الوكالة")).toEqual(["سياره", "وكاله"]);
    expect(fits("كامري 2021 الرياض", "ابحث عن كامري في الرياض")).toBe(true);
  });
});

describe("2. whole words, not substrings", () => {
  it.each([
    ["فورد", "جامعة اكسفورد دورات"], ["كامري", "الكامريات الجديدة"], ["2021", "ممشى 120213 كم"], ["2021", "جوال 20215"],
    ["كامري 2021", "كامري 2015 ممشى 120213"], ["راف", "جراف تصميم"], ["land", "Iceland tours"],
  ])("%s is not found inside %s", (requirements, title) => expect(fits(title, requirements)).toBe(false));

  it("a number is a whole number — but which number it is cannot be told", () => {
    expect(fits("كامري 2015 ممشى 2021", "كامري 2021")).toBe(true); // a mileage that equals the year: known limit
  });
});

describe("3. Arabic variants", () => {
  it.each([
    ["سيارة كامري", "السيارة الكامري للبيع"], ["السيارة", "سيارة نظيفة"], ["شقة ايجار", "شقة للايجار"], ["كامري", "والكامري نظيف"],
    ["كامري", "بالكامري"], ["كامري 2021", "كامري ٢٠٢١"], ["كامري ٢٠٢١", "كامري 2021"], ["كامري 2021", "كامري2021 فل"],
    ["كامري 2021", "2021كامري"], ["كامري", "كامري!!"], ["كامري", "(كامري)"], ["كامري", "🔥كامري🔥"], ["تويوتا كامري", "تويوتا_كامري-2021"],
    ["camry", "Toyota CAMRY 2021"], ["CAMRY", "toyota camry"], ["كامري", "کامری 2021"], ["كامري", "كَامِرِي"],
  ])("%s ← %s", (requirements, title) => expect(fits(title, requirements)).toBe(true));

  it("two neighbouring words written as one are the same words", () => {
    expect(fits("لاندكروزر 2020", "لاند كروزر")).toBe(true);
    expect(fits("لاند كروزر 2020", "لاندكروزر")).toBe(true);
    expect(fits("لاند روفر 2020", "لاند كروزر")).toBe(false);
    expect(fits("كروزر لاند", "لاندكروزر")).toBe(false); // order matters
  });

  it("the article is only removed from a word that stays three letters long", () => {
    expect(keywords("الف البيت اللون والد بالون")).toEqual(["الف", "بيت", "لون", "والد", "بالون"]);
    expect(normalizeArabic("کامری")).toBe("كامري");
  });

  it("known limits: spelling variants and Arabic ↔ Latin names do not match", () => {
    expect(fits("هايلوكس 2020", "هايلكس")).toBe(false);
    expect(fits("Toyota Camry 2021", "كامري")).toBe(false);
    expect(fits("X5 2019", "X 5")).toBe(false);
  });

  it("a model code keeps its digits", () => {
    expect(keywords("BMW X5 GLE350")).toEqual(["bmw", "x5", "gle350"]);
    expect(fits("BMW X5", "X5")).toBe(true);
    expect(fits("BMW X50", "X5")).toBe(false);
  });
});

describe("4. noise in ads", () => {
  it.each(["كامري 2021 تم البيع", "تم البيع ولله الحمد كامري 2021", "كامري 2021 (مباع)", "كامري 2021 مباعة", "كامري 2021 انباع", "كامري 2021 انباعت", "تـم الـبـيـع كامري 2021", "كامري 2021 تم بيعها", "Camry 2021 SOLD"])(
    "sold, never kept: %s", (title) => {
      expect(isSoldTitle(title)).toBe(true);
      expect(fitsWant(ad(title), want("كامري"))).toBe(false);
      expect(listingsFit(ad("مطلوب كامري", null, 2), ad(title))).toBe(false);
      expect(keepFitting([ad(title), ad("مطلوب كامري", null, 2)], [want("كامري")])).toEqual([]);
    });

  it.each(["كامري 2021 للبيع", "كامري لم يتم البيع", "كامري ما تم البيع", "كامري للبيع او البدل", "اتمام البيع عند المعاينة", "مباعد كهربائي", "soldier boots", "unsold stock"])(
    "not sold: %s", (title) => expect(isSoldTitle(title)).toBe(false));

  it("a wanted ad that is closed is not kept either", () => {
    expect(fitsWant(ad("مطلوب كامري تم البيع"), offer("كامري 2021"))).toBe(false);
  });

  it("known limit: a negation still fits on its words", () => {
    expect(fits("ليست كامري", "كامري")).toBe(true);
    expect(isWantedTitle("كامري 2020 نظيف جدا مطلوب 50 الف")).toBe(false);
    expect(isWantedTitle("كامري للبيع او البدل")).toBe(false);
  });
});

describe("5. empty and odd wants", () => {
  it.each([null, "", "   ", "في من على", "مطلوب", "a of the", "، . ؛ :", "🔥"])("no keyword, no fit, and reported: %j", (requirements) => {
    expect(fits("تويوتا كامري 2021", requirements)).toBe(false);
    expect(unmatchable(want(requirements))).toBe(true);
  });

  it("a want with keywords is matchable; so is an offer", () => {
    expect(unmatchable(want("كيا"))).toBe(false);
    expect(unmatchable(want(null, { requirementsAr: "كيا" }))).toBe(false);
    expect(unmatchable(offer("شقة"))).toBe(false);
    expect(unmatchable(offer(null))).toBe(true);
    expect(unmatchable(offer(null, { offerAr: "شقة" }))).toBe(false);
  });

  it("repeated words count once", () => {
    expect(keywords("كامري كامري Camry camry كامري")).toEqual(["كامري", "camry"]);
    expect(fits("كامري 2021", "كامري كامري كامري")).toBe(true);
  });

  it("a long want needs every word — a sentence does not match", () => {
    const sentence = "سيارة تويوتا كامري موديل 2021 لون ابيض ماشية قليل بدون حوادث";
    expect(fits("تويوتا كامري 2021 ابيض", sentence)).toBe(false);
    expect(fits(`${sentence} للبيع`, sentence)).toBe(true);
  });

  it("the Arabic mirror of a partner's want is read too — either version, whole", () => {
    expect(fits("تويوتا كامري 2021", "Toyota Camry", { requirementsAr: "تويوتا كامري" })).toBe(true);
    expect(fits("تويوتا كامري 2021", null, { requirementsAr: "تويوتا كامري" })).toBe(true);
    expect(fits("Toyota Camry 2021", "Toyota Camry", { requirementsAr: "تويوتا كامري" })).toBe(true);
    expect(fits("تويوتا كورولا 2021", "Toyota Camry", { requirementsAr: "تويوتا كامري" })).toBe(false);
    expect(fits("Toyota كامري", "Toyota Camry", { requirementsAr: "تويوتا كامري" })).toBe(false); // not half of each
  });

  it("a partner's offer is read in both versions for a wanted ad", () => {
    expect(fitsWant(ad("مطلوب شقة مفروشة"), offer("Furnished flat", { offerAr: "شقة مفروشة حي النرجس" }))).toBe(true);
    expect(fitsWant(ad("مطلوب فيلا"), offer("Furnished flat", { offerAr: "شقة مفروشة" }))).toBe(false);
  });

  it("the score still explains the pair: the requirements↔offer criterion matched", () => {
    const pair = scorePair(want("BMW X5"), { ...offer("BMW X5 2019"), source: "https://haraj.com.sa/55500000001/" });
    expect(pair.suggest).toBe(true);
    expect(pair.reasons.find(r => r.key === "reqOfferFit")?.matched).toBe(true);
    expect(pair.score).toBeGreaterThanOrEqual(SUGGESTION_THRESHOLD);
  });

  it("ordinary pairs are still the engine's, short words and substrings included", () => {
    const [b, s] = [want("فورد"), offer("جامعة اكسفورد")];
    const engine = scoreOpposites(b, s);
    expect(scorePair(b, s)).toEqual({ ...engine, suggest: engine.score >= SUGGESTION_THRESHOLD });
    expect(engine.reasons.find(r => r.key === "reqOfferFit")?.matched).toBe(true);
  });
});

describe("6. budgets and prices", () => {
  const page = (price: unknown) => `<script type="application/ld+json">${JSON.stringify({ mainEntity: { "@type": "ItemList", itemListElement: [{ item: { name: "تويوتا كامري 2021", url: "https://haraj.com.sa/11100000007/x/", offers: { price, priceCurrency: "SAR" } } }] } })}</script>`;
  const cents = (price: unknown) => parseListingPage(page(price))[0].priceCents;

  it.each([1, 5, 9, "1", "٩", 111, 1111, 111111, "999,999", 123, 1234, 12345, 123456, "1234567"])("a placeholder price is no price: %j", (price) => expect(cents(price)).toBeNull());

  it.each([[10, 1000], [11, 1100], [12, 1200], [99, 9900], [100, 10000], [1200, 120000], [1235, 123500], [5500, 550000], [58500, 5850000], [110000, 11000000], [19.99, 1999], [111.5, 11150]])(
    "a real price stays: %j", (price, expected) => expect(cents(price)).toBe(expected));

  it("a budget of 0 is an unknown budget, not a budget nobody can meet", () => {
    expect(fitsWant(ad("تويوتا كامري 2021", SAR(58_500)), want("كامري", { budgetCents: 0 }))).toBe(true);
    expect(fitsWant(ad("مطلوب كامري", 0), offer("كامري 2021", { budgetCents: SAR(58_500) }))).toBe(true);
    expect(fitsWant(ad("تويوتا كامري 2021", SAR(58_500)), want("كامري", { budgetCents: -5 }))).toBe(true);
  });

  it("amounts in two currencies are not compared", () => {
    expect(fitsWant(ad("تويوتا كامري 2021", SAR(60_000)), want("كامري", { currency: "USD", budgetCents: SAR(20_000) }))).toBe(true);
    expect(fitsWant(ad("تويوتا كامري 2021", SAR(600_000)), want("كامري", { currency: "SAR", budgetCents: SAR(20_000) }))).toBe(false);
  });
});

describe("7. city (known limit)", () => {
  it("the city is not part of the rule: an ad elsewhere still fits", () => {
    expect(fitsWant({ ...ad("تويوتا كامري 2021"), city: "جدة" }, want("كامري", { location: "Riyadh" }))).toBe(true);
    expect(fitsWant({ ...ad("تويوتا كامري 2021"), city: "الرياض" }, want("كامري", { location: "Riyadh" }))).toBe(true);
  });
});

describe("9. rule fixes after the edge-case pass", () => {
  it("Haraj ↔ Haraj: a number (a year) is not one of the two required words", () => {
    expect(listingsFit(ad("مطلوب تويوتا كامري 2021", null, 1), ad("تويوتا هايلكس 2021", null, 2))).toBe(false);
    expect(listingsFit(ad("مطلوب تويوتا كامري 2021", null, 1), ad("تويوتا كامري 2019", null, 2))).toBe(true);
    // One word and a year: both are needed, the year alone is not enough.
    expect(listingsFit(ad("مطلوب كامري 2021", null, 1), ad("كامري 2019 نظيف", null, 2))).toBe(false);
    expect(listingsFit(ad("مطلوب كامري 2021", null, 1), ad("كامري 2021 نظيف", null, 2))).toBe(true);
    expect(listingsFit(ad("مطلوب كامري 2021", null, 1), ad("هايلكس 2021", null, 2))).toBe(false);
    // A want of numbers only still needs them.
    expect(listingsFit(ad("مطلوب 2021", null, 1), ad("كامري 2021", null, 2))).toBe(true);
  });

  it("a partner's want still needs its year", () => {
    expect(fits("تويوتا كامري 2019", "تويوتا كامري 2021")).toBe(false);
    expect(fits("تويوتا كامري 2021", "تويوتا كامري 2021")).toBe(true);
  });

  it.each(["قطع غيار كامري", "كامري قطع غيار اصلية", "تشليح كامري", "كامري 2015 للتشليح", "كامري قطع الغيار"])(
    "a spare-part or scrap ad does not fit a want for the thing itself: %s", (title) => {
      expect(fits(title, "كامري")).toBe(false);
    });

  it("a want that names the term itself still takes such an ad", () => {
    expect(fits("قطع غيار كامري", "قطع غيار كامري")).toBe(true);
    expect(fits("تشليح كامري", "تشليح كامري")).toBe(true);
    expect(fits("تشليح كامري", "قطع غيار كامري")).toBe(false);
    expect(fits("كامري 2021 قطعة واحدة", "كامري")).toBe(true); // "قطعة" is not "قطع غيار"
  });

  it("the same holds for a wanted ad against an offer", () => {
    expect(fitsWant(ad("مطلوب كامري"), offer("قطع غيار كامري"))).toBe(false);
    expect(fitsWant(ad("مطلوب قطع غيار كامري"), offer("قطع غيار كامري اصلية"))).toBe(true);
    expect(listingsFit(ad("مطلوب تويوتا كامري", null, 1), ad("تشليح تويوتا كامري", null, 2))).toBe(false);
  });

  it("a wanted marker as the first word wins over a later للبيع", () => {
    expect(isWantedTitle("مطلوب كامري للبيع")).toBe(true);
    expect(isWantedTitle("ابحث عن شقة للبيع في الرياض")).toBe(true);
    // Not first: للبيع still decides.
    expect(isWantedTitle("للجادين مطلوب كامري للبيع")).toBe(false);
    // "Buyer wanted" is a seller speaking.
    expect(isWantedTitle("مطلوب مشتري جاد كامري للبيع")).toBe(false);
    expect(isWantedTitle("مطلوب مشتري لكامري")).toBe(false);
  });
});
