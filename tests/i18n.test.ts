/**
 * Unit tests — src/lib/i18n.ts (pure bilingual helpers).
 *
 * Notes on what is testable through the public API:
 *  - `dict` and `SERVER_ERRORS` are module-private (NOT exported); the dict is
 *    therefore enumerated by parsing the `const dict = { ... } as const;` block
 *    out of the source file, and every extracted key is then checked THROUGH
 *    makeT at runtime. This catches future one-sided (en-only / ar-only /
 *    empty-string) additions, which is the point of the completeness test.
 *  - makeT's runtime fallback for an unknown key is a TypeError (dict[key] is
 *    undefined) — there is no graceful key-echo fallback; asserted as such.
 */
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { biText, langMeta, localDigits, makeT, serverMessage, type DictKey } from "@/lib/i18n";

const I18N_SOURCE = fileURLToPath(new URL("../src/lib/i18n.ts", import.meta.url));

/** Extract every top-level dict key from the source's `const dict` block.
 * Top-level entries are exactly two-space indented `key: {` lines (verified:
 * 385/385 entries match this shape today). */
function extractDictKeys(): string[] {
  const src = readFileSync(I18N_SOURCE, "utf8");
  const start = src.indexOf("const dict = {");
  const end = src.indexOf("} as const;", start);
  expect(start, "const dict block must exist in src/lib/i18n.ts").toBeGreaterThanOrEqual(0);
  expect(end, "dict block must be closed with `} as const;`").toBeGreaterThan(start);
  const block = src.slice(start, end);
  return [...block.matchAll(/^ {2}([A-Za-z0-9_]+): \{/gm)].map((m) => m[1]);
}

describe("i18n — dict completeness (both languages, non-empty)", () => {
  it("every dict key has a non-empty en AND ar string", () => {
    const keys = extractDictKeys();
    // Sanity floor: if the extraction pattern drifts, fail loudly instead of
    // passing vacuously on an empty/partial key set.
    expect(keys.length).toBeGreaterThan(300);
    expect(new Set(keys).size).toBe(keys.length); // no duplicate extraction

    const tEn = makeT("en");
    const tAr = makeT("ar");
    const broken: string[] = [];
    for (const key of keys as DictKey[]) {
      const en = tEn(key);
      const ar = tAr(key);
      if (typeof en !== "string" || en.length === 0) broken.push(`${key}: missing/empty en`);
      if (typeof ar !== "string" || ar.length === 0) broken.push(`${key}: missing/empty ar`);
    }
    expect(broken, `one-sided or empty dict entries: ${broken.slice(0, 10).join("; ")}`).toEqual([]);
  });
});

describe("i18n — makeT", () => {
  it("returns the right string per language for representative keys", () => {
    const tEn = makeT("en");
    const tAr = makeT("ar");
    expect(tEn("commandCenter")).toBe("Command Center");
    expect(tAr("commandCenter")).toBe("مركز القيادة");
    expect(tEn("save")).toBe("Save");
    expect(tAr("save")).toBe("حفظ");
    expect(tEn("prefSaved")).toBe("Saved");
    expect(tAr("prefSaved")).toBe("تم الحفظ");
    expect(tEn("draftVerified")).toBe("Verified"); // last entry in the dict
    expect(tAr("draftVerified")).toBe("موثّقة");
  });

  it("ar values may legitimately contain Arabic-Indic digits", () => {
    expect(makeT("ar")("auditSub")).toBe("آخر ٥٠ إجراءً");
    expect(makeT("en")("auditSub")).toBe("Last 50 actions");
  });

  it("caches one stable translator per language (same function reference)", () => {
    // Documented contract: makeT used to return a fresh closure per call,
    // which destabilized useEffect [t] deps. The cache must keep references
    // stable per language — and the two languages must not share a closure.
    const tEn1 = makeT("en");
    const tEn2 = makeT("en");
    const tAr1 = makeT("ar");
    const tAr2 = makeT("ar");
    expect(tEn1).toBe(tEn2);
    expect(tAr1).toBe(tAr2);
    expect(tEn1).not.toBe(tAr1);
  });

  it("unknown key throws TypeError at runtime (no graceful fallback)", () => {
    const t = makeT("en") as (key: string) => string;
    expect(() => t("definitely-not-a-dict-key")).toThrow(TypeError);
  });
});

describe("i18n — localDigits", () => {
  it("ar converts ASCII digits to Arabic-Indic digits only", () => {
    // Only [0-9] is mapped: the ASCII '%' stays '%' and is NOT converted to
    // the Arabic percent sign '٪'.
    expect(localDigits("ar", "41%")).toBe("٤١%");
    expect(localDigits("ar", 41)).toBe("٤١");
    expect(localDigits("ar", 4250)).toBe("٤٢٥٠");
    expect(localDigits("ar", "1234567890")).toBe("١٢٣٤٥٦٧٨٩٠");
  });

  it("ar leaves non-digit characters untouched", () => {
    expect(localDigits("ar", "no digits!")).toBe("no digits!");
    expect(localDigits("ar", "")).toBe("");
    expect(localDigits("ar", "Q1 2027")).toBe("Q١ ٢٠٢٧");
  });

  it("en is a pure passthrough (also stringifies numbers)", () => {
    expect(localDigits("en", "41%")).toBe("41%");
    expect(localDigits("en", "1234567890")).toBe("1234567890");
    expect(localDigits("en", 1234)).toBe("1234");
  });
});

describe("i18n — biText (bilingual record-content pick)", () => {
  it("ar wins when present, otherwise the captured original shows", () => {
    expect(biText("ar", "base", "عربي")).toBe("عربي");
    expect(biText("ar", "base", undefined)).toBe("base");
    expect(biText("ar", "base", null)).toBe("base");
    expect(biText("ar", "base", "")).toBe("base"); // empty ar is falsy -> base
  });

  it("en always prefers the base value", () => {
    expect(biText("en", "base", "عربي")).toBe("base");
    expect(biText("en", "base", undefined)).toBe("base");
  });

  it("falls back to the ar mirror when base is null/undefined", () => {
    expect(biText("en", undefined, "عربي")).toBe("عربي");
    expect(biText("en", null, "عربي")).toBe("عربي");
    expect(biText("ar", undefined, "عربي")).toBe("عربي");
  });

  it("returns null only when both sides are null/undefined", () => {
    expect(biText("en", null, null)).toBeNull();
    expect(biText("ar", null, null)).toBeNull();
    expect(biText("en", undefined, undefined)).toBeNull();
    expect(biText("ar", "", "")).toBe(""); // empty base falls through to empty ar (both falsy -> base ?? ar -> "")
  });
});

describe("i18n — langMeta", () => {
  it("en: label 'English', dir ltr", () => {
    expect(langMeta.en).toEqual({ label: "English", dir: "ltr" });
  });

  it("ar: native label, dir rtl", () => {
    expect(langMeta.ar).toEqual({ label: "العربية", dir: "rtl" });
  });
});

describe("i18n — serverMessage", () => {
  describe("exact-match SERVER_ERRORS entries (real keys from the file)", () => {
    it.each([
      ["Internal server error", "خطأ داخلي في الخادم"],
      ["Too many requests — slow down.", "طلبات كثيرة — تمهّل قليلًا."],
      ["Cross-origin request rejected", "طلب من مصدر غير موثوق — تم رفضه."],
      ["Amount must be positive", "يجب أن يكون المبلغ موجبًا"],
      ["Sync failed", "فشلت المزامنة"],
    ] as const)("localizes '%s' in ar and passes through in en", (key, ar) => {
      expect(serverMessage(key, "ar")).toBe(ar);
      expect(serverMessage(key, "en")).toBe(key);
    });

    it("exact-match wins over dynamic processing ('Request failed' is a table key)", () => {
      // "Request failed" (no status) is an exact SERVER_ERRORS key — it must
      // resolve through the table, not the "(N)" interpolation pattern.
      expect(serverMessage("Request failed", "ar")).toBe("فشل الطلب");
      expect(serverMessage("Request failed", "en")).toBe("Request failed");
    });
  });

  describe("dynamic 'Request failed (N)' pattern", () => {
    it("ar localizes the sentence and the status digits", () => {
      expect(serverMessage("Request failed (429)", "ar")).toBe("فشل الطلب (٤٢٩)");
      expect(serverMessage("Request failed (500)", "ar")).toBe("فشل الطلب (٥٠٠)");
      expect(serverMessage("Request failed (503)", "ar")).toBe("فشل الطلب (٥٠٣)");
    });

    it("en keeps the server wording verbatim", () => {
      expect(serverMessage("Request failed (429)", "en")).toBe("Request failed (429)");
    });
  });

  describe("dynamic document-error prefix rules (D39)", () => {
    it("'No readable text found in <name> (…)' — ar re-authors the whole sentence", () => {
      expect(
        serverMessage("No readable text found in contract.pdf (scanned image PDFs are not OCR-ready yet)", "ar"),
      ).toBe("لم يُعثر على نص قابل للقراءة في contract.pdf (ملفات PDF الممسوحة ضوئيًا لا تدعم التعرّف الضوئي بعد)");
    });

    it("'No readable text found in <name>' without the parenthetical tail still gets the ar tail re-appended", () => {
      // The trailing "(scanned image PDFs…)" strip is optional in renderAr, so
      // the Arabic parenthetical is appended regardless — current behavior.
      expect(serverMessage("No readable text found in notes.docx", "ar")).toBe(
        "لم يُعثر على نص قابل للقراءة في notes.docx (ملفات PDF الممسوحة ضوئيًا لا تدعم التعرّف الضوئي بعد)",
      );
    });

    it("'No readable text found in …' — en keeps the server wording verbatim", () => {
      const msg = "No readable text found in contract.pdf (scanned image PDFs are not OCR-ready yet)";
      expect(serverMessage(msg, "en")).toBe(msg);
    });

    it("'Could not read <name> — <detail>' — ar keeps the name, drops the raw library detail", () => {
      expect(serverMessage("Could not read memo.docx — pdf-parse: invalid header", "ar")).toBe(
        "تعذّرت قراءة memo.docx",
      );
      // Arabic file names survive the split (no dash in the name).
      expect(serverMessage("Could not read تقرير.pdf — boom", "ar")).toBe("تعذّرت قراءة تقرير.pdf");
    });

    it("'Could not read <name> — <detail>' — en keeps everything verbatim", () => {
      expect(serverMessage("Could not read memo.docx — pdf-parse: invalid header", "en")).toBe(
        "Could not read memo.docx — pdf-parse: invalid header",
      );
    });
  });

  describe("unknown messages pass through verbatim (never guess a translation)", () => {
    it("both languages return the message unchanged", () => {
      expect(serverMessage("Something novel happened", "ar")).toBe("Something novel happened");
      expect(serverMessage("Something novel happened", "en")).toBe("Something novel happened");
    });

    it("empty message passes through", () => {
      expect(serverMessage("", "ar")).toBe("");
      expect(serverMessage("", "en")).toBe("");
    });
  });
});
