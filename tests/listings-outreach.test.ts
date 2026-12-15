/**
 * Unit tests — one-tap message about a Haraj ad (D69): phone normalisation,
 * the message text and when it applies. Synthetic data only.
 */
import { describe, expect, it } from "vitest";
import { harajMessage, harajOutreach, whatsappDigits, whatsappLink } from "@/lib/listings/outreach";

describe("whatsappDigits", () => {
  it.each([
    ["0501234567", "966501234567"], ["050 123 4567", "966501234567"], ["050-123-4567", "966501234567"], ["501234567", "966501234567"],
    ["+966501234567", "966501234567"], ["+966 50 123 4567", "966501234567"], ["00966501234567", "966501234567"], ["966501234567", "966501234567"],
    ["+966 (0)50 123 4567", "966501234567"], ["9660501234567", "966501234567"], ["٠٥٠١٢٣٤٥٦٧", "966501234567"], ["0112345678", "966112345678"],
    ["+971 50 123 4567", "971501234567"], ["0044 20 7946 0958", "442079460958"], ["+1 (415) 555-0100", "14155550100"],
  ])("%s → %s", (phone, digits) => expect(whatsappDigits(phone)).toBe(digits));

  it.each([null, undefined, "", "   ", "12345", "050123456", "05012345678", "4155550100", "+0501234567", "+96650123", "+966501234567 ext 12", "واتساب فقط", "+1234567890123456"])(
    "not usable: %j", (phone) => expect(whatsappDigits(phone)).toBeNull());
});

describe("harajMessage", () => {
  const base = { contactName: "Fahad", title: "تويوتا كامري 2021 فل كامل", priceCents: 6250000, currency: "SAR", city: "الرياض", url: "https://haraj.com.sa/11999000111/camry/" };

  it("EN: greeting, sentence, title, price, city, link", () => {
    expect(harajMessage({ ...base, lang: "en" })).toBe(
      "Hello Fahad,\nI found an ad that fits what you are looking for:\nتويوتا كامري 2021 فل كامل\nPrice: SAR 62,500\nCity: الرياض\nhttps://haraj.com.sa/11999000111/camry/");
  });

  it("AR: the same in Arabic", () => {
    expect(harajMessage({ ...base, lang: "ar", contactName: "فهد" })).toBe(
      "السلام عليكم فهد،\nوجدت إعلانًا يناسب طلبك:\nتويوتا كامري 2021 فل كامل\nالسعر: ر.س ٦٢٬٥٠٠\nالمدينة: الرياض\nhttps://haraj.com.sa/11999000111/camry/");
  });

  it("leaves out an unknown price, city and name", () => {
    expect(harajMessage({ ...base, lang: "en", priceCents: null, city: null, contactName: null })).toBe(
      "Hello,\nI found an ad that fits what you are looking for:\nتويوتا كامري 2021 فل كامل\nhttps://haraj.com.sa/11999000111/camry/");
    expect(harajMessage({ ...base, lang: "en", priceCents: 0, city: "  " })).not.toMatch(/Price|City/);
  });

  it("keeps halalas exact", () => {
    expect(harajMessage({ ...base, lang: "en", priceCents: 6250050 })).toContain("Price: SAR 62,500.50");
  });

  it("a wanted ad is worded for the one who offers", () => {
    expect(harajMessage({ ...base, lang: "en", wanted: true })).toContain("I found someone asking for what you offer:");
    expect(harajMessage({ ...base, lang: "ar", wanted: true })).toContain("وجدت طلبًا يناسب عرضك:");
  });
});

describe("harajOutreach", () => {
  const ad = { title: "تويوتا كامري 2021", category: "SELLER", budgetCents: 6250000, currency: "SAR", location: "الرياض", source: "https://haraj.com.sa/11999000111/camry/", contact: null };
  const want = { title: "Camry for Fahad", category: "BUYER", budgetCents: 7500000, currency: "SAR", location: "Riyadh", source: null, contact: { name: "Fahad", nameAr: "فهد", phone: "0501234567" } };

  it("builds a wa.me link to the contact, whichever side is the ad", () => {
    const out = harajOutreach(want, ad, "en")!;
    expect(out.message).toContain("Hello Fahad,");
    expect(out.message).toContain("https://haraj.com.sa/11999000111/camry/");
    expect(out.href).toBe(whatsappLink("966501234567", out.message));
    expect(out.href!.startsWith("https://wa.me/966501234567?text=Hello%20Fahad%2C%0A")).toBe(true);
    expect(decodeURIComponent(out.href!.split("?text=")[1])).toBe(out.message);
    expect(harajOutreach(ad, want, "en")).toEqual(out);
  });

  it("uses the Arabic name in Arabic, and the plain name when there is none", () => {
    expect(harajOutreach(want, ad, "ar")!.message).toContain("السلام عليكم فهد،");
    expect(harajOutreach({ ...want, contact: { name: "Fahad", phone: "0501234567" } }, ad, "ar")!.message).toContain("السلام عليكم Fahad،");
  });

  it("no usable phone: the message without a link", () => {
    const out = harajOutreach({ ...want, contact: { name: "Fahad", phone: "call the office" } }, ad, "en")!;
    expect(out.href).toBeNull();
    expect(out.message).toContain("Hello Fahad,");
    expect(harajOutreach({ ...want, contact: { name: "Fahad" } }, ad, "en")!.href).toBeNull();
  });

  it("does not apply without a visible contact, without a Haraj side, or between two ads", () => {
    expect(harajOutreach({ ...want, contact: null }, ad, "en")).toBeNull();
    expect(harajOutreach(want, { ...ad, source: "Referral" }, "en")).toBeNull();
    expect(harajOutreach({ ...want, source: "https://haraj.com.sa/11999000222/x/" }, ad, "en")).toBeNull();
  });

  it("a wanted ad: the message goes to the contact who offers", () => {
    const wantedAd = { ...ad, category: "BUYER", title: "مطلوب كامري" };
    const offer = { ...want, category: "SELLER" };
    expect(harajOutreach(offer, wantedAd, "en")!.message).toContain("I found someone asking for what you offer:");
  });
});
