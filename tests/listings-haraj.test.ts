/**
 * Unit tests — Haraj listing collector, pure rules (D67): pointer-only
 * parsing, phone stripping, robots.txt, the tag-page allow-list and the
 * want filter. Fixture is synthetic (tests/fixtures/haraj-tag-page.ts).
 */
import { describe, expect, it } from "vitest";
import {
  fitsWant, isCollectableUrl, isPathAllowed, isWantedTitle, keepFitting, listingOpportunity, listingSide, listingsFit, looksLikeChallenge,
  MAX_NEW_PER_RUN, MAX_TAGS_PER_RUN, newListings, parseListingPage, parseTags, priceTextToMinorUnits, sanitizeTitle, tagPageUrl,
  type Listing,
} from "@/lib/listings/haraj";
import { normalizeArabic, scorePair } from "@/lib/listings/fit";
import { harajListingId, harajListingUrl, pointerHarajUrl, stripPhoneRuns } from "@/lib/listings/haraj-url";
import { scoreOpposites, SUGGESTION_THRESHOLD } from "@/lib/matching";
import { sourceLabel } from "@/lib/i18n";
import { HARAJ_ROBOTS_TXT, HARAJ_TAG_PAGE } from "./fixtures/haraj-tag-page";

describe("parseListingPage — pointer only", () => {
  const listings = parseListingPage(HARAJ_TAG_PAGE);

  it("reads the ItemList and keeps exactly url, title, price and city", () => {
    expect(listings).toEqual([
      { url: "https://haraj.com.sa/11100000001/تويوتا_كامري_2021_فل_كامل/", title: "تويوتا كامري 2021 فل كامل", priceCents: 5850000, city: "الرياض" },
      { url: "https://haraj.com.sa/11100000002/", title: "جنوط اصلية للبيع واتساب", priceCents: null, city: "جده" },
      { url: "https://haraj.com.sa/11100000003/شقة_للايجار/", title: "شقة للايجار حي النرجس", priceCents: 120050, city: "الدمام" },
    ]);
  });

  it("never carries description, image, seller, author or a phone number", () => {
    const dump = JSON.stringify(listings);
    expect(dump).not.toMatch(/MUST-NOT-BE-STORED/);
    expect(dump).not.toMatch(/05\d{8}/);
    for (const l of listings) expect(Object.keys(l).sort()).toEqual(["city", "priceCents", "title", "url"]);
  });

  it("prices are integer minor units; an amount beyond the Int column or a foreign currency is dropped", () => {
    const page = (offers: unknown) => `<script type="application/ld+json">${JSON.stringify({ mainEntity: { "@type": "ItemList", itemListElement: [{ item: { name: "ارض للبيع", url: "https://haraj.com.sa/11100000007/x/", offers } }] } })}</script>`;
    expect(parseListingPage(page({ price: 19.99, priceCurrency: "SAR" }))[0].priceCents).toBe(1999);
    expect(parseListingPage(page({ price: 99_000_000, priceCurrency: "SAR" }))[0].priceCents).toBeNull();
    expect(parseListingPage(page({ price: 500, priceCurrency: "USD" }))[0].priceCents).toBeNull();
    expect(parseListingPage(page({ price: 0, priceCurrency: "SAR" }))[0].priceCents).toBeNull();
    expect(parseListingPage(page({ price: "abc" }))[0].priceCents).toBeNull();
  });

  // Review finding 8: prices as Haraj writes them.
  it("reads a price written with separators, Arabic digits or a currency word — integers only", () => {
    const page = (price: unknown, priceCurrency?: string) => `<script type="application/ld+json">${JSON.stringify({ mainEntity: { "@type": "ItemList", itemListElement: [{ item: { name: "ارض للبيع", url: "https://haraj.com.sa/11100000007/x/", offers: { price, priceCurrency } } }] } })}</script>`;
    const cents = (price: unknown, currency?: string) => parseListingPage(page(price, currency))[0].priceCents;
    for (const price of ["25000", "25,000", "٢٥٠٠٠", "٢٥٬٠٠٠", "۲۵۰۰۰", "25000 ريال", "25,000 ريال", "٢٥٠٠٠ ريال سعودي", "25000ر.س", "25000 SAR", "25,000 SR", " 25000 ", "25000.00", "25,000.0", "٢٥٠٠٠٫٠٠", "25000 ﷼"]) {
      expect([price, cents(price)]).toEqual([price, 2500000]);
    }
    expect(cents("1,250,000")).toBe(125000000);
    expect(cents("19.99")).toBe(1999);
    expect(priceTextToMinorUnits("0.07")).toBe(7);
    expect(cents("0.07")).toBeNull(); // under 10 SAR: a filler, not a price (listings-edge.test.ts)
    expect(cents("19.9")).toBe(1990);
    expect(cents("1,234.56 ريال")).toBe(123456);
    expect(priceTextToMinorUnits("4.35")).toBe(435); // 4.35 * 100 is 434.99999999999994 in floats
    expect(cents("14.35")).toBe(1435);
    expect(Number.isInteger(cents("1,234.56"))).toBe(true);
    // Not a plain amount: refused rather than guessed.
    for (const price of ["25 الف", "25 مليون", "25000 دولار", "25000 USD", "2,50", "25,00,000", "1.2.3", "25000-30000", "السعر 25000", "-25000", "", "ريال", "0", "0 ريال", "99,000,000", "19.999"]) {
      expect([price, cents(price)]).toEqual([price, null]);
    }
    expect(cents("25,000 ريال", "USD")).toBeNull();
    expect(cents("25,000 ريال", "SAR")).toBe(2500000);
  });

  it("a price given as a string still drives the budget gate", () => {
    const page = `<script type="application/ld+json">${JSON.stringify({ mainEntity: { "@type": "ItemList", itemListElement: [{ item: { name: "تويوتا كامري 2021", url: "https://haraj.com.sa/11100000007/x/", offers: { price: "٥٨٬٥٠٠ ريال" } } }] } })}</script>`;
    const [l] = parseListingPage(page);
    expect(l.priceCents).toBe(5850000);
    const want = { category: "BUYER", status: "OPEN", currency: "SAR", requirements: "كامري" };
    expect(fitsWant(l, { ...want, budgetCents: 1000000 })).toBe(false);
    expect(fitsWant(l, { ...want, budgetCents: 6000000 })).toBe(true);
  });

  // Review finding 9: a city is a place name — one that holds a phone is dropped whole.
  it("a city holding a phone-like run is dropped, from structured data and from the markup", () => {
    const page = (city: unknown, card = "") => `<script type="application/ld+json">${JSON.stringify({ mainEntity: { "@type": "ItemList", itemListElement: [{ item: { name: "ارض للبيع", url: "https://haraj.com.sa/11100000007/x/", offers: { availableAtOrFrom: { name: city } } } }] } })}</script>${card}`;
    for (const city of ["الرياض 055 123 4567", "جده 055-123-4567", "الرياض ٠٥٥ ١٢٣ ٤٥٦٧", "0551234567", "الدمام 9200 12345", "مكه +966 55 123 4567", "الرياض 5512 3456"]) {
      expect(parseListingPage(page(city))[0].city).toBeNull();
    }
    expect(parseListingPage(page("الرياض"))[0].city).toBe("الرياض");
    expect(parseListingPage(page("حي 15 الرياض"))[0].city).toBe("حي 15 الرياض");
    const card = `<div data-testid="post-item"><a href="/11100000007/x/">x</a><a href="/city/${encodeURIComponent("جده 055 123 4567")}">c</a></div>`;
    expect(parseListingPage(page(null, card))[0].city).toBeNull();
  });

  it("malformed or empty pages yield nothing", () => {
    expect(parseListingPage("")).toEqual([]);
    expect(parseListingPage("<html><script type=\"application/ld+json\">[1,2]</script></html>")).toEqual([]);
    expect(parseListingPage("<script type=\"application/ld+json\">{\"mainEntity\":{\"@type\":\"ItemList\",\"itemListElement\":[null,{},{\"item\":7}]}}</script>")).toEqual([]);
  });
});

describe("sanitizeTitle — phone-like digit runs", () => {
  it.each([
    ["للبيع كامري 0555123456", "للبيع كامري"],
    ["كامري +966555123456 نظيف", "كامري نظيف"],
    ["كامري 055 512 3456 نظيف", "كامري نظيف"],
    ["كامري 055-512-3456", "كامري"],
    ["كامري ٠٥٥٥١٢٣٤٥٦ نظيف", "كامري نظيف"],
    ["جوال 5 5 5 1 2 3 4 5 6 للتواصل", "جوال للتواصل"],
    ["ارض 920012345", "ارض"],
  ])("%s", (raw, clean) => expect(sanitizeTitle(raw)).toBe(clean));

  it("keeps the short numbers a buyer needs", () => {
    expect(sanitizeTitle("كامري 2021 ماشي 150000 كم")).toBe("كامري 2021 ماشي 150000 كم");
    expect(sanitizeTitle("لاندكروزر 2020 2021 2022")).toBe("لاندكروزر 2020 2021 2022");
    expect(sanitizeTitle("شقة 3 غرف 120 متر")).toBe("شقة 3 غرف 120 متر");
  });

  // Review finding 1: every separator form between the digit groups.
  it.each([
    ["two spaces", "كامري 055  123  4567 نظيف"],
    ["spaced dashes", "كامري 055 - 123 - 4567 نظيف"],
    ["slashes", "كامري 055/123/4567 نظيف"],
    ["underscores", "كامري 055_123_4567 نظيف"],
    ["stars", "كامري 055*123*4567 نظيف"],
    ["commas", "كامري 055,123,4567 نظيف"],
    ["Arabic commas", "كامري 055،123،4567 نظيف"],
    ["en dashes, Arabic-Indic digits", "كامري ٠٥٥–١٢٣–٤٥٦٧ نظيف"],
    ["Persian digits", "كامري ۰۵۵ ۱۲۳ ۴۵۶۷ نظيف"],
    ["no-break spaces", "كامري 055\u00a0123\u00a04567 نظيف"],
    ["narrow no-break and thin spaces", "كامري 055\u202f123\u20094567 نظيف"],
    ["tatweel", "كامري 055ـ123ـ4567 نظيف"],
    ["mixed separators", "كامري 055 .-/ 123 _*_ 4567 نظيف"],
    ["brackets", "كامري (055)1234567 نظيف"],
    ["brackets and a space", "كامري (055) 123 4567 نظيف"],
    ["9200 number", "كامري 9200 12345 نظيف"],
    ["9200 number in three groups", "كامري 9200-12-345 نظيف"],
    ["800 number", "كامري 800 123 4567 نظيف"],
    ["+966 grouped", "كامري +966 55 123 4567 نظيف"],
    ["+966 with (0)", "كامري +966 (0) 55 123 4567 نظيف"],
    ["00966 grouped", "كامري 00966 55 123 4567 نظيف"],
    ["966 without a plus", "كامري 966-55-123-4567 نظيف"],
    ["no leading zero", "كامري 55 123 4567 نظيف"],
    ["landline", "كامري 011 234 5678 نظيف"],
    ["one digit per group", "كامري 0 5 5 1 2 3 4 5 6 7 نظيف"],
  ])("removes a phone written with %s", (_n, raw) => expect(sanitizeTitle(raw)).toBe("كامري نظيف"));

  it("a letter right before or after the number does not protect it", () => {
    expect(sanitizeTitle("كامري tel055 123 4567")).toBe("كامري tel");
    expect(sanitizeTitle("كامري جوال055 123 4567نظيف")).toBe("كامري جوال نظيف");
    expect(sanitizeTitle("كامري واتس0551234567")).toBe("كامري واتس");
  });

  it("a year or a price next to the number stays, the number goes", () => {
    expect(sanitizeTitle("كامري 2015 055 123 4567")).toBe("كامري 2015");
    expect(sanitizeTitle("كامري 055 123 4567 2015")).toBe("كامري 2015");
    expect(sanitizeTitle("كامري 25000 ريال 055-123-4567")).toBe("كامري 25000 ريال");
    expect(sanitizeTitle("055 123 4567 و 055/765/4321 كامري")).toBe("و كامري");
  });

  it.each([
    "كامري 2015", "كامري 2015 نظيف", "25000 ريال", "السعر 25000 ريال", "كامري 2015 2016", "موديل 2015 - 2016",
    "كامري 2015 السعر 25000 ريال", "كامري 2015 25000 ريال", "كامري 2015/2016", "شقة 3 غرف 2 حمام 120 متر",
    "ارض 900 متر 450000 ريال", "جنوط 20 انش 4 حبات 1500 ريال", "اكس 5 2012 2013", "ايفون 15 برو 256", "السعر 1,500 ريال",
    "لكزس 570 موديل 2020", "هايلكس 2019 2020 2021 غمارتين", "مولد 30 كيلو 380 فولت 2018",
  ])("keeps %s", (title) => expect(sanitizeTitle(title)).toBe(title));

  it("a wanted ad's requirements never carry a phone either", () => {
    const [l] = parseListingPage(`<script type="application/ld+json">${JSON.stringify({ mainEntity: { "@type": "ItemList", itemListElement: [{ item: { name: "مطلوب كامري 055/123/4567 نظيف", url: "https://haraj.com.sa/11100000009/x/" } }] } })}</script>`);
    expect(listingOpportunity(l).requirements).toBe("كامري نظيف");
    expect(JSON.stringify(listingOpportunity(l))).not.toMatch(/055|4567/);
  });

  it("returns '' when nothing usable is left, and caps the length", () => {
    expect(sanitizeTitle("0555123456")).toBe("");
    expect(sanitizeTitle(null)).toBe("");
    expect(sanitizeTitle("ا".repeat(500)).length).toBe(160);
  });
});

describe("listing URL", () => {
  it("keeps the published URL, and drops a slug that holds a phone-like run", () => {
    expect(pointerHarajUrl("https://haraj.com.sa/11100000001/كامري_2021/")).toBe("https://haraj.com.sa/11100000001/كامري_2021/");
    expect(pointerHarajUrl("https://haraj.com.sa/11100000001/كامري_2021")).toBe("https://haraj.com.sa/11100000001/كامري_2021/");
    expect(pointerHarajUrl("https://haraj.com.sa/11100000001/للبيع_0555123456/")).toBe("https://haraj.com.sa/11100000001/");
    expect(pointerHarajUrl("https://haraj.com.sa/11100000001/للبيع_055_512_3456/")).toBe("https://haraj.com.sa/11100000001/");
    expect(pointerHarajUrl("https://haraj.com.sa/11100000001/للبيع_٠٥٥٥١٢٣٤٥٦/")).toBe("https://haraj.com.sa/11100000001/");
    for (const slug of ["a_055__123__4567", "للبيع_055-123-4567", "للبيع_055.123.4567", "للبيع_٠٥٥–١٢٣–٤٥٦٧", "للبيع_9200_12345", "tel055_123_4567", "للبيع_(055)1234567", "للبيع_%D9%A0%D9%A5%D9%A5_123_4567", "x_+966_55_123_4567"]) {
      expect(pointerHarajUrl(`https://haraj.com.sa/11100000001/${slug}/`)).toBe("https://haraj.com.sa/11100000001/");
    }
    for (const slug of ["كامري_2015_2016", "كامري_2015_25000_ريال", "شقة_3_غرف_120_متر"]) {
      expect(pointerHarajUrl(`https://haraj.com.sa/11100000001/${slug}/`)).toBe(`https://haraj.com.sa/11100000001/${slug}/`);
    }
    expect(pointerHarajUrl("https://haraj.com.sa/11100000001")).toBe("https://haraj.com.sa/11100000001/");
    expect(harajListingId("https://haraj.com.sa/11100000001/anything/")).toBe("11100000001");
    expect(harajListingId("referral")).toBeNull();
    expect(stripPhoneRuns("a 0555123456 b").replace(/\s+/g, " ")).toBe("a b");
  });
  it.each([
    "https://haraj.com.sa/post/11100000001/", "https://haraj.com.sa/m/11100000001/", "http://haraj.com.sa/11100000001/",
    "https://evil.example/11100000001/", "https://haraj.com.sa.evil.example/11100000001/", "https://haraj.com.sa/11100000001/a/b/",
    "https://haraj.com.sa/11100000001/?x=1", "https://haraj.com.sa/11100000001/a\"b/", "javascript:alert(1)", "", null, 7,
  ])("refuses %s", (u) => expect(pointerHarajUrl(u)).toBeNull());

  it("only a pointer-shaped source becomes a link and a Haraj label", () => {
    expect(harajListingUrl("https://haraj.com.sa/11100000001/")).toBe("https://haraj.com.sa/11100000001/");
    expect(harajListingUrl("https://haraj.com.sa/11100000001/كامري_2021/")).toBe("https://haraj.com.sa/11100000001/كامري_2021/");
    for (const s of ["https://haraj.com.sa/11100000001/x/y/", "https://haraj.com.sa/post/11100000001/", "http://haraj.com.sa/11100000001/", "https://haraj.com.sa/11100000001/x/?q=1", "javascript:alert(1)//haraj.com.sa/11100000001/", "referral", "", null, undefined]) expect(harajListingUrl(s)).toBeNull();
    expect(sourceLabel("https://haraj.com.sa/11100000001/", "en")).toBe("Haraj");
    expect(sourceLabel("https://haraj.com.sa/11100000001/", "ar")).toBe("حراج");
    expect(sourceLabel("whatsapp", "en")).toBe("WhatsApp");
    expect(sourceLabel("https://other.example/1/", "en")).toBe("https://other.example/1/");
  });
});

describe("tags and the tag-page allow-list", () => {
  it("parses the env list: trimmed, unique, path-safe, capped", () => {
    expect(parseTags(" حراج السيارات , تويوتا,تويوتا,, ")).toEqual(["حراج السيارات", "تويوتا"]);
    expect(parseTags("a/b,../x,q?x=1,h#f,%2e%2e,api.haraj.com.sa,ok")).toEqual(["ok"]);
    expect(parseTags(undefined)).toEqual([]);
    expect(parseTags(Array.from({ length: 30 }, (_, i) => `t${i}`).join(","))).toHaveLength(MAX_TAGS_PER_RUN);
  });

  it("builds /tags/<tag>/ with the trailing slash", () => {
    expect(tagPageUrl("حراج السيارات")).toBe(`https://haraj.com.sa/tags/${encodeURIComponent("حراج السيارات")}/`);
  });

  it("allows tag pages only", () => {
    expect(isCollectableUrl(tagPageUrl("تويوتا"))).toBe(true);
    for (const u of [
      "https://haraj.com.sa/11100000001/slug/", "https://haraj.com.sa/post/1/", "https://haraj.com.sa/m/tags/x/",
      "https://haraj.com.sa/tags/x/2/", "https://haraj.com.sa/tags/x/?page=2", "https://haraj.com.sa/tags/x",
      "https://graphql.haraj.com.sa/tags/x/", "http://haraj.com.sa/tags/x/", "https://haraj.com.sa/search/x/", "nonsense",
    ]) expect(isCollectableUrl(u)).toBe(false);
  });
});

describe("robots.txt", () => {
  it("follows the * group of the real rule shape", () => {
    expect(isPathAllowed(HARAJ_ROBOTS_TXT, new URL(tagPageUrl("حراج السيارات")).pathname)).toBe(true);
    expect(isPathAllowed(HARAJ_ROBOTS_TXT, "/tags/تويوتا/")).toBe(true);
    for (const p of ["/post/123/", "/m/tags/x/", "/chat/1", "/prismic/a", "/s.php/x", "/fav.php"]) expect(isPathAllowed(HARAJ_ROBOTS_TXT, p)).toBe(false);
  });

  it("a Disallow covering tag pages blocks them, encoded or not", () => {
    expect(isPathAllowed("User-agent: *\nDisallow: /tags/", "/tags/x/")).toBe(false);
    expect(isPathAllowed("User-agent: *\nDisallow: /", "/tags/x/")).toBe(false);
    expect(isPathAllowed("User-agent: *\nDisallow: /tags/%D8%AA*", "/tags/تويوتا/")).toBe(false);
    expect(isPathAllowed("User-agent: *\nDisallow: /*/$", "/tags/x/")).toBe(false);
  });

  it("longest rule wins, Allow wins a tie, a group for our own token overrides *", () => {
    expect(isPathAllowed("User-agent: *\nDisallow: /tags/\nAllow: /tags/x/", "/tags/x/")).toBe(true);
    expect(isPathAllowed("User-agent: *\nDisallow: /tags/\nAllow: /tags/", "/tags/x/")).toBe(true);
    expect(isPathAllowed("User-agent: *\nAllow: /\n\nUser-agent: nexora-listing-collector\nDisallow: /", "/tags/x/")).toBe(false);
    expect(isPathAllowed("User-agent: googlebot\nDisallow: /\n\nUser-agent: *\nDisallow:", "/tags/x/")).toBe(true);
    expect(isPathAllowed("User-agent: a\nUser-agent: *\nDisallow: /tags/ # comment", "/tags/x/")).toBe(false);
  });
});

describe("robots.txt — precedence by decoded length (review finding 11)", () => {
  it("a percent-encoded pattern is ranked by what it decodes to", () => {
    // "/tags/%D8%AA" is 12 characters raw and 7 decoded; "/tags/تويو" is 10 either way.
    expect(isPathAllowed("User-agent: *\nDisallow: /tags/%D8%AA\nAllow: /tags/تويو", "/tags/تويوتا/")).toBe(true);
    expect(isPathAllowed("User-agent: *\nAllow: /tags/%D8%AA\nDisallow: /tags/تويو", "/tags/تويوتا/")).toBe(false);
    // Same pattern written both ways is a tie: Allow wins.
    expect(isPathAllowed("User-agent: *\nDisallow: /tags/%D8%AA\nAllow: /tags/ت", "/tags/تويوتا/")).toBe(true);
    expect(isPathAllowed("User-agent: *\nAllow: /tags/ت\nDisallow: /tags/%D8%AA", "/tags/تويوتا/")).toBe(true);
    expect(isPathAllowed("User-agent: *\nDisallow: /tags/%D8%AA%D9%88\nAllow: /tags/ت", "/tags/تويوتا/")).toBe(false);
  });
});

describe("want filter", () => {
  const camry: Listing = { url: "https://haraj.com.sa/11100000001/", title: "تويوتا كامري 2021 فل كامل", priceCents: 5850000, city: "الرياض" };
  const want = (over: Record<string, unknown> = {}) => ({
    id: "w1", category: "BUYER", status: "OPEN", currency: "SAR", requirements: "تويوتا كامري", budgetCents: 6000000, location: "الرياض", ...over,
  });

  it("a listing becomes a SHARED SELLER opportunity from existing fields only", () => {
    expect(listingOpportunity(camry)).toEqual({
      title: camry.title, category: "SELLER", offer: camry.title, budgetCents: 5850000, currency: "SAR",
      location: "الرياض", status: "OPEN", priority: "MEDIUM", source: camry.url, visibility: "SHARED",
    });
  });

  it("fits when every word of the want's requirements is in the title", () => {
    expect(fitsWant(camry, want())).toBe(true);
    expect(fitsWant(camry, want({ budgetCents: null, location: null }))).toBe(true);
  });

  it("does not fit on category + currency + status alone", () => {
    expect(fitsWant(camry, want({ requirements: "شقة للايجار" }))).toBe(false);
    expect(fitsWant(camry, want({ requirements: null }))).toBe(false);
  });

  it("only OPEN BUYER opportunities are wants", () => {
    for (const over of [{ category: "SELLER" }, { category: "INVESTOR" }, { status: "WON" }, { status: "ARCHIVED" }, { status: "MATCHED" }]) expect(fitsWant(camry, want(over))).toBe(false);
  });

  it("a price far from the want's budget does not fit; an unknown price does", () => {
    expect(fitsWant(camry, want({ budgetCents: 1000000 }))).toBe(false);
    expect(fitsWant({ ...camry, priceCents: null }, want({ budgetCents: 1000000 }))).toBe(true);
  });

  it("keepFitting drops everything no want asks for", () => {
    const flat: Listing = { url: "https://haraj.com.sa/11100000003/", title: "شقة للايجار حي النرجس", priceCents: null, city: null };
    expect(keepFitting([camry, flat], [want()])).toEqual([camry]);
    expect(keepFitting([camry, flat], [])).toEqual([]);
  });

  it("newListings drops stored and repeated URLs and caps a run", () => {
    const many = Array.from({ length: 40 }, (_, i) => ({ ...camry, url: `https://haraj.com.sa/1110000${String(i).padStart(4, "0")}/` }));
    expect(newListings([camry, camry], [])).toEqual([camry]);
    expect(newListings([camry], [camry.url, null])).toEqual([]);
    expect(newListings([camry], ["https://haraj.com.sa/11100000001/another_slug/"])).toEqual([]);
    expect(newListings([camry], ["referral", "https://haraj.com.sa/11100000002/"])).toEqual([camry]);
    expect(newListings(many, [])).toHaveLength(MAX_NEW_PER_RUN);
  });
});

describe("wanted or for sale (D68)", () => {
  const ad = (title: string, priceCents: number | null = null, n = 1): Listing => ({ url: `https://haraj.com.sa/3330000000${n}/`, title, priceCents, city: null });

  it("normalises alef/hamza forms, ta marbuta, alef maksura, tatweel and diacritics", () => {
    expect(normalizeArabic("أَبْغَى")).toBe("ابغي");
    expect(normalizeArabic("إعلان آخر ٱلسيارة")).toBe("اعلان اخر السياره");
    expect(normalizeArabic("مـطـلـوب")).toBe("مطلوب");
    expect(normalizeArabic("مسؤول دائم")).toBe("مسوول دايم");
    expect(normalizeArabic("Camry GLE")).toBe("camry gle");
  });

  it.each([
    "مطلوب كامري 2020", "مطلوبة شقة للايجار", "مـطـلـوب مولد", "ابحث عن ارض", "أبحث عن أرض", "ابغى جيب", "أبغى جيب", "ابغا جيب",
    "احتاج مكيف", "أحتاج مكيف", "محتاج سطحه", "ادور على كامري", "نبحث عن مستودع", "للجادين مطلوب كامري", "مَطْلُوب كامري", "مطلوب: كامري",
  ])("wanted: %s", (title) => expect(isWantedTitle(title)).toBe(true));

  it.each([
    "تويوتا كامري 2021 فل كامل", "كامري للبيع", "كامري نظيف المطلوب 50 الف", "مطلوب مشتري جاد كامري للبيع", "ابيع كامري", "ابي ابيع كامري",
    "كامري 2020 فل كامل نظيف جدا مطلوب 50 الف", "شقة للايجار", "",
  ])("for sale: %s", (title) => expect(isWantedTitle(title)).toBe(false));

  it("a wanted ad becomes a SHARED BUYER opportunity from existing fields only", () => {
    const wanted = ad("مطلوب تويوتا كامري 2021", 6000000);
    expect(listingSide(wanted)).toBe("BUYER");
    expect(listingOpportunity(wanted)).toEqual({
      title: wanted.title, category: "BUYER", requirements: "تويوتا كامري 2021", budgetCents: 6000000, currency: "SAR",
      location: null, status: "OPEN", priority: "MEDIUM", source: wanted.url, visibility: "SHARED",
    });
    expect(listingOpportunity(ad("مطلوب")).requirements).toBe("مطلوب");
  });

  const offer = (over: Record<string, unknown> = {}) => ({ id: "s1", category: "SELLER", status: "OPEN", currency: "SAR", offer: "كامري 2021 نظيف", budgetCents: 5800000, ...over });

  it("a wanted ad fits an OPEN SELLER opportunity on content and budget only", () => {
    expect(fitsWant(ad("مطلوب كامري", 6000000), offer())).toBe(true);
    expect(fitsWant(ad("مطلوب كامري"), offer())).toBe(true);
    expect(fitsWant(ad("مطلوب كامري", 1000000), offer())).toBe(false);
    expect(fitsWant(ad("مطلوب شقة للايجار"), offer())).toBe(false);
    // The marker word itself is not content.
    expect(fitsWant(ad("مطلوب شاحنة"), offer({ offer: "مطلوب مشترين لشقق" }))).toBe(false);
    for (const over of [{ category: "BUYER" }, { category: "INVESTOR" }, { status: "WON" }, { status: "MATCHED" }]) expect(fitsWant(ad("مطلوب كامري"), offer(over))).toBe(false);
  });

  it("word matching is Arabic-normalised for listings", () => {
    expect(fitsWant(ad("سيارة أمريكية للبيع"), { category: "BUYER", status: "OPEN", currency: "SAR", requirements: "سياره امريكيه" })).toBe(true);
    expect(fitsWant(ad("مطلوب شقّة مفروشة"), offer({ offer: "شقه مفروشه حي النرجس", budgetCents: null }))).toBe(true);
  });

  it("a partner's want needs ALL its words in the ad, not just one (D68)", () => {
    const want = { title: "مشتري كامري", category: "BUYER", requirements: "تويوتا كامري", budgetCents: null, currency: "SAR", status: "OPEN", priority: "MEDIUM", source: null, visibility: "SHARED" } as never;
    expect(fitsWant(ad("تويوتا كورولا 2026 للبيع", null, 1), want)).toBe(false);
    expect(fitsWant(ad("تويوتا كامري 2026 LE", null, 2), want)).toBe(true);
    expect(fitsWant(ad("كامري 2026 جديد", null, 3), want)).toBe(false);
  });

  it("two ads fit each other only as wanted ↔ for sale, and one shared word is not enough", () => {
    const wanted = ad("مطلوب تويوتا كامري 2021", null, 1);
    expect(listingsFit(wanted, ad("تويوتا كامري 2021 فل كامل", 5850000, 2))).toBe(true);
    expect(listingsFit(ad("تويوتا كامري 2021 فل كامل", 5850000, 2), wanted)).toBe(true);
    expect(listingsFit(wanted, ad("تويوتا هايلكس 2015", null, 3))).toBe(false); // one of three words
    expect(listingsFit(ad("مطلوب كامري", null, 4), ad("كامري نظيف", null, 5))).toBe(true); // a one-word request
    expect(listingsFit(ad("مطلوب تويوتا كامري", 1000000, 4), ad("تويوتا كامري", 5850000, 5))).toBe(false); // budget
    expect(listingsFit(wanted, ad("مطلوب تويوتا كامري 2021", null, 6))).toBe(false); // two wanted ads
    expect(listingsFit(ad("تويوتا كامري 2021", null, 7), ad("تويوتا كامري 2021 فل", null, 8))).toBe(false); // two for-sale ads
  });

  it("keepFitting keeps stored fits and in-run pairs, drops the rest", () => {
    const run = [ad("مطلوب تويوتا كامري 2021", null, 1), ad("تويوتا كامري 2021 فل كامل", null, 2), ad("مطلوب شقة للايجار", null, 3), ad("جنوط اصلية", null, 4), ad("مطلوب مولد كهرباء", null, 5)];
    expect(keepFitting(run, []).map(l => l.url)).toEqual([run[0].url, run[1].url]);
    expect(keepFitting(run, [offer({ offer: "مولد كهرباء ديزل", budgetCents: null })]).map(l => l.url)).toEqual([run[4].url, run[0].url, run[1].url]);
    expect(newListings(keepFitting(run, []), [run[1].url], [])).toEqual([]); // its pair is stored: nothing left to fit
  });

  it("scorePair: stored Haraj pairs follow the same rule; other pairs are untouched", () => {
    const stored = (l: Listing) => ({ ...listingOpportunity(l), id: l.url });
    expect(scorePair(stored(ad("مطلوب تويوتا كامري 2021", null, 1)), stored(ad("تويوتا هايلكس 2015", null, 2))).suggest).toBe(false);
    expect(scorePair(stored(ad("مطلوب تويوتا كامري 2021", null, 1)), stored(ad("تويوتا كامري 2021 فل", null, 2))).suggest).toBe(true);
    const plain = { category: "BUYER", status: "OPEN", currency: "SAR" };
    expect(scorePair(plain, { ...plain, category: "SELLER" }).suggest).toBe(true);
  });
});

describe("budget rule for Haraj-sourced pairs (D68, review finding 4)", () => {
  const SAR = (n: number) => n * 100;
  const forSale = (priceCents: number | null, n = 1): Listing => ({ url: `https://haraj.com.sa/4440000000${n}/`, title: "تويوتا كامري 2021 نظيف", priceCents, city: null });
  const wantedAd = (priceCents: number | null, n = 2): Listing => ({ url: `https://haraj.com.sa/4440000000${n}/`, title: "مطلوب تويوتا كامري", priceCents, city: null });
  const want = (budgetCents: number | null) => ({ id: "w", category: "BUYER", status: "OPEN", currency: "SAR", requirements: "تويوتا كامري", budgetCents });
  const offer = (budgetCents: number | null) => ({ id: "s", category: "SELLER", status: "OPEN", currency: "SAR", offer: "تويوتا كامري 2021", budgetCents });

  it("an ad priced at or under the buyer's budget fits, however far under", () => {
    expect(fitsWant(forSale(SAR(20_000)), want(SAR(60_000)))).toBe(true); // ratio 0.33 — was dropped
    expect(fitsWant(forSale(SAR(500)), want(SAR(60_000)))).toBe(true);
    expect(fitsWant(forSale(SAR(60_000)), want(SAR(60_000)))).toBe(true);
    expect(fitsWant(forSale(1), want(SAR(60_000)))).toBe(true);
  });

  it("above the budget the old ratio is the upper bound", () => {
    expect(fitsWant(forSale(SAR(100_000)), want(SAR(60_000)))).toBe(true); // 0.6
    expect(fitsWant(forSale(SAR(150_000)), want(SAR(60_000)))).toBe(true); // exactly 0.4
    expect(fitsWant(forSale(SAR(150_001)), want(SAR(60_000)))).toBe(false);
    expect(fitsWant(forSale(SAR(600_000)), want(SAR(60_000)))).toBe(false);
  });

  it("the buyer is the BUYER side whichever way round the pair is given", () => {
    // A wanted ad (buyer) against a partner's offer (seller).
    expect(fitsWant(wantedAd(SAR(60_000)), offer(SAR(20_000)))).toBe(true);
    expect(fitsWant(wantedAd(SAR(20_000)), offer(SAR(60_000)))).toBe(false);
    expect(listingsFit(wantedAd(SAR(60_000)), forSale(SAR(20_000)))).toBe(true);
    expect(listingsFit(forSale(SAR(20_000)), wantedAd(SAR(60_000)))).toBe(true);
    expect(listingsFit(wantedAd(SAR(20_000)), forSale(SAR(60_000)))).toBe(false);
    const stored = (l: Listing) => ({ ...listingOpportunity(l), id: l.url });
    expect(scorePair(stored(forSale(SAR(20_000))), want(SAR(60_000))).suggest).toBe(true);
    expect(scorePair(want(SAR(60_000)), stored(forSale(SAR(20_000)))).suggest).toBe(true);
    expect(scorePair(want(SAR(20_000)), stored(forSale(SAR(60_000)))).suggest).toBe(false);
  });

  it("an unknown amount on either side still skips the gate", () => {
    expect(fitsWant(forSale(null), want(SAR(60_000)))).toBe(true);
    expect(fitsWant(forSale(SAR(900_000)), want(null))).toBe(true);
  });

  it("ordinary pairs are scored exactly as the engine scores them", () => {
    const buyer = { id: "b", category: "BUYER", status: "OPEN", currency: "SAR", requirements: "تويوتا كامري", budgetCents: SAR(60_000) };
    const seller = { id: "s", category: "SELLER", status: "OPEN", currency: "SAR", offer: "تويوتا كامري 2021", budgetCents: SAR(20_000) };
    const pair = scorePair(buyer, seller);
    const engine = scoreOpposites(buyer, seller);
    expect(pair).toEqual({ ...engine, suggest: engine.score >= SUGGESTION_THRESHOLD });
    expect(pair.reasons.find(r => r.key === "budgetAlign")?.matched).toBe(false);
    // The score itself is the engine's for a Haraj pair too — only the gate differs.
    const stored = { ...listingOpportunity(forSale(SAR(20_000))), id: "h" };
    expect(scorePair(buyer, stored).score).toBe(scoreOpposites({ ...buyer, requirements: normalizeArabic(buyer.requirements) }, { ...stored, requirements: null, offer: normalizeArabic(stored.offer!) }).score);
  });
});

describe("looksLikeChallenge", () => {
  it("spots a bot challenge page", () => {
    expect(looksLikeChallenge("<html><div class=\"g-recaptcha\"></div></html>")).toBe(true);
    expect(looksLikeChallenge("<html>no listings today</html>")).toBe(false);
  });
});
