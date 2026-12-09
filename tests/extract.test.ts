/**
 * Unit tests — the capture extraction pipeline (src/lib/extract.ts, issue #44).
 *
 * R4: whatever the model returns is stored as Evidence with origin
 * AI_EXTRACTED and status UNVERIFIED — model confidence is information, never
 * verification. The AI SDK and the database are fakes; no network is used.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

type Row = Record<string, unknown>;
const state = vi.hoisted(() => ({
  item: null as Record<string, unknown> | null,
  evidence: [] as Record<string, unknown>[],
  statuses: [] as string[],
  audits: [] as unknown[][],
  refreshes: [] as string[][],
  reply: "{}" as string | Error,
  /** Simulates the owner deleting the capture while the AI call is in flight. */
  deleteDuringCall: false,
}));

vi.mock("@/lib/db", () => ({
  db: {
    inboxItem: {
      findUnique: async () => (state.item ? { ...state.item } : null),
      update: async ({ data }: { data: { status: string } }) => {
        state.statuses.push(data.status);
        if (state.item) state.item.status = data.status;
        return state.item;
      },
    },
    evidence: {
      create: async ({ data }: { data: Row }) => {
        const row = { id: `ev-${state.evidence.length + 1}`, ...data };
        state.evidence.push(row);
        return row;
      },
    },
  },
}));
vi.mock("@/lib/audit", () => ({ audit: async (...args: unknown[]) => { state.audits.push(args); } }));
vi.mock("@/lib/events-bus", () => ({ publishRefresh: (_u: string, r: string[]) => { state.refreshes.push(r); } }));
vi.mock("z-ai-web-dev-sdk", () => ({
  default: {
    create: async () => ({
      chat: {
        completions: {
          create: async () => {
            if (state.deleteDuringCall) state.item = null;
            if (state.reply instanceof Error) throw state.reply;
            return { choices: [{ message: { content: state.reply } }] };
          },
        },
      },
    }),
  },
}));

import { processInboxItem } from "@/lib/extract";

const OWNER = "u1";

beforeEach(() => {
  state.item = { id: "in-1", ownerId: OWNER, status: "NEW", channel: "MANUAL", content: "Need 3 reefer trucks", originalRef: null };
  state.evidence = [];
  state.statuses = [];
  state.audits = [];
  state.refreshes = [];
  state.reply = JSON.stringify({ summary: "Buyer needs reefer trucks", confidence: 0.92, contentAr: null });
  state.deleteDuringCall = false;
});
afterEach(() => vi.restoreAllMocks());

describe("processInboxItem", () => {
  it("stores the extraction as UNVERIFIED, AI_EXTRACTED evidence — however confident the model is (R4)", async () => {
    state.reply = JSON.stringify({ summary: "s", confidence: 1 });
    await processInboxItem("in-1", OWNER);
    expect(state.evidence).toHaveLength(1);
    expect(state.evidence[0]).toMatchObject({
      subjectType: "INBOX", subjectId: "in-1", origin: "AI_EXTRACTED", status: "UNVERIFIED", createdBy: OWNER, confidence: 100,
    });
    expect(state.evidence[0]).not.toHaveProperty("reviewerId");
    expect(state.evidence[0]).not.toHaveProperty("verifiedAt");
  });

  it("moves the capture NEW → PROCESSING → PROCESSED, audits it and refreshes the owner's inbox", async () => {
    await processInboxItem("in-1", OWNER);
    expect(state.statuses).toEqual(["PROCESSING", "PROCESSED"]);
    expect(state.audits).toEqual([[OWNER, "inbox.extract", "Evidence", "ev-1", { confidence: 92, channel: "MANUAL" }]]);
    expect(state.refreshes).toEqual([["inbox"], ["inbox", "notifications"]]);
  });

  it.each([
    [0.92, 92], [1, 100], [0.004, 0], [55, 55], [55.6, 56], [140, 100], [-5, 0], [0, 0], ["high", null], [undefined, null],
  ])("normalises model confidence %j to %j on the 0–100 scale", async (given, stored) => {
    state.reply = JSON.stringify({ summary: "s", confidence: given });
    await processInboxItem("in-1", OWNER);
    expect(state.evidence[0].confidence).toBe(stored);
  });

  it("keeps the original-language text in contentAr, outside the structured draft", async () => {
    state.reply = JSON.stringify({ summary: "Buyer needs trucks", contentAr: "  أحتاج ٣ شاحنات مبردة  ", confidence: 80 });
    await processInboxItem("in-1", OWNER);
    expect(state.evidence[0].contentAr).toBe("أحتاج ٣ شاحنات مبردة");
    expect(JSON.parse(state.evidence[0].content as string)).toEqual({ summary: "Buyer needs trucks", confidence: 80 });
  });

  it("accepts a fenced JSON reply; a reply that is not JSON becomes a low-confidence summary", async () => {
    state.reply = "```json\n{\"summary\":\"fenced\",\"confidence\":70}\n```";
    await processInboxItem("in-1", OWNER);
    expect(JSON.parse(state.evidence[0].content as string).summary).toBe("fenced");

    state.item = { ...state.item!, status: "NEW" };
    state.reply = "Sorry, I cannot help with that.";
    await processInboxItem("in-1", OWNER);
    expect(state.evidence[1]).toMatchObject({ status: "UNVERIFIED", confidence: 40 });
    expect(JSON.parse(state.evidence[1].content as string).summary).toBe("Sorry, I cannot help with that.");
  });

  it("labels a voice capture as a transcription and keeps the source reference", async () => {
    state.item = { ...state.item!, channel: "VOICE", originalRef: "voice:abc" };
    await processInboxItem("in-1", OWNER);
    expect(state.evidence[0]).toMatchObject({ kind: "transcription", sourceRef: "voice:abc" });
  });

  it("does nothing for a capture that belongs to someone else, is missing or is archived", async () => {
    await processInboxItem("in-1", "u2");
    state.item = { ...state.item!, status: "ARCHIVED" };
    await processInboxItem("in-1", OWNER);
    state.item = null;
    await processInboxItem("in-1", OWNER);
    expect(state.evidence).toEqual([]);
    expect(state.statuses).toEqual([]);
    expect(state.audits).toEqual([]);
  });

  it("writes no evidence when the capture was deleted while the AI call was running", async () => {
    state.deleteDuringCall = true;
    await processInboxItem("in-1", OWNER);
    expect(state.evidence).toEqual([]);
    expect(state.statuses).toEqual(["PROCESSING"]);
  });

  it("an AI failure never throws: the capture returns to NEW for a later retry and no evidence is written", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    state.reply = new Error("AI unavailable");
    await expect(processInboxItem("in-1", OWNER)).resolves.toBeUndefined();
    expect(state.evidence).toEqual([]);
    expect(state.statuses).toEqual(["PROCESSING", "NEW"]);
  });
});
