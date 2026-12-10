/**
 * Unit tests — CSV export rendering (issue #44, D59).
 *
 * RFC-4180 escaping, plus spreadsheet-formula neutralisation: a text cell that
 * starts with = + - @ (or a tab / carriage return) would be evaluated as a
 * formula by Excel, LibreOffice and Google Sheets, so it is prefixed with an
 * apostrophe. Plain numbers (a negative amount) are left as numbers.
 */
import { describe, expect, it } from "vitest";
import { csvField, csvFilename, csvMajor, csvResponse, csvStatusLabel, toCsv } from "@/lib/csv";

describe("csvField — RFC-4180 escaping", () => {
  it("renders null, undefined and the empty string as an empty field", () => {
    expect(csvField(null)).toBe("");
    expect(csvField(undefined)).toBe("");
    expect(csvField("")).toBe("");
  });

  it("leaves plain text and numbers as they are", () => {
    expect(csvField("Cold chain deal")).toBe("Cold chain deal");
    expect(csvField("صفقة التبريد")).toBe("صفقة التبريد");
    expect(csvField(1500)).toBe("1500");
    expect(csvField(0)).toBe("0");
  });

  it("quotes a field holding a comma, a quote or a line break and doubles the quotes", () => {
    expect(csvField("Riyadh, KSA")).toBe('"Riyadh, KSA"');
    expect(csvField('the "big" one')).toBe('"the ""big"" one"');
    expect(csvField("line one\nline two")).toBe('"line one\nline two"');
    expect(csvField("a\r\nb")).toBe('"a\r\nb"');
  });
});

describe("csvField — formula neutralisation", () => {
  it.each([
    ["=1+1", "'=1+1"],
    ["+966500000000", "'+966500000000"],
    ["-2+3", "'-2+3"],
    ["@SUM(A1:A9)", "'@SUM(A1:A9)"],
    ["\t=1+1", "'\t=1+1"],
  ])("%j is prefixed so a spreadsheet shows it as text", (input, expected) => {
    expect(csvField(input)).toBe(expected);
  });

  it("neutralises first, then quotes: a formula holding a comma or a quote stays one text field", () => {
    expect(csvField('=HYPERLINK("http://evil.example","Click")')).toBe(`"'=HYPERLINK(""http://evil.example"",""Click"")"`);
    expect(csvField("=cmd|' /C calc'!A0,1")).toBe(`"'=cmd|' /C calc'!A0,1"`);
    expect(csvField("\r=1+1")).toBe(`"'\r=1+1"`);
  });

  it("a formula character that is not first is left alone", () => {
    expect(csvField("a=b")).toBe("a=b");
    expect(csvField("me@example.com")).toBe("me@example.com");
    expect(csvField("Al-Rajhi")).toBe("Al-Rajhi");
    expect(csvField("2026-12-09T10:00:00.000Z")).toBe("2026-12-09T10:00:00.000Z");
  });

  it("numbers stay numbers: a negative amount is not text", () => {
    expect(csvField(-1500)).toBe("-1500");
    expect(csvField("-1500")).toBe("-1500");
    expect(csvField("-15.50")).toBe("-15.50");
    expect(csvField(csvMajor(-1550))).toBe("-15.50");
    // ...but a number followed by anything else is text again.
    expect(csvField("-15.50+A1")).toBe("'-15.50+A1");
    expect(csvField("+15")).toBe("'+15");
  });
});

describe("toCsv", () => {
  it("joins fields with commas and records with CRLF, neutralising every cell", () => {
    expect(toCsv([["Title", "Value"], ["=1+1", 100], ["a,b", null]])).toBe("Title,Value\r\n'=1+1,100\r\n\"a,b\",");
  });
});

describe("csvMajor", () => {
  it("renders integer minor units as a major-unit number without separators", () => {
    expect(csvMajor(150000)).toBe("1500");
    expect(csvMajor(150050)).toBe("1500.50");
    expect(csvMajor(5)).toBe("0.05");
    expect(csvMajor(0)).toBe("0");
    expect(csvMajor(null)).toBe("");
    expect(csvMajor(undefined)).toBe("");
  });
});

describe("csvStatusLabel / csvFilename / csvResponse", () => {
  it("localises known statuses and passes unknown ones through", () => {
    expect(csvStatusLabel("WON", "en")).toBe("Won");
    expect(csvStatusLabel("WON", "ar")).toBe("ناجحة");
    expect(csvStatusLabel("SOMETHING_NEW", "en")).toBe("SOMETHING_NEW");
    expect(csvStatusLabel(null, "en")).toBe("");
  });

  it("names the file by content and UTC date", () => {
    expect(csvFilename("deals")).toMatch(/^nexora-deals-\d{4}-\d{2}-\d{2}\.csv$/);
  });

  it("answers a BOM-prefixed UTF-8 attachment", async () => {
    const res = csvResponse("x.csv", "a,b");
    expect(res.status).toBe(200);
    expect(res.headers.get("content-type")).toBe("text/csv; charset=utf-8");
    expect(res.headers.get("content-disposition")).toBe('attachment; filename="x.csv"');
    const bytes = new Uint8Array(await res.arrayBuffer());
    expect([...bytes.slice(0, 3)]).toEqual([0xef, 0xbb, 0xbf]);
  });
});
