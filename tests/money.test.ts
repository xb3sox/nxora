/**
 * Unit tests — src/lib/money.ts (pure, decimal-safe money helpers).
 *
 * Contract under test (characterization of CURRENT behavior):
 *  - formatMajor: whole amounts render with NO fraction digits ("4,250");
 *    fractional amounts render with EXACTLY two ("26,562.50" — never a lone
 *    halala digit); `ar` locale routes through Intl "ar-SA" (Arabic-Indic
 *    digits). Expected ar-SA strings are computed via Intl inside the test so
 *    the suite never depends on a hardcoded ICU artifact.
 *  - formatMoney: cents -> major conversion, symbol spacing by symbol length
 *    (single char glues, multi char gets one space), Arabic-script symbols in
 *    ar, unknown currency falls back to the raw code.
 *  - currencyLabel: ISO code in en, Arabic-script symbol in ar, unmapped codes
 *    pass through verbatim.
 *  - percentOf: integer-exact floor (no float drift).
 *
 * All pinned en-US expectations were verified identical under bun (JSC/ICU)
 * and node 24 (V8/ICU) before hardcoding.
 */
import { describe, expect, it } from "vitest";
import { MAX_MINOR_UNITS, currencyLabel, fitsMinorUnits, formatMajor, formatMoney, percentOf, toMinorUnits } from "@/lib/money";

/** Locale-robust expectation helper for ar-SA number rendering: computes the
 * expected string via Intl with the same options the impl picks for the given
 * fraction-digit branch (0 = whole branch, 2 = fractional branch). */
const arNum = (major: number, fractionDigits: 0 | 2): string =>
  major.toLocaleString("ar-SA", {
    minimumFractionDigits: fractionDigits,
    maximumFractionDigits: 2,
  });

/** Arabic-Indic digits ٠-٩ (U+0660-0669), Arabic decimal separator ٫ (U+066B)
 *  and Arabic thousands separator ٬ (U+066C) — and nothing else. */
const ARABIC_INDIC_ONLY = /^[\u0660-\u0669\u066B\u066C]+$/;

describe("money — formatMajor (en)", () => {
  it("whole amounts render clean, no fraction digits", () => {
    expect(formatMajor(4250)).toBe("4,250");
    expect(formatMajor(100)).toBe("100");
    expect(formatMajor(4250000)).toBe("4,250,000");
    expect(formatMajor(0)).toBe("0");
  });

  it("fractional amounts always carry exactly two fraction digits", () => {
    expect(formatMajor(26562.5)).toBe("26,562.50");
    expect(formatMajor(0.1)).toBe("0.10");
    expect(formatMajor(1234.56)).toBe("1,234.56");
    expect(formatMajor(4250.5)).toBe("4,250.50");
    expect(formatMajor(26562.5)).toMatch(/^\d[\d,]*\.\d{2}$/);
    expect(formatMajor(0.1)).toMatch(/^\d+\.\d{2}$/);
  });

  it("awkward floats: hasFraction heuristic and Intl rounding agree on these", () => {
    // 0.335*100 === 33.500000000000004 -> Math.round 34 -> fractional branch.
    expect(formatMajor(0.335)).toBe("0.34");
    expect(formatMajor(0.345)).toBe("0.35");
    // 2.675*100 === 267.49999999999997 -> Math.round 267 -> fractional branch;
    // Intl still rounds the shortest decimal repr ("2.675") half-up to "2.68".
    expect(formatMajor(2.675)).toBe("2.68");
    expect(formatMajor(8.335)).toBe("8.34");
  });

  it("awkward float 1.005: whole-branch heuristic yet Intl still shows cents (current behavior)", () => {
    // 1.005*100 === 100.49999999999999 -> Math.round 100 -> 100 % 100 === 0 ->
    // hasFraction FALSE (minimumFractionDigits 0). Intl nevertheless renders
    // "1.01" because rounding the value to maximumFractionDigits 2 produces
    // non-zero cents (trailing-zero stripping only removes zeros). Verified
    // identical under bun/JSC and node 24/V8 — pinned as current behavior.
    expect(formatMajor(1.005)).toBe("1.01");
  });

  it("default locale is en", () => {
    expect(formatMajor(4250)).toBe(formatMajor(4250, "en"));
  });
});

describe("money — formatMajor (ar)", () => {
  it("routes through ar-SA with Arabic-Indic digits (expected computed via Intl)", () => {
    const expected = arNum(4250, 0);
    expect(formatMajor(4250, "ar")).toBe(expected);
    // Structural guarantees: Arabic-Indic digits only, never Latin digits.
    expect(formatMajor(4250, "ar")).toMatch(ARABIC_INDIC_ONLY);
    expect(formatMajor(4250, "ar")).not.toMatch(/[0-9]/);
    expect(expected).toContain("٤"); // e.g. ٤٬٢٥٠
  });

  it("fractional amounts keep the two-digit fraction in Arabic-Indic script", () => {
    expect(formatMajor(26562.5, "ar")).toBe(arNum(26562.5, 2)); // ٢٦٬٥٦٢٫٥٠
    expect(formatMajor(26562.5, "ar")).toMatch(ARABIC_INDIC_ONLY);
    expect(formatMajor(26562.5, "ar")).toContain("٫٥٠");
  });

  it("awkward float 0.335 in ar matches the en branch decision (fractional)", () => {
    expect(formatMajor(0.335, "ar")).toBe(arNum(0.335, 2)); // ٠٫٣٤
    expect(formatMajor(0.335, "ar")).toMatch(ARABIC_INDIC_ONLY);
  });
});

describe("money — formatMoney", () => {
  it("converts cents to major units (425000 cents SAR -> SAR 4,250)", () => {
    expect(formatMoney(425000)).toBe("SAR 4,250");
    expect(formatMoney(425000, "SAR")).toBe("SAR 4,250");
  });

  it("single-char symbols glue to the amount with NO space", () => {
    expect(formatMoney(425000, "USD")).toBe("$4,250");
    expect(formatMoney(123455, "USD")).toBe("$1,234.55");
    expect(formatMoney(123455, "EUR")).toBe("€1,234.55");
    expect(formatMoney(500, "GBP")).toBe("£5");
  });

  it("multi-char symbols get exactly one space", () => {
    expect(formatMoney(425000)).toBe("SAR 4,250");
    expect(formatMoney(425000, "KWD")).toBe("KWD 4,250");
    expect(formatMoney(425000, "AED")).toBe("AED 4,250");
  });

  it("ar locale uses the Arabic-script SAR symbol next to Arabic-Indic digits", () => {
    const expected = `ر.س ${arNum(4250, 0)}`; // ر.س ٤٬٢٥٠
    expect(formatMoney(425000, "SAR", "ar")).toBe(expected);
    expect(formatMoney(425000, "SAR", "ar")).not.toContain("SAR");
    expect(formatMoney(425000, "SAR", "ar")).not.toMatch(/[0-9]/);
  });

  it("ar locale maps other Arabic-script symbols (AED)", () => {
    expect(formatMoney(425000, "AED", "ar")).toBe(`د.إ ${arNum(4250, 0)}`);
  });

  it("unknown currency falls back to the code itself (en)", () => {
    expect(formatMoney(123456, "XYZ")).toBe("XYZ 1,234.56");
  });

  it("unknown currency keeps the Latin code even in ar (current behavior)", () => {
    // CURRENCY_SYMBOLS_AR covers only SAR/AED/KWD; anything else falls back to
    // the Latin code next to Arabic-Indic digits. Pinned as current behavior
    // (see report note about mixed-script output for unmapped currencies).
    expect(formatMoney(123456, "XYZ", "ar")).toBe(`XYZ ${arNum(1234.56, 2)}`);
  });
});

describe("money — currencyLabel", () => {
  it("SAR -> ISO code in en, Arabic-script symbol in ar", () => {
    expect(currencyLabel("SAR")).toBe("SAR");
    expect(currencyLabel("SAR", "en")).toBe("SAR");
    expect(currencyLabel("SAR", "ar")).toBe("ر.س");
  });

  it("other mapped Arabic-script symbols", () => {
    expect(currencyLabel("AED", "ar")).toBe("د.إ");
    expect(currencyLabel("KWD", "ar")).toBe("د.ك");
  });

  it("unmapped codes pass through verbatim in both locales", () => {
    expect(currencyLabel("XYZ")).toBe("XYZ");
    expect(currencyLabel("XYZ", "en")).toBe("XYZ");
    expect(currencyLabel("XYZ", "ar")).toBe("XYZ");
    // USD/EUR/GBP are symbol-mapped for formatMoney but have no AR entry —
    // the ISO code passes through in ar.
    expect(currencyLabel("USD", "ar")).toBe("USD");
  });
});

describe("money — percentOf (integer-exact floor)", () => {
  it("exact integer results", () => {
    expect(percentOf(1_000_000, 60)).toBe(600_000);
    expect(percentOf(100, 100)).toBe(100);
    expect(percentOf(100, 0)).toBe(0);
  });

  it("floors, never rounds and never drifts", () => {
    expect(percentOf(123_457, 55)).toBe(67_901);
    expect(percentOf(123_457, 55)).toBe(Math.floor((123_457 * 55) / 100));
    expect(percentOf(199, 50)).toBe(99); // 99.5 floors to 99
    expect(percentOf(1, 33)).toBe(0); // 0.33 floors to 0
    expect(percentOf(101, 33)).toBe(33); // 33.33 floors to 33
  });

  it("zero amount yields zero", () => {
    expect(percentOf(0, 50)).toBe(0);
    expect(percentOf(0, 100)).toBe(0);
  });

  it("stays exact on large safe-integer products", () => {
    // 2_500_000_000 * 33 = 82_500_000_000 — exact in float64 (< 2^53).
    expect(percentOf(2_500_000_000, 33)).toBe(825_000_000);
  });
});

describe("money — toMinorUnits / fitsMinorUnits (API boundary, D51)", () => {
  it("converts numbers and numeric strings to integer minor units", () => {
    expect(toMinorUnits(10)).toBe(1000);
    expect(toMinorUnits("10000")).toBe(1_000_000);
    expect(toMinorUnits(" 1250.50 ")).toBe(125_050);
    expect(toMinorUnits("0.07")).toBe(7);
    expect(toMinorUnits(19.99)).toBe(1999);
    expect(toMinorUnits("-5")).toBe(-500);
    expect(toMinorUnits("1e3")).toBe(100_000);
    expect(toMinorUnits(0)).toBe(0);
    expect(Object.is(toMinorUnits("-0"), 0)).toBe(true);
  });

  it("returns null for anything that is not a finite decimal number", () => {
    for (const bad of ["", "  ", "12abc", "abc", "1,000", "0x10", "Infinity", NaN, Infinity, null, undefined, true, {}, [5]]) {
      expect(toMinorUnits(bad), String(bad)).toBeNull();
    }
  });

  it("boundary: the signed 32-bit maximum fits, one minor unit more does not", () => {
    expect(MAX_MINOR_UNITS).toBe(2_147_483_647);
    expect(toMinorUnits("21474836.47")).toBe(MAX_MINOR_UNITS);
    expect(toMinorUnits(21474836.47)).toBe(MAX_MINOR_UNITS);
    expect(fitsMinorUnits(MAX_MINOR_UNITS)).toBe(true);
    expect(fitsMinorUnits(-MAX_MINOR_UNITS)).toBe(true);
    expect(toMinorUnits("21474836.48")).toBe(MAX_MINOR_UNITS + 1);
    expect(fitsMinorUnits(MAX_MINOR_UNITS + 1)).toBe(false);
    expect(fitsMinorUnits(-MAX_MINOR_UNITS - 1)).toBe(false);
    expect(fitsMinorUnits(toMinorUnits(30_000_000) as number)).toBe(false);
    expect(fitsMinorUnits(toMinorUnits("1e300") as number)).toBe(false);
  });
});
