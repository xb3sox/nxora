/**
 * Bilingual renderer for the deterministic matching engine's output
 * (src/lib/matching.ts). The engine emits STABLE KEYS + params; this module
 * turns them into localized sentences at display time — criterion labels,
 * explainable details, missing-information items and next actions.
 *
 * Legacy persisted Match rows (pre-structured shape) carry pre-rendered
 * English strings; every helper takes an English `fallback` so old rows
 * degrade to consistent English instead of mixed language. Rows refresh to
 * the structured shape on the next engine recompute.
 *
 * Param conventions (localized per-template in localizeParams):
 * - category templates: a/b are category enums (BUYER, INVESTOR, …) → localized names
 * - budget template: a/b are major-unit amounts → grouped digits (Arabic-Indic in AR)
 * - currency params: ISO codes → Arabic-script symbols in AR (SAR → ر.س)
 * - location params: bidirectional place vocabulary (D26) — stored values
 *   map to the reading language token by token ("جدة / الرياض" → "Jeddah /
 *   Riyadh"); unmatched tokens (user-entered free text) stay verbatim
 * - timeline params: canonical keys (IMMEDIATE, Q1_2027…) → localized
 *   labels (D25); free text falls through verbatim
 */

import { makeT, timelineLabel, placeListLabel, type DictKey, type Lang } from "@/lib/i18n";
import { formatMajor } from "@/lib/money";
import type { LocalizedKey, MatchParams } from "@/lib/matching";

/** Category enum → global dict key (single source of truth for category names). */
const CATEGORY_KEYS: Record<string, DictKey> = {
  BUYER: "buyer",
  SELLER: "seller",
  INVESTOR: "investor",
  PARTNERSHIP: "partnership",
  INTERMEDIARY: "intermediary",
  OTHER: "other",
};

export function categoryLabel(code: string, lang: Lang): string {
  const key = CATEGORY_KEYS[code];
  return key ? makeT(lang)(key) : code;
}

/** Criterion labels — criterion.key → localized name. */
const CRITERION_LABELS: Record<string, { en: string; ar: string }> = {
  categoryCompat: { en: "Category compatibility", ar: "توافق الفئات" },
  budgetAlign: { en: "Budget alignment", ar: "توافق الميزانية" },
  currency: { en: "Currency", ar: "العملة" },
  location: { en: "Location", ar: "الموقع" },
  timeline: { en: "Timeline", ar: "الإطار الزمني" },
  bothActive: { en: "Both active", ar: "كلتاهما نشطة" },
  reqOfferFit: { en: "Requirements ↔ offer fit", ar: "تطابق المتطلبات والعرض" },
};

/** Localized criterion name; legacy rows pass their stored English name. */
export function matchCriterionLabel(key: string | undefined, lang: Lang, fallback?: string): string {
  if (key && CRITERION_LABELS[key]) return CRITERION_LABELS[key][lang];
  return fallback ?? key ?? "";
}

/** Detail sentence templates. */
const DETAIL_TEMPLATES: Record<string, { en: string; ar: string }> = {
  categoryComplements: { en: "{a} complements {b}", ar: "{a} يكمل {b}" },
  categoryNotComplementary: { en: "{a} and {b} are not complementary", ar: "{a} و{b} ليسا متكاملين" },
  budgetCompatible: { en: "Budgets {a} / {b} {currency} are compatible", ar: "الميزانيتان {a} / {b} {currency} متوافقتان" },
  budgetDiffer: { en: "Budgets differ significantly", ar: "الميزانيتان مختلفتان بشكل كبير" },
  budgetMissing: { en: "Budget missing on one or both opportunities", ar: "الميزانية غير مذكورة في إحدى الفرصتين أو كلتيهما" },
  categoryMissing: { en: "Category missing on one or both opportunities", ar: "التصنيف غير مذكور في إحدى الفرصتين أو كلتيهما" },
  currencyMissing: { en: "Currency missing on one or both opportunities", ar: "العملة غير مذكورة في إحدى الفرصتين أو كلتيهما" },
  currencyShared: { en: "Shared currency {currency}", ar: "عملة مشتركة: {currency}" },
  currencyDiffer: { en: "Currencies differ ({a} vs {b})", ar: "العملتان مختلفتان ({a} مقابل {b})" },
  locationOverlap: { en: "Geographic overlap: {a}", ar: "تقاطع جغرافي: {a}" },
  locationDiffer: { en: "Locations differ: {a} vs {b}", ar: "الموقعان مختلفان: {a} مقابل {b}" },
  locationMissing: { en: "Location missing on one or both opportunities", ar: "الموقع غير مذكور في إحدى الفرصتين أو كلتيهما" },
  timelineAlign: { en: "Timelines align: {a} / {b}", ar: "الإطاران الزمنيان متوافقان: {a} / {b}" },
  timelineDiffer: { en: "Timelines differ: {a} vs {b}", ar: "الإطاران الزمنيان مختلفان: {a} مقابل {b}" },
  timelineMissing: { en: "Timeline missing on one or both opportunities", ar: "الإطار الزمني غير مذكور في إحدى الفرصتين أو كلتيهما" },
  bothOpen: { en: "Both opportunities are open", ar: "كلتا الفرصتين مفتوحة" },
  oneClosed: { en: "One of the opportunities is closed or archived", ar: "إحدى الفرصتين مغلقة أو مؤرشفة" },
  reqOfferSatisfies: { en: "Structured offer satisfies stated requirements", ar: "العرض المنظَّم يلبي المتطلبات المذكورة" },
  reqOfferNoOverlap: { en: "No direct requirement/offer keyword overlap yet", ar: "لا يوجد تقاطع مباشر بين المتطلبات والعروض بعد" },
  reqOfferMissing: { en: "Requirements/offers not structured yet", ar: "المتطلبات والعروض غير منظَّمة بعد" },
};

/** Recommended next actions. */
const ACTION_LABELS: Record<string, { en: string; ar: string }> = {
  actionProposeIntro: { en: "Propose an introduction between both parties now.", ar: "اقترح تعريفًا بين الطرفين الآن." },
  actionProposeConfirmMissing: { en: "Propose an introduction call; confirm missing details first.", ar: "اقترح مكالمة تعريف؛ أكّد التفاصيل الناقصة أولًا." },
  actionCollectMissing: { en: "Collect the missing information before approaching either party.", ar: "اجمع المعلومات الناقصة قبل التواصل مع أيٍّ من الطرفين." },
  actionKeepWatch: { en: "Keep on watchlist; insufficient compatibility for now.", ar: "أبقِهما في قائمة المراقبة؛ التوافق غير كافٍ حاليًا." },
};

/** Per-template param localization: amounts group (Arabic-Indic in AR),
 *  currency codes get Arabic symbols, category enums get localized names. */
function localizeParams(key: string, params: MatchParams | undefined, lang: Lang): Record<string, string> {
  const out: Record<string, string> = {};
  for (const [name, value] of Object.entries(params ?? {})) {
    if (key === "budgetCompatible" && (name === "a" || name === "b")) {
      out[name] = formatMajor(Number(value), lang === "ar" ? "ar" : "en");
    } else if (name === "currency" || (key === "currencyDiffer" && (name === "a" || name === "b"))) {
      out[name] = currencyDisplay(String(value), lang);
    } else if (key.startsWith("category") && (name === "a" || name === "b")) {
      out[name] = categoryLabel(String(value), lang);
    } else if (key.startsWith("timeline") && (name === "a" || name === "b")) {
      out[name] = timelineLabel(String(value), lang);
    } else if (key.startsWith("location") && (name === "a" || name === "b")) {
      out[name] = placeListLabel(String(value), lang);
    } else {
      out[name] = String(value);
    }
  }
  return out;
}

/** ISO currency code → display symbol (ر.س in AR); unknown codes pass through. */
function currencyDisplay(code: string, lang: Lang): string {
  if (lang !== "ar") return code;
  const ar: Record<string, string> = { SAR: "ر.س", AED: "د.إ", KWD: "د.ك" };
  return ar[code] ?? code;
}

function interpolate(template: string, params: Record<string, string>): string {
  return template.replace(/\{(\w+)\}/g, (m, k) => (k in params ? params[k] : m));
}

/** Localized detail sentence (also renders missing-info items — they share the
 *  detail templates). Unknown keys fall back to the stored English string. */
export function matchDetailText(item: LocalizedKey, lang: Lang, fallback?: string): string {
  const tpl = DETAIL_TEMPLATES[item.key];
  if (!tpl) return fallback ?? item.key;
  return interpolate(tpl[lang], localizeParams(item.key, item.params, lang));
}

/** Localized recommended next action. */
export function matchActionText(item: LocalizedKey, lang: Lang, fallback?: string): string {
  const tpl = ACTION_LABELS[item.key];
  if (!tpl) return fallback ?? item.key;
  return interpolate(tpl[lang], localizeParams(item.key, item.params, lang));
}
