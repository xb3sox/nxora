/**
 * Unit tests — src/lib/matching-i18n.ts (pure, bilingual renderer for the
 * deterministic matching engine's stable keys).
 *
 * Contract under test:
 *  - Every key src/lib/matching.ts can emit — 18 detail/missing template keys,
 *    4 action keys, 7 criterion keys — resolves to a NON-EMPTY string in BOTH
 *    en and ar through the exported renderers (matchDetailText /
 *    matchActionText / matchCriterionLabel).
 *  - Interpolation params substitute: {a}/{b}/{currency} are replaced with
 *    localized values (category enums → localized names; budget amounts →
 *    grouped digits, Arabic-Indic in ar; currency codes → Arabic-script
 *    symbols in ar; timelines → localized labels; places → bidirectional
 *    vocabulary). No raw {placeholder} survives in rendered output.
 *  - Unknown keys fall back: explicit English `fallback` first, then the raw
 *    key itself (legacy persisted rows degrade to consistent English).
 *  - An engine-driven scenario matrix emits EXACTLY the known key set — the
 *    engine can never produce a key the renderer lacks.
 */
import { describe, expect, it } from "vitest";
import {
  categoryLabel,
  matchActionText,
  matchCriterionLabel,
  matchDetailText,
} from "@/lib/matching-i18n";
import { nextAction, scoreOpposites } from "@/lib/matching";
import type { LocalizedKey } from "@/lib/matching";

/** All detail/missing template keys the engine can emit (cross-checked against
 *  matching.ts check() calls: 18 keys — 7 yes-details + 7 no-details + 4 missing). */
const DETAIL_KEYS = [
  "categoryComplements",
  "categoryNotComplementary",
  "budgetCompatible",
  "budgetDiffer",
  "budgetMissing",
  "currencyShared",
  "currencyDiffer",
  "locationOverlap",
  "locationDiffer",
  "locationMissing",
  "timelineAlign",
  "timelineDiffer",
  "timelineMissing",
  "bothOpen",
  "oneClosed",
  "reqOfferSatisfies",
  "reqOfferNoOverlap",
  "reqOfferMissing",
] as const;

/** All next-action keys nextAction() can emit. */
const ACTION_KEYS = [
  "actionProposeIntro",
  "actionProposeConfirmMissing",
  "actionCollectMissing",
  "actionKeepWatch",
] as const;

/** All criterion keys scoreOpposites() emits reasons for. */
const CRITERION_KEYS = [
  "categoryCompat",
  "budgetAlign",
  "currency",
  "location",
  "timeline",
  "bothActive",
  "reqOfferFit",
] as const;

/** Locale-robust ar-SA expectation (same Intl options money.ts formatMajor picks). */
const arNum = (major: number, fractionDigits: 0 | 2 = 0) =>
  major.toLocaleString("ar-SA", { minimumFractionDigits: fractionDigits, maximumFractionDigits: 2 });

const detail = (key: string, params?: Record<string, string | number>): LocalizedKey =>
  params ? { key, params } : { key };

/* ------------------------------------------------------------------ */
/* Full bilingual coverage                                             */
/* ------------------------------------------------------------------ */

describe("matching-i18n — every engine key renders in both languages", () => {
  it.each([...DETAIL_KEYS])("detail key %s renders non-empty in en and ar", (key) => {
    const item = detail(key);
    const en = matchDetailText(item, "en");
    const ar = matchDetailText(item, "ar");
    expect(typeof en).toBe("string");
    expect(en.length).toBeGreaterThan(0);
    expect(typeof ar).toBe("string");
    expect(ar.length).toBeGreaterThan(0);
    expect(en).not.toBe(ar); // genuinely bilingual, not one template reused
  });

  it.each([...ACTION_KEYS])("action key %s renders non-empty in en and ar", (key) => {
    const item = detail(key);
    expect(matchActionText(item, "en").length).toBeGreaterThan(0);
    expect(matchActionText(item, "ar").length).toBeGreaterThan(0);
    expect(matchActionText(item, "en")).not.toBe(matchActionText(item, "ar"));
  });

  it.each([...CRITERION_KEYS])("criterion key %s maps to a bilingual label", (key) => {
    expect(matchCriterionLabel(key, "en").length).toBeGreaterThan(0);
    expect(matchCriterionLabel(key, "ar").length).toBeGreaterThan(0);
    expect(matchCriterionLabel(key, "en")).not.toBe(matchCriterionLabel(key, "ar"));
  });
});

/* ------------------------------------------------------------------ */
/* Engine-driven scenario matrix: emitted keys == known keys           */
/* ------------------------------------------------------------------ */

describe("matching-i18n — engine-emitted keys are exactly the renderer's keys", () => {
  const opp = (over: Record<string, unknown> = {}): Record<string, unknown> => ({
    category: "BUYER",
    currency: "SAR",
    budgetCents: 10_000_000,
    location: "Riyadh",
    timeline: "IMMEDIATE",
    status: "OPEN",
    requirements: "cold storage capacity",
    offer: "cold storage capacity",
    ...over,
  });

  it("a 4-scenario matrix emits every detail key and every action key exactly once", () => {
    const results = [
      // S1: fully aligned complementary pair → all "yes" details + intro action.
      scoreOpposites(opp(), opp({ category: "SELLER" })),
      // S2: BUYER↔BUYER, everything present but failing → all "no" details + watch action.
      scoreOpposites(
        opp({ currency: "SAR", budgetCents: 10_000, requirements: "cold storage", offer: "metal parts" }),
        opp({
          currency: "USD",
          budgetCents: 9_000_000,
          location: "Jeddah",
          timeline: "FY_2028",
          status: "CLOSED",
          requirements: "legal counsel",
          offer: "audit services",
        })
      ),
      // S3: complementary but 4 fields null/empty → all "missing" details + collect action.
      scoreOpposites(
        opp({ budgetCents: null, location: null, requirements: "" }),
        opp({ category: "SELLER", timeline: null, requirements: "" })
      ),
      // S4: complementary, only budget null → 85 + missing → confirm-missing action.
      scoreOpposites(opp({ budgetCents: null }), opp({ category: "SELLER" })),
    ];

    const emitted = new Set<string>();
    for (const r of results) {
      expect(r.score).toBeGreaterThanOrEqual(0);
      for (const c of r.reasons) emitted.add(c.detail.key);
      for (const m of r.missing) emitted.add(m.key);
      emitted.add(nextAction(r.score, r.missing).key);
    }

    expect(emitted).toEqual(new Set<string>([...DETAIL_KEYS, ...ACTION_KEYS]));
  });

  it("every engine-emitted key renders non-empty in both languages", () => {
    const r = scoreOpposites(
      opp({ budgetCents: null, location: null, timeline: null, requirements: "" }),
      opp({ category: "SELLER", requirements: "" })
    );
    const keys = [
      ...r.reasons.map((c) => c.detail.key),
      ...r.missing.map((m) => m.key),
      nextAction(r.score, r.missing).key,
    ];
    for (const key of keys) {
      const isAction = key.startsWith("action");
      const out = isAction
        ? matchActionText({ key }, "en") + matchActionText({ key }, "ar")
        : matchDetailText({ key }, "en") + matchDetailText({ key }, "ar");
      expect(out.length).toBeGreaterThan(0);
    }
  });
});

/* ------------------------------------------------------------------ */
/* Interpolation                                                       */
/* ------------------------------------------------------------------ */

describe("matching-i18n — interpolation substitutes localized params", () => {
  it("categoryComplements: category enums localize (BUYER/SELLER → names)", () => {
    expect(matchDetailText(detail("categoryComplements", { a: "BUYER", b: "SELLER" }), "en")).toBe(
      "Buyer complements Seller"
    );
    expect(matchDetailText(detail("categoryComplements", { a: "BUYER", b: "SELLER" }), "ar")).toBe(
      "مشترٍ يكمل بائع"
    );
  });

  it("categoryNotComplementary: both params render", () => {
    expect(
      matchDetailText(detail("categoryNotComplementary", { a: "BUYER", b: "BUYER" }), "en")
    ).toBe("Buyer and Buyer are not complementary");
    expect(
      matchDetailText(detail("categoryNotComplementary", { a: "INVESTOR", b: "SELLER" }), "en")
    ).toBe("Investor and Seller are not complementary");
  });

  it("budgetCompatible: amounts group (Arabic-Indic in ar) and currency gets the Arabic symbol", () => {
    const params = { a: 10_000, b: 25_000, currency: "SAR" };
    expect(matchDetailText(detail("budgetCompatible", params), "en")).toBe(
      "Budgets 10,000 / 25,000 SAR are compatible"
    );
    expect(matchDetailText(detail("budgetCompatible", params), "ar")).toBe(
      `الميزانيتان ${arNum(10_000)} / ${arNum(25_000)} ر.س متوافقتان`
    );
  });

  it("budgetCompatible: fractional amounts keep two digits; unknown currency code passes through", () => {
    expect(
      matchDetailText(detail("budgetCompatible", { a: 26_562.5, b: 100_000, currency: "USD" }), "en")
    ).toBe("Budgets 26,562.50 / 100,000 USD are compatible");
    expect(
      matchDetailText(detail("budgetCompatible", { a: 26_562.5, b: 100_000, currency: "XYZ" }), "ar")
    ).toBe(`الميزانيتان ${arNum(26_562.5, 2)} / ${arNum(100_000)} XYZ متوافقتان`);
  });

  it("currencyShared: SAR → ر.س in ar, verbatim code in en; unknown code passes through in ar", () => {
    expect(matchDetailText(detail("currencyShared", { currency: "SAR" }), "en")).toBe(
      "Shared currency SAR"
    );
    expect(matchDetailText(detail("currencyShared", { currency: "SAR" }), "ar")).toBe(
      "عملة مشتركة: ر.س"
    );
    expect(matchDetailText(detail("currencyShared", { currency: "XYZ" }), "ar")).toBe(
      "عملة مشتركة: XYZ"
    );
  });

  it("currencyDiffer: both codes display (Arabic symbols in ar)", () => {
    expect(matchDetailText(detail("currencyDiffer", { a: "SAR", b: "AED" }), "en")).toBe(
      "Currencies differ (SAR vs AED)"
    );
    expect(matchDetailText(detail("currencyDiffer", { a: "SAR", b: "AED" }), "ar")).toBe(
      "العملتان مختلفتان (ر.س مقابل د.إ)"
    );
  });

  it("locationOverlap: free-text location passes verbatim (not in the place vocabulary)", () => {
    expect(matchDetailText(detail("locationOverlap", { a: "Riyadh, KSA" }), "en")).toBe(
      "Geographic overlap: Riyadh, KSA"
    );
    expect(matchDetailText(detail("locationOverlap", { a: "Riyadh, KSA" }), "ar")).toBe(
      "تقاطع جغرافي: Riyadh, KSA"
    );
  });

  it("locationDiffer: place vocabulary is bidirectional, token by token", () => {
    const params = { a: "Riyadh / جدة", b: "الرياض" };
    expect(matchDetailText(detail("locationDiffer", params), "en")).toBe(
      "Locations differ: Riyadh / Jeddah vs Riyadh"
    );
    expect(matchDetailText(detail("locationDiffer", params), "ar")).toBe(
      "الموقعان مختلفان: الرياض / جدة مقابل الرياض"
    );
  });

  it("timelineAlign: canonical keys localize (IMMEDIATE / Q1_2027)", () => {
    const params = { a: "IMMEDIATE", b: "Q1_2027" };
    expect(matchDetailText(detail("timelineAlign", params), "en")).toBe(
      "Timelines align: Immediate / Q1 2027"
    );
    expect(matchDetailText(detail("timelineAlign", params), "ar")).toBe(
      "الإطاران الزمنيان متوافقان: فوري / الربع الأول ٢٠٢٧"
    );
  });

  it("timelineDiffer: FY keys render as the bare year in en, عام YEAR in ar", () => {
    const params = { a: "IMMEDIATE", b: "FY_2027" };
    expect(matchDetailText(detail("timelineDiffer", params), "en")).toBe(
      "Timelines differ: Immediate vs 2027"
    );
    expect(matchDetailText(detail("timelineDiffer", params), "ar")).toBe(
      "الإطاران الزمنيان مختلفان: فوري مقابل عام ٢٠٢٧"
    );
  });

  it("no raw {placeholder} survives interpolation in any paramed template", () => {
    const cases: LocalizedKey[] = [
      detail("categoryComplements", { a: "BUYER", b: "SELLER" }),
      detail("categoryNotComplementary", { a: "BUYER", b: "INVESTOR" }),
      detail("budgetCompatible", { a: 1, b: 2, currency: "SAR" }),
      detail("currencyShared", { currency: "SAR" }),
      detail("currencyDiffer", { a: "SAR", b: "USD" }),
      detail("locationOverlap", { a: "Riyadh" }),
      detail("locationDiffer", { a: "Riyadh", b: "Jeddah" }),
      detail("timelineAlign", { a: "IMMEDIATE", b: "ROLLING" }),
      detail("timelineDiffer", { a: "IMMEDIATE", b: "ROLLING" }),
    ];
    for (const item of cases) {
      expect(matchDetailText(item, "en")).not.toMatch(/\{[a-z]+\}/);
      expect(matchDetailText(item, "ar")).not.toMatch(/\{[a-z]+\}/);
    }
  });
});

/* ------------------------------------------------------------------ */
/* Criterion labels                                                    */
/* ------------------------------------------------------------------ */

describe("matching-i18n — matchCriterionLabel maps criterion keys to bilingual labels", () => {
  it("maps all 7 engine criterion keys to their exact labels", () => {
    expect(matchCriterionLabel("categoryCompat", "en")).toBe("Category compatibility");
    expect(matchCriterionLabel("categoryCompat", "ar")).toBe("توافق الفئات");
    expect(matchCriterionLabel("budgetAlign", "en")).toBe("Budget alignment");
    expect(matchCriterionLabel("budgetAlign", "ar")).toBe("توافق الميزانية");
    expect(matchCriterionLabel("currency", "en")).toBe("Currency");
    expect(matchCriterionLabel("currency", "ar")).toBe("العملة");
    expect(matchCriterionLabel("location", "en")).toBe("Location");
    expect(matchCriterionLabel("location", "ar")).toBe("الموقع");
    expect(matchCriterionLabel("timeline", "en")).toBe("Timeline");
    expect(matchCriterionLabel("timeline", "ar")).toBe("الإطار الزمني");
    expect(matchCriterionLabel("bothActive", "en")).toBe("Both active");
    expect(matchCriterionLabel("bothActive", "ar")).toBe("كلتاهما نشطة");
    expect(matchCriterionLabel("reqOfferFit", "en")).toBe("Requirements ↔ offer fit");
    expect(matchCriterionLabel("reqOfferFit", "ar")).toBe("تطابق المتطلبات والعرض");
  });

  it("unknown criterion key → legacy English fallback wins, else the raw key", () => {
    expect(matchCriterionLabel("legacyBudget", "ar", "Budget alignment")).toBe("Budget alignment");
    expect(matchCriterionLabel("legacyBudget", "en")).toBe("legacyBudget");
  });

  it("undefined key → fallback, else empty string", () => {
    expect(matchCriterionLabel(undefined, "en", "Stored label")).toBe("Stored label");
    expect(matchCriterionLabel(undefined, "ar")).toBe("");
  });
});

/* ------------------------------------------------------------------ */
/* categoryLabel                                                       */
/* ------------------------------------------------------------------ */

describe("matching-i18n — categoryLabel", () => {
  it("localizes all category enums through the global dict", () => {
    expect(categoryLabel("BUYER", "en")).toBe("Buyer");
    expect(categoryLabel("BUYER", "ar")).toBe("مشترٍ");
    expect(categoryLabel("SELLER", "en")).toBe("Seller");
    expect(categoryLabel("INVESTOR", "ar")).toBe("مستثمر");
    expect(categoryLabel("PARTNERSHIP", "ar")).toBe("شراكة");
    expect(categoryLabel("INTERMEDIARY", "en")).toBe("Intermediary");
    expect(categoryLabel("OTHER", "ar")).toBe("أخرى");
  });

  it("unknown codes pass through verbatim in both languages", () => {
    expect(categoryLabel("FOO", "en")).toBe("FOO");
    expect(categoryLabel("FOO", "ar")).toBe("FOO");
  });
});

/* ------------------------------------------------------------------ */
/* Legacy fallbacks                                                    */
/* ------------------------------------------------------------------ */

describe("matching-i18n — legacy fallback for unknown keys", () => {
  it("matchDetailText: unknown key with English fallback renders the fallback", () => {
    expect(matchDetailText({ key: "legacyEnglishSentence" }, "ar", "Budgets differ")).toBe(
      "Budgets differ"
    );
    expect(matchDetailText({ key: "legacyEnglishSentence" }, "en", "Budgets differ")).toBe(
      "Budgets differ"
    );
  });

  it("matchDetailText: unknown key without fallback degrades to the raw key", () => {
    expect(matchDetailText({ key: "legacyEnglishSentence" }, "en")).toBe("legacyEnglishSentence");
    expect(matchDetailText({ key: "legacyEnglishSentence" }, "ar")).toBe("legacyEnglishSentence");
  });

  it("matchActionText: unknown key with fallback renders the fallback, else the raw key", () => {
    expect(matchActionText({ key: "legacyAction" }, "ar", "Introduce both parties")).toBe(
      "Introduce both parties"
    );
    expect(matchActionText({ key: "legacyAction" }, "en")).toBe("legacyAction");
  });

  it("known key ignores the fallback (the template wins)", () => {
    expect(matchDetailText({ key: "bothOpen" }, "en", "ignored legacy")).not.toBe("ignored legacy");
    expect(matchActionText({ key: "actionKeepWatch" }, "ar", "ignored legacy")).not.toBe(
      "ignored legacy"
    );
  });
});
