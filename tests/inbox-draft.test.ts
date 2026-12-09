/**
 * Unit tests — src/lib/inbox-draft.ts (Inbox structured-draft normaliser).
 *
 * Contract: follow-up tasks accept BOTH the seeded string shape and the
 * extractor `{ title, priority }` shape; blank items are dropped so the UI
 * never renders an empty bullet (#53). The opportunity block accepts both
 * `budget`+`currency` (extractor) and `budgetSar` (seed).
 */
import { describe, it, expect } from "vitest";
import { draftTaskTitles, normalizeDraftOpportunity, parseDraftJson } from "@/lib/inbox-draft";

describe("draftTaskTitles", () => {
  it("reads plain strings (seed shape)", () => {
    expect(draftTaskTitles(["Send references", "Confirm purity format"])).toEqual([
      "Send references",
      "Confirm purity format",
    ]);
  });

  it("reads {title} objects (extractor shape)", () => {
    expect(draftTaskTitles([{ title: "Call Fahad", priority: "HIGH" }, { title: "Draft NDA" }])).toEqual([
      "Call Fahad",
      "Draft NDA",
    ]);
  });

  it("mixes both shapes and trims", () => {
    expect(draftTaskTitles(["  A  ", { title: " B " }])).toEqual(["A", "B"]);
  });

  it("drops items without text — never a blank bullet", () => {
    expect(draftTaskTitles(["", "   ", { title: "" }, { title: null }, { priority: "LOW" }, null, 42])).toEqual([]);
  });

  it("returns [] for non-arrays", () => {
    expect(draftTaskTitles(undefined)).toEqual([]);
    expect(draftTaskTitles(null)).toEqual([]);
    expect(draftTaskTitles("Send references")).toEqual([]);
  });

  it("keeps Arabic text verbatim", () => {
    expect(draftTaskTitles(["إرسال مراجع الموردين إلى ليلى"])).toEqual(["إرسال مراجع الموردين إلى ليلى"]);
  });
});

describe("normalizeDraftOpportunity", () => {
  it("reads the extractor budget + currency (major units)", () => {
    const o = normalizeDraftOpportunity({ title: "Scrap supply", category: "BUYER", budget: 1250.5, currency: "USD" });
    expect(o).toMatchObject({ title: "Scrap supply", category: "BUYER", budget: 1250.5, currency: "USD" });
  });

  it("reads the seeded budgetSar as SAR", () => {
    const o = normalizeDraftOpportunity({ title: "Cold chain", category: "BUYER", budgetSar: 8500000 });
    expect(o).toMatchObject({ budget: 8500000, currency: "SAR" });
  });

  it("returns null when nothing usable is present", () => {
    expect(normalizeDraftOpportunity({ title: null, budget: null })).toBeNull();
    expect(normalizeDraftOpportunity(null)).toBeNull();
  });
});

describe("parseDraftJson", () => {
  it("normalises a seeded draft", () => {
    const d = parseDraftJson(
      JSON.stringify({
        summary: "s",
        person: { name: "Layla", company: null, role: null },
        opportunity: { title: "T", category: "BUYER", budgetSar: 10 },
        tasks: ["a", "b"],
      })
    );
    expect(d?.tasks).toEqual(["a", "b"]);
    expect(d?.opportunity?.budget).toBe(10);
    expect(d?.person?.name).toBe("Layla");
  });

  it("returns null for non-JSON (the extractor's AR mirror is raw text)", () => {
    expect(parseDraftJson("رسالة عادية")).toBeNull();
    expect(parseDraftJson("[1,2]")).toBeNull();
    expect(parseDraftJson(null)).toBeNull();
  });
});
