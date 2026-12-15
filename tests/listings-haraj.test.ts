/**
 * Unit tests — Haraj listing collector, pure rules (D67): pointer-only
 * parsing, phone stripping, robots.txt, the tag-page allow-list and the
 * want filter. Fixture is synthetic (tests/fixtures/haraj-tag-page.ts).
 */
import { describe, expect, it } from "vitest";
import {
  fitsWant, isCollectableUrl, isPathAllowed, keepFitting, listingOpportunity, looksLikeChallenge,
  MAX_NEW_PER_RUN, MAX_TAGS_PER_RUN, newListings, parseListingPage, parseTags, sanitizeTitle, tagPageUrl,
  type Listing,
} from "@/lib/listings/haraj";
import { harajListingId, harajListingUrl, pointerHarajUrl, stripPhoneRuns } from "@/lib/listings/haraj-url";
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

describe("want filter", () => {
  const camry: Listing = { url: "https://haraj.com.sa/11100000001/", title: "تويوتا كامري 2021 فل كامل", priceCents: 5850000, city: "الرياض" };
  const want = (over: Record<string, unknown> = {}) => ({
    id: "w1", category: "BUYER", status: "OPEN", currency: "SAR", requirements: "كامري موديل حديث", budgetCents: 6000000, location: "الرياض", ...over,
  });

  it("a listing becomes a SHARED SELLER opportunity from existing fields only", () => {
    expect(listingOpportunity(camry)).toEqual({
      title: camry.title, category: "SELLER", offer: camry.title, budgetCents: 5850000, currency: "SAR",
      location: "الرياض", status: "OPEN", priority: "MEDIUM", source: camry.url, visibility: "SHARED",
    });
  });

  it("fits when a word of the want's requirements is in the title", () => {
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

describe("looksLikeChallenge", () => {
  it("spots a bot challenge page", () => {
    expect(looksLikeChallenge("<html><div class=\"g-recaptcha\"></div></html>")).toBe(true);
    expect(looksLikeChallenge("<html>no listings today</html>")).toBe(false);
  });
});
