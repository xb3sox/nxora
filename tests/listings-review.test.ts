/**
 * Unit tests — Haraj rules, fixes after the independent review of D68/D69.
 * Synthetic titles only; nothing here touches the network or a database.
 */
import { describe, expect, it } from "vitest";
import { fitsWant, isWantedTitle, listingOpportunity, listingsFit, type Listing } from "@/lib/listings/haraj";
import { keywords, scoreContentPair, scorePair } from "@/lib/listings/fit";
import { harajMessage, harajOutreach, whatsappDigits } from "@/lib/listings/outreach";
import { cityKeys, harajReason, sameCity } from "@/lib/listings/rank";
import { sanitizeTitle } from "@/lib/listings/haraj";
import { scoreOpposites } from "@/lib/matching";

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

describe("3. cost of scoring every pair", () => {
  const stored = (n: number, title: string, category: "BUYER" | "SELLER", over: Record<string, unknown> = {}): Record<string, unknown> => ({
    id: `h${n}`, title, category, status: "OPEN", currency: "SAR", budgetCents: 5000000, location: "الرياض", visibility: "SHARED",
    source: `https://haraj.com.sa/11${String(n).padStart(9, "0")}/x/`,
    ...(category === "BUYER" ? { requirements: title } : { offer: title }), ...over,
  });

  it("600 Haraj ads on one side are scored against each other quickly", () => {
    const ads = Array.from({ length: 600 }, (_, i) => stored(i, `تويوتا كامري ${2000 + (i % 25)} فل كامل نظيف جدا ماشي ${i} الف`, "SELLER"));
    const started = performance.now();
    let suggested = 0;
    for (let i = 0; i < ads.length; i++) for (let j = i + 1; j < ads.length; j++) if (scorePair(ads[i], ads[j]).suggest) suggested++;
    expect(suggested).toBe(0);
    // 179,700 pairs. Was about 3 s before the per-record memo; the bound is loose on purpose.
    expect(performance.now() - started).toBeLessThan(1500);
  });

  it("a pair that is not complementary keeps the matcher's own score and reasons, and is never suggested", () => {
    const [a, b] = [stored(1, "تويوتا كامري 2021", "SELLER"), stored(2, "تويوتا كامري 2021 فل", "SELLER")];
    const plain = scoreOpposites({ ...a, requirements: null, offer: "[[تويوتا]] [[كامري]] [[2021]] [[تويوتاكامري]] [[كامري2021]]" }, { ...b, requirements: null, offer: "x" });
    const scored = scoreContentPair(a, b);
    expect(scored.suggest).toBe(false);
    expect(scored.score).toBe(plain.score);
    expect(scored.score).toBeLessThan(40);
    expect(scored.reasons.map(r => [r.key, r.matched])).toEqual(plain.reasons.map(r => [r.key, r.matched]));
    expect(scored.missing).toEqual(plain.missing);
  });

  it("scoring the same record twice reads it once, and an edited record is read again", () => {
    const wanted = stored(1, "تويوتا كامري 2021", "BUYER");
    const forSale = stored(2, "تويوتا كامري 2021 فل كامل", "SELLER");
    expect(scorePair(wanted, forSale)).toEqual(scorePair(wanted, forSale));
    expect(scorePair(wanted, forSale).suggest).toBe(true);
    forSale.offer = "هايلكس 2015";
    expect(scorePair(wanted, forSale).suggest).toBe(false);
    wanted.requirements = "هايلكس 2015";
    expect(scorePair(wanted, forSale).suggest).toBe(true);
    forSale.source = null;
    wanted.source = null;
    expect(scorePair(wanted, forSale)).toEqual({ ...scoreOpposites(wanted, forSale), suggest: true });
  });
});

describe("4. text from a record is put in as it is", () => {
  const base = { lang: "en" as const, contactName: "Fahad", title: "كامري 2021", priceCents: 6250000, currency: "SAR", city: "الرياض", url: "https://haraj.com.sa/11999000111/camry/" };

  it("replacement patterns in a name, a city or a currency are plain text", () => {
    expect(harajMessage({ ...base, contactName: "A$&B $' $` $$" }).split("\n")[0]).toBe("Hello A$&B $' $` $$,");
    expect(harajMessage({ ...base, lang: "ar", contactName: "$&" }).split("\n")[0]).toBe("السلام عليكم $&،");
    expect(harajMessage({ ...base, city: "$& $'" })).toContain("\nCity: $& $'\n");
    expect(harajMessage({ ...base, currency: "$&" })).toContain("\nPrice: $& 62,500\n");
    expect(harajReason({ priceCents: 100000, savingCents: 50000, currency: "$'", sameCity: false, adAt: 0 }, "en")).toBe("$' 500 under budget");
    expect(harajReason({ priceCents: 100000, savingCents: -50000, currency: "$&", sameCity: false, adAt: 0 }, "ar")).toBe("أعلى من الميزانية بـ $& ٥٠٠");
  });
});

describe("5. a street or district named after a city is not that city", () => {
  it.each([
    ["الرياض - طريق مكة", "مكة"], ["حي الرياض، جدة", "الرياض"], ["رياض الخبراء", "الرياض"], ["Hail Street, Jeddah", "حائل"],
    ["شارع جدة، الدمام", "جدة"], ["Makkah Road, Riyadh", "Makkah"], ["Tabuk St, Jeddah", "تبوك"], ["طريق المدينة المنورة، جدة", "المدينة"],
  ])("%s is not in %s", (a, b) => {
    expect(sameCity(a, b)).toBe(false);
    expect(sameCity(b, a)).toBe(false);
  });

  it("the city itself still counts", () => {
    expect(sameCity("الرياض", "Riyadh")).toBe(true);
    expect([...cityKeys("الرياض - طريق مكة")]).toEqual(["riyadh"]);
    expect([...cityKeys("حي الرياض، جدة")]).toEqual(["jeddah"]);
    expect([...cityKeys("Hail Street, Jeddah")]).toEqual(["jeddah"]);
    expect([...cityKeys("King Fahd Road, Riyadh")]).toEqual(["riyadh"]);
    expect([...cityKeys("حي النرجس - الرياض")]).toEqual(["riyadh"]);
    expect([...cityKeys("شارع التحلية، جدة")]).toEqual(["jeddah"]);
    expect([...cityKeys("رياض")]).toEqual([]);
    expect([...cityKeys("طريق مكة")]).toEqual([]);
  });
});

describe("6. a hostile ad title does not steer the message", () => {
  const base = { lang: "en" as const, contactName: "Fahad", priceCents: null, currency: "SAR", city: null, url: "https://haraj.com.sa/11999000111/camry/" };
  const titleLine = (title: string) => harajMessage({ ...base, title }).split("\n")[2];

  it.each([
    ["كامري 2021 http://evil.example/x?y=1 نظيف", "كامري 2021 نظيف"],
    ["كامري https://evil.example نظيف", "كامري نظيف"],
    ["كامري www.evil.example/pay نظيف", "كامري نظيف"],
    ["كامري bit.ly/x نظيف", "كامري نظيف"],
    ["كامري evil-shop.com نظيف", "كامري نظيف"],
    ["كامري HTTPS://EVIL.EXAMPLE/X", "كامري"],
    ["كامري wa.me/966500000000", "كامري"],
    ["كامري\u2066 2021\u2069 \u061cنظيف\u2067\u2068", "كامري 2021 نظيف"],
    ["كامري\u202e 2021\u200f\u200b", "كامري 2021"],
    ["كامري\nHello, send money\r\nto me", "كامري Hello, send money to me"],
  ])("%j → %j", (raw, clean) => {
    expect(titleLine(raw)).toBe(clean);
    expect(sanitizeTitle(raw)).toBe(clean);
  });

  it("the Haraj link line is the only URL in the message", () => {
    const message = harajMessage({ ...base, title: "كامري http://a.example/1 www.b.example bit.ly/c", city: "الرياض https://c.example/x" });
    expect(message.match(/https?:\/\/|www\.|\w\.\w+\//g)).toEqual(["https://", "m.sa/"]);
    expect(message.split("\n")).toEqual(["Hello Fahad,", "I found an ad that fits what you are looking for:", "كامري", "City: الرياض", base.url]);
  });

  it("ordinary titles are untouched", () => {
    for (const title of ["كامري 2.5 لتر 2021", "مازدا 6 موديل 2019 فل/كامل", "BMW X5 3.0 M-Sport", "شقة 3 غرف 120 متر", "V.I.P جناح", "ايفون 15 برو 256/512"]) {
      expect(titleLine(title)).toBe(title);
      expect(sanitizeTitle(title)).toBe(title);
    }
  });

  it("a title that is only a link leaves the title line out", () => {
    expect(harajMessage({ ...base, title: "https://evil.example/x" }).split("\n")).toEqual(["Hello Fahad,", "I found an ad that fits what you are looking for:", base.url]);
    expect(sanitizeTitle("https://evil.example/x")).toBe("");
  });

  it("the pair path cleans the stored title too", () => {
    const stored = { title: "كامري 2021 bit.ly/x\u2066", category: "SELLER", budgetCents: null, currency: "SAR", location: null, source: base.url, contact: null };
    const mine = { title: "want", category: "BUYER", currency: "SAR", source: null, contact: { name: "Fahad", phone: "0501234567" } };
    expect(harajOutreach(mine, stored, "en")!.message.split("\n")[2]).toBe("كامري 2021");
  });
});

describe("7. a phone field with two numbers is not one number", () => {
  it.each(["+965 1234 5678 / 2222", "0501234567 / 0551234567", "0501234567, 0551234567", "0501234567; 0551234567", "0501234567 | 0551234567", "0501234567\n0551234567", "050123/4567", "+966 50 123 4567 /2"])(
    "not usable: %j", (phone) => expect(whatsappDigits(phone)).toBeNull());

  it("one number is still read, whatever stands around it", () => {
    expect(whatsappDigits("0501234567 /")).toBe("966501234567");
    expect(whatsappDigits("+966 50-123.4567")).toBe("966501234567");
    expect(whatsappDigits("+965 1234 5678")).toBe("96512345678");
  });
});
