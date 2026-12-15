/**
 * Unit tests — best-first order and reason line for matches with a Haraj ad
 * (D69). Synthetic records only; nothing here touches the network.
 */
import { describe, expect, it } from "vitest";
import { cityKeys, compareHarajFit, harajFit, harajReason, orderHarajBestFirst, sameCity, type HarajFit } from "@/lib/listings/rank";

const SAR = (n: number) => n * 100;
const want = (over: Record<string, unknown> = {}) => ({ id: "w", category: "BUYER", currency: "SAR", budgetCents: SAR(75000), location: "Riyadh", source: null, createdAt: "2026-12-01T00:00:00Z", ...over });
const ad = (n: number, priceCents: number | null, city: string | null = null, createdAt = "2026-12-10T00:00:00Z") =>
  ({ id: `ad${n}`, category: "SELLER", currency: "SAR", budgetCents: priceCents, location: city, source: `https://haraj.com.sa/1100000000${n}/x/`, createdAt });
const fit = (over: Partial<HarajFit> = {}): HarajFit => ({ priceCents: null, savingCents: null, currency: "SAR", sameCity: false, adAt: 0, ...over });

describe("cities", () => {
  it.each([
    ["الرياض", "riyadh"], ["رياض", "riyadh"], ["Riyadh", "riyadh"], ["RIYADH, KSA", "riyadh"], ["حي النرجس - الرياض", "riyadh"],
    ["جدة", "jeddah"], ["جده", "jeddah"], ["Jeddah", "jeddah"], ["مكة", "makkah"], ["مكه المكرمة", "makkah"], ["Makkah", "makkah"], ["Mecca", "makkah"],
    ["المدينة", "madinah"], ["المدينة المنورة", "madinah"], ["Madinah", "madinah"], ["الدمام", "dammam"], ["Dammam", "dammam"],
    ["الخبر", "khobar"], ["Al Khobar", "khobar"], ["الطائف", "taif"], ["Taif", "taif"], ["تبوك", "tabuk"], ["Tabuk", "tabuk"],
    ["بريدة", "buraydah"], ["بريده", "buraydah"], ["Buraydah", "buraydah"], ["أبها", "abha"], ["ابها", "abha"], ["Abha", "abha"],
    ["حائل", "hail"], ["حايل", "hail"], ["Hail", "hail"], ["جازان", "jizan"], ["Jizan", "jizan"], ["نجران", "najran"], ["Najran", "najran"],
    ["الجبيل", "jubail"], ["Jubail", "jubail"], ["ينبع", "yanbu"], ["Yanbu", "yanbu"], ["الأحساء", "ahsa"], ["الاحساء", "ahsa"], ["Al-Ahsa", "ahsa"],
    ["خميس مشيط", "khamis-mushait"], ["Khamis Mushait", "khamis-mushait"], ["القصيم", "qassim"], ["Qassim", "qassim"],
  ])("%s → %s", (text, key) => expect([...cityKeys(text)]).toEqual([key]));

  it("reads whole words only, and unknown places are nothing", () => {
    expect(cityKeys("مدينة الرياض")).toEqual(new Set(["riyadh"])); // "مدينة" is not Madinah
    expect(cityKeys("خميس")).toEqual(new Set());
    expect(cityKeys("الرياضة")).toEqual(new Set());
    expect(cityKeys("Dubai")).toEqual(new Set());
    expect(cityKeys(null)).toEqual(new Set());
    expect(cityKeys("Riyadh / Dammam")).toEqual(new Set(["riyadh", "dammam"]));
  });

  it("same city across spellings and languages; unknown cities do not count", () => {
    expect(sameCity("Riyadh", "الرياض")).toBe(true);
    expect(sameCity("جده", "Jeddah")).toBe(true);
    expect(sameCity("Riyadh / Dammam", "الدمام")).toBe(true);
    expect(sameCity("Riyadh", "جدة")).toBe(false);
    expect(sameCity("Dubai", "Dubai")).toBe(false);
    expect(sameCity(null, "الرياض")).toBe(false);
  });
});

describe("harajFit", () => {
  it("is null for a pair with no Haraj side", () => {
    expect(harajFit(want(), { ...ad(1, SAR(1000)), source: "Referral" })).toBeNull();
  });

  it("reads saving, city and the ad's date from the pair, in either order", () => {
    const expected = { priceCents: SAR(62500), savingCents: SAR(12500), currency: "SAR", sameCity: true, adAt: Date.parse("2026-12-10T00:00:00Z") };
    expect(harajFit(want(), ad(1, SAR(62500), "الرياض"))).toEqual(expected);
    expect(harajFit(ad(1, SAR(62500), "الرياض"), want())).toEqual(expected);
  });

  it("saving is unknown without a price, without a budget, or across currencies", () => {
    expect(harajFit(want(), ad(1, null))).toMatchObject({ priceCents: null, savingCents: null });
    expect(harajFit(want(), ad(1, 0))).toMatchObject({ priceCents: null, savingCents: null });
    expect(harajFit(want({ budgetCents: null }), ad(1, SAR(500)))).toMatchObject({ priceCents: SAR(500), savingCents: null });
    expect(harajFit(want({ currency: "USD" }), ad(1, SAR(500)))).toMatchObject({ priceCents: SAR(500), savingCents: null });
  });

  it("over budget is a negative saving, in integer minor units", () => {
    expect(harajFit(want(), ad(1, 7700050))).toMatchObject({ savingCents: -200050 });
  });
});

describe("order", () => {
  const order = (...fits: HarajFit[]) => [...fits].sort(compareHarajFit);

  it("within budget, then over budget, then a price with no budget, then no price", () => {
    const [within, over, priced, none] = [fit({ priceCents: 1, savingCents: 0 }), fit({ priceCents: 1, savingCents: -1 }), fit({ priceCents: 1 }), fit()];
    expect(order(none, priced, over, within)).toEqual([within, over, priced, none]);
  });

  it("the same city goes first inside one price group, never across groups", () => {
    const [nearSmall, farBig] = [fit({ priceCents: 1, savingCents: 100, sameCity: true }), fit({ priceCents: 1, savingCents: 900 })];
    expect(order(farBig, nearSmall)).toEqual([nearSmall, farBig]);
    const overNear = fit({ priceCents: 1, savingCents: -100, sameCity: true });
    expect(order(overNear, farBig)).toEqual([farBig, overNear]);
  });

  it("bigger saving first; smaller excess first; lower price first when there is no budget", () => {
    expect(order(fit({ priceCents: 1, savingCents: 100 }), fit({ priceCents: 1, savingCents: 900 })).map(f => f.savingCents)).toEqual([900, 100]);
    expect(order(fit({ priceCents: 1, savingCents: -900 }), fit({ priceCents: 1, savingCents: -100 })).map(f => f.savingCents)).toEqual([-100, -900]);
    expect(order(fit({ priceCents: 900 }), fit({ priceCents: 100 })).map(f => f.priceCents)).toEqual([100, 900]);
  });

  it("the newer ad breaks a tie", () => {
    expect(order(fit({ adAt: 1 }), fit({ adAt: 5 }), fit({ adAt: 3 })).map(f => f.adAt)).toEqual([5, 3, 1]);
  });

  it("orders real pairs best first", () => {
    const w = want();
    const ads = [
      ad(1, null, "الرياض"),            // no price
      ad(2, SAR(80000), "الرياض"),      // over budget
      ad(3, SAR(70000), "جدة"),         // 5,000 under, elsewhere
      ad(4, SAR(72000), "الرياض"),      // 3,000 under, same city
      ad(5, SAR(60000), "Riyadh"),      // 15,000 under, same city
    ];
    const sorted = [...ads].sort((x, y) => compareHarajFit(harajFit(w, x)!, harajFit(w, y)!));
    expect(sorted.map(a => a.id)).toEqual(["ad5", "ad4", "ad3", "ad2", "ad1"]);
  });

  it("moves only the Haraj rows, inside their group, and is stable", () => {
    type Row = { id: string; status: string; fit: HarajFit | null };
    const rows: Row[] = [
      { id: "accepted-plain", status: "ACCEPTED", fit: null },
      { id: "accepted-haraj", status: "ACCEPTED", fit: fit() },
      { id: "plain-90", status: "SUGGESTED", fit: null },
      { id: "haraj-over", status: "SUGGESTED", fit: fit({ priceCents: 1, savingCents: -5 }) },
      { id: "plain-70", status: "SUGGESTED", fit: null },
      { id: "haraj-best", status: "SUGGESTED", fit: fit({ priceCents: 1, savingCents: 50 }) },
      { id: "haraj-tie-a", status: "SUGGESTED", fit: fit() },
      { id: "haraj-tie-b", status: "SUGGESTED", fit: fit() },
    ];
    const out = orderHarajBestFirst(rows, r => r.fit, r => r.status);
    expect(out.map(r => r.id)).toEqual(["accepted-plain", "accepted-haraj", "plain-90", "haraj-best", "plain-70", "haraj-over", "haraj-tie-a", "haraj-tie-b"]);
    expect(rows[3].id).toBe("haraj-over"); // input untouched
  });
});

describe("reason line", () => {
  it("says the saving and the city in plain words, EN and AR", () => {
    const f = fit({ priceCents: SAR(62500), savingCents: SAR(12500), sameCity: true });
    expect(harajReason(f, "en")).toBe("SAR 12,500 under budget · same city");
    expect(harajReason(f, "ar")).toBe("أقل من الميزانية بـ ر.س ١٢٬٥٠٠ · نفس المدينة");
  });

  it("covers at budget, over budget, a bare price and no price", () => {
    expect(harajReason(fit({ priceCents: 1, savingCents: 0 }), "en")).toBe("at budget");
    expect(harajReason(fit({ priceCents: 1, savingCents: 0 }), "ar")).toBe("بسعر الميزانية");
    expect(harajReason(fit({ priceCents: 1, savingCents: -SAR(2000) }), "en")).toBe("SAR 2,000 over budget");
    expect(harajReason(fit({ priceCents: 1, savingCents: -SAR(2000) }), "ar")).toBe("أعلى من الميزانية بـ ر.س ٢٬٠٠٠");
    expect(harajReason(fit({ priceCents: SAR(4000), sameCity: true }), "en")).toBe("SAR 4,000 · same city");
    expect(harajReason(fit(), "en")).toBe("price not listed");
    expect(harajReason(fit({ sameCity: true }), "ar")).toBe("السعر غير مذكور · نفس المدينة");
  });
});
