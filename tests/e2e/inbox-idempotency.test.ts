/**
 * E2E — capture idempotency (qa-api milestone criterion).
 *
 * POST /api/inbox is idempotent on originalRef per owner: duplicate
 * webhook retries never duplicate records — the replay returns the
 * ORIGINAL item (200 + deduplicated:true) instead of creating a second one.
 */
import { describe, it, expect, afterAll } from "vitest";
import { api, body, IBRAHEM, unique } from "./helpers";

interface InboxItemRecord {
  id: string;
  channel?: string;
  originalRef?: string | null;
}

const created: string[] = [];

describe("inbox capture idempotency", () => {
  it("replaying the same originalRef returns the original record and creates nothing", async () => {
    const ref = unique("E2E-idem-ref");
    const payload = {
      channel: "MANUAL",
      senderName: "E2E Idempotency Probe",
      content: "E2E idempotency capture — duplicate webhook retry must not create a second record.",
      originalRef: ref,
    };

    const first = await api("/api/inbox", { method: "POST", userId: IBRAHEM, body: payload });
    expect(first.status).toBe(201);
    const firstData = await body<{ item: InboxItemRecord }>(first);
    expect(firstData.item.originalRef).toBe(ref);
    created.push(firstData.item.id);

    // Replay — exact same payload (a webhook retry).
    const replay = await api("/api/inbox", { method: "POST", userId: IBRAHEM, body: payload });
    expect(replay.status).toBe(200);
    const replayData = await body<{ item: InboxItemRecord; deduplicated?: boolean }>(replay);
    expect(replayData.deduplicated).toBe(true);
    expect(replayData.item.id).toBe(firstData.item.id); // same record, no dup

    // A different owner is a different idempotency domain — but the privacy
    // boundary means B creating the same ref is a NEW record for B (per-owner
    // scoping is the documented contract). Keep it simple: verify the same
    // owner replaying twice more still returns the original id.
    const replay2 = await api("/api/inbox", { method: "POST", userId: IBRAHEM, body: payload });
    expect(replay2.status).toBe(200);
    const replay2Data = await body<{ item: InboxItemRecord }>(replay2);
    expect(replay2Data.item.id).toBe(firstData.item.id);
  });

  it("a capture WITHOUT originalRef always creates a new record (no accidental dedupe)", async () => {
    const payload = {
      channel: "MANUAL",
      senderName: "E2E Idempotency Probe",
      content: "E2E no-ref capture — manual captures are never deduplicated.",
    };
    const a = await api("/api/inbox", { method: "POST", userId: IBRAHEM, body: payload });
    const b = await api("/api/inbox", { method: "POST", userId: IBRAHEM, body: payload });
    expect(a.status).toBe(201);
    expect(b.status).toBe(201);
    const aData = await body<{ item: InboxItemRecord }>(a);
    const bData = await body<{ item: InboxItemRecord }>(b);
    expect(aData.item.id).not.toBe(bData.item.id);
    created.push(aData.item.id, bData.item.id);
  });

  afterAll(async () => {
    // Best-effort cleanup — tolerate 404/409 on already-processed items.
    for (const id of created) {
      const res = await api(`/api/inbox/${id}`, { method: "DELETE", userId: IBRAHEM });
      if (res.status !== 200 && res.status !== 204 && res.status !== 404) {
        console.log(`[idem cleanup] item ${id} delete -> ${res.status}`);
      }
    }
  });
});
