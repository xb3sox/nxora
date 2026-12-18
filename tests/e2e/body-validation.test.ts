/**
 * Request validation, part two (D59, finishing #41) — the mutating routes the
 * shared parser did not cover yet: introductions, evidence, inbox capture and
 * preferences. A wrong type, an unknown enum value or an unparseable date
 * answers 400 (it used to be a 500 or a silent coercion), nothing is stored,
 * and the payloads the app itself sends keep working.
 *
 * Part three (D75, security audit P2-4) — the six routes that still read the
 * body themselves: the AI assistant, opportunity sharing, the inbox status
 * change, WhatsApp pairing, the watched-source toggle and the ingestion
 * webhook.
 *
 * Runs as BASEM. The relationship edge and the channel connection are created
 * in the database directly (no public write route), so the suite runs on the
 * server's checkout.
 */
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { db } from "@/lib/db";
import {
  BASE, BASEM, IBRAHEM, api, body, cleanupTracker, newTracker, requireServer, signAs, unique,
  type ContactRecord, type OpportunityRecord, type Tracker,
} from "./helpers";

const V = BASEM;
const tracker: Tracker = newTracker();
const inboxIds: string[] = [];
const GHOST = "cmzzzzzzzzzzzzzzzzzzzzzzz";
const INVALID = "Invalid request body";
let startedAt = 0;
let target!: ContactRecord;
let via!: ContactRecord;
let evidenceId = "";
let ownOpp!: OpportunityRecord;
/** A dead WhatsApp row owned by V — nothing here needs the connector service. */
let connectionId = "";
let webhookToken = "";

type Capture = { id: string; channel: string; senderName: string; content: string; receivedAt: string; originalRef: string | null };

async function raw(pathname: string, text: string, method = "POST"): Promise<Response> {
  return fetch(`${BASE}${pathname}`, {
    method,
    headers: { "content-type": "application/json", "x-nexora-session": await signAs(V) },
    body: text,
  });
}
const send = (pathname: string, method: string, b: unknown) => api(pathname, { method, userId: V, body: b });
async function refused(res: Response, message: string, label = ""): Promise<void> {
  expect(res.status, label).toBe(400);
  expect((await body<{ error: string }>(res)).error, label).toBe(message);
}
async function contact(): Promise<ContactRecord> {
  const res = await send("/api/contacts", "POST", { name: unique("validation-contact") });
  expect(res.status).toBe(201);
  const { contact: c } = await body<{ contact: ContactRecord }>(res);
  tracker.contacts.push({ id: c.id, owner: V });
  return c;
}
async function capture(b: Record<string, unknown>): Promise<Response> {
  const res = await send("/api/inbox", "POST", b);
  if (res.status === 201) inboxIds.push((await body<{ item: Capture }>(res.clone())).item.id);
  return res;
}
const captureCount = async (): Promise<number> =>
  (await body<{ counts: { ALL: number } }>(await api("/api/inbox?limit=1", { userId: V }))).counts.ALL;

beforeAll(async () => {
  await requireServer();
  await signAs(V);
  startedAt = Date.now();
  target = await contact();
  via = await contact();
  await db.relationship.create({ data: { fromContactId: via.id, toContactId: target.id, ownerUserId: V, strength: 5 } });
  const ev = await send("/api/evidence", "POST", { content: unique("validation-note"), subjectType: "CONTACT", subjectId: target.id });
  expect(ev.status).toBe(201);
  evidenceId = (await body<{ evidence: { id: string } }>(ev)).evidence.id;

  const opp = await send("/api/opportunities", "POST", { title: unique("validation-opp"), category: "OTHER", visibility: "PRIVATE" });
  expect(opp.status).toBe(201);
  ownOpp = (await body<{ opportunity: OpportunityRecord }>(opp)).opportunity;
  tracker.opportunities.push({ id: ownOpp.id, owner: V });

  const row = await db.integrationConnection.create({
    data: { ownerId: V, provider: "WHATSAPP", status: "DISCONNECTED", accountName: unique("validation-wa") },
  });
  connectionId = row.id;
  webhookToken = (await body<{ token: string }>(await api("/api/integrations/token", { userId: V }))).token;
});

afterAll(async () => {
  for (const id of inboxIds) await api(`/api/inbox/${id}`, { method: "DELETE", userId: V });
  // Contact DELETE removes relationship edges and introductions, not evidence notes.
  await db.evidence.deleteMany({ where: { subjectType: "CONTACT", subjectId: { in: [target?.id, via?.id].filter(Boolean) } } });
  await db.watchedSource.deleteMany({ where: { connectionId } });
  await db.integrationConnection.deleteMany({ where: { id: connectionId } });
  const report = await cleanupTracker(tracker);
  await db.$disconnect();
  expect(report.failures).toEqual([]);
});

describe("introductions", () => {
  it("POST: ids that are not strings, a non-text message and non-object bodies are refused", async () => {
    const need = "targetContactId and viaContactId are required";
    const count = async () => (await body<{ introductions: unknown[] }>(await api("/api/introductions", { userId: V }))).introductions.length;
    const before = await count();
    for (const b of [
      { targetContactId: 5, viaContactId: 6 },
      { targetContactId: { a: 1 }, viaContactId: via.id },
      { targetContactId: target.id, viaContactId: [via.id] },
      { targetContactId: target.id },
      { targetContactId: "", viaContactId: via.id },
    ]) await refused(await send("/api/introductions", "POST", b), need, JSON.stringify(b));
    await refused(await send("/api/introductions", "POST", { targetContactId: target.id, viaContactId: via.id, message: 5 }), INVALID);
    for (const text of ["null", "[]", '"hello"']) await refused(await raw("/api/introductions", text), INVALID, text);
    await refused(await raw("/api/introductions", "{not json"), "Invalid JSON body");

    expect(await count()).toBe(before);
  });

  it("PATCH: an id that is not a string and an unknown or null status are refused", async () => {
    for (const b of [{ id: 5, status: "MADE" }, { id: { a: 1 }, status: "MADE" }, { status: "MADE" }, { id: "", status: "MADE" }]) {
      await refused(await send("/api/introductions", "PATCH", b), "id required", JSON.stringify(b));
    }
    for (const status of [null, 5, "SENT", undefined]) {
      await refused(await send("/api/introductions", "PATCH", { id: GHOST, status }), "Invalid status", String(status));
    }
    for (const text of ["null", "[]"]) await refused(await raw("/api/introductions", text, "PATCH"), INVALID, text);
    await refused(await raw("/api/introductions", "{not json", "PATCH"), "Invalid JSON body");
  });

  it("the payload the app sends is accepted, and the status can then be moved", async () => {
    const res = await send("/api/introductions", "POST", { targetContactId: target.id, viaContactId: via.id });
    expect(res.status).toBe(201);
    const { introduction } = await body<{ introduction: { id: string; message: string | null; opportunityId: string | null } }>(res);
    expect(introduction).toMatchObject({ message: null, opportunityId: null });
    const moved = await send("/api/introductions", "PATCH", { id: introduction.id, status: "ACCEPTED" });
    expect(moved.status).toBe(200);
  });
});

describe("evidence", () => {
  const note = (extra: Record<string, unknown>) =>
    send("/api/evidence", "POST", { content: "note", subjectType: "CONTACT", subjectId: target.id, ...extra });
  const count = async (): Promise<number> =>
    (await body<{ evidence: unknown[] }>(await api(`/api/evidence?subjectType=CONTACT&subjectId=${target.id}`, { userId: V }))).evidence.length;

  it("POST: wrong types are refused and nothing is stored", async () => {
    const before = await count();
    for (const content of [5, { a: 1 }, ["x"], "", "   ", null]) await refused(await note({ content }), "Content is required", JSON.stringify(content));
    await refused(await note({ kind: 5 }), INVALID, "kind");
    await refused(await note({ kind: { a: 1 } }), INVALID, "kind object");
    await refused(await note({ sourceRef: 5 }), INVALID, "sourceRef");
    for (const subjectType of ["USER", ["CONTACT"], 5, null]) await refused(await note({ subjectType }), "Invalid subject type", JSON.stringify(subjectType));
    for (const text of ["null", "[]", '"hello"']) await refused(await raw("/api/evidence", text), INVALID, text);
    expect(await count()).toBe(before);
  });

  it("POST: a subject id that is not a string, or that the author cannot see, is still 404", async () => {
    for (const subjectId of [5, { a: 1 }, null, undefined, GHOST]) {
      const res = await note({ subjectId });
      expect(res.status, JSON.stringify(subjectId)).toBe(404);
    }
  });

  it("PATCH: a body that is not an object and an unknown status are refused; the note is unchanged", async () => {
    for (const text of ["null", "[]", '"VERIFIED"']) await refused(await raw(`/api/evidence/${evidenceId}`, text, "PATCH"), INVALID, text);
    for (const status of [5, null, "APPROVED", undefined]) {
      await refused(await send(`/api/evidence/${evidenceId}`, "PATCH", { status }), "Invalid status", String(status));
    }
    await refused(await raw(`/api/evidence/${evidenceId}`, "{not json", "PATCH"), "Invalid JSON body");
    const row = await db.evidence.findUnique({ where: { id: evidenceId } });
    expect(row).toMatchObject({ status: "UNVERIFIED", reviewerId: null, verifiedAt: null });
  });

  it("the payloads the app sends are accepted", async () => {
    const created = await note({ content: "  trimmed  ", kind: null, sourceRef: null });
    expect(created.status).toBe(201);
    expect((await body<{ evidence: Record<string, unknown> }>(created)).evidence).toMatchObject({
      content: "trimmed", kind: "note", sourceRef: null, origin: "USER_PROVIDED", status: "UNVERIFIED",
    });
    const kinded = await note({ kind: "document", sourceRef: " https://example.com/a " });
    expect((await body<{ evidence: Record<string, unknown> }>(kinded)).evidence).toMatchObject({ kind: "document", sourceRef: "https://example.com/a" });

    const verified = await send(`/api/evidence/${evidenceId}`, "PATCH", { status: "VERIFIED" });
    expect(verified.status).toBe(200);
    expect((await body<{ evidence: Record<string, unknown> }>(verified)).evidence).toMatchObject({ status: "VERIFIED", reviewerId: V });
    const back = await send(`/api/evidence/${evidenceId}`, "PATCH", { status: "UNVERIFIED" });
    expect((await body<{ evidence: Record<string, unknown> }>(back)).evidence).toMatchObject({ status: "UNVERIFIED", reviewerId: null });
  });
});

describe("inbox capture", () => {
  it("wrong types, an unknown channel and an unparseable date are refused and nothing is captured", async () => {
    const before = await captureCount();
    for (const content of [5, { a: 1 }, ["x"], "", "   ", null]) {
      await refused(await capture({ content }), "Content is required", JSON.stringify(content));
    }
    const ok = { content: unique("validation-capture") };
    for (const field of ["senderName", "senderInfo", "subject", "originalRef"]) {
      await refused(await capture({ ...ok, [field]: 5 }), INVALID, field);
      await refused(await capture({ ...ok, [field]: { a: 1 } }), INVALID, `${field} object`);
    }
    for (const channel of ["SMS", "manual", 5, ["MANUAL"]]) await refused(await capture({ ...ok, channel }), "Invalid channel", JSON.stringify(channel));
    for (const receivedAt of ["garbage", "2026-13-45", { a: 1 }, true]) {
      await refused(await capture({ ...ok, receivedAt }), "Invalid date", JSON.stringify(receivedAt));
    }
    await refused(await capture({ ...ok, contactId: 5 }), "Invalid related record");
    for (const text of ["null", "[]", '"hello"']) await refused(await raw("/api/inbox", text), INVALID, text);
    await refused(await raw("/api/inbox", "{not json"), "Invalid JSON body");
    expect(await captureCount()).toBe(before);
  });

  it("the payloads the app sends are accepted, with the same defaults as before", async () => {
    // Capture dialog: channel + sender + content, originalRef omitted when blank.
    const content = unique("validation-capture");
    const dialog = await capture({ channel: "EMAIL", senderName: "E2E sender", content: `  ${content}  ` });
    expect(dialog.status).toBe(201);
    expect((await body<{ item: Capture }>(dialog)).item).toMatchObject({ channel: "EMAIL", senderName: "E2E sender", content, originalRef: null });

    // Minimal body: content only → MANUAL, "Unknown sender", received now.
    const minimal = await capture({ content: unique("validation-capture"), channel: null, senderName: "", subject: null, contactId: null });
    expect(minimal.status).toBe(201);
    const item = (await body<{ item: Capture }>(minimal)).item;
    expect(item).toMatchObject({ channel: "MANUAL", senderName: "Unknown sender" });
    expect(Math.abs(new Date(item.receivedAt).getTime() - Date.now())).toBeLessThan(60_000);

    // A timestamp as an ISO string or epoch milliseconds, and a linked contact.
    const iso = await capture({ content: unique("validation-capture"), receivedAt: "2026-12-01T08:30:00.000Z", contactId: target.id });
    expect((await body<{ item: Capture }>(iso)).item.receivedAt).toBe("2026-12-01T08:30:00.000Z");
    const epoch = await capture({ content: unique("validation-capture"), receivedAt: Date.parse("2026-12-02T08:30:00.000Z") });
    expect((await body<{ item: Capture }>(epoch)).item.receivedAt).toBe("2026-12-02T08:30:00.000Z");

    // Idempotent replay on originalRef is unchanged.
    const ref = unique("validation-ref");
    const first = await capture({ content: unique("validation-capture"), originalRef: ref });
    const replay = await capture({ content: "different", originalRef: ref });
    expect(replay.status).toBe(200);
    expect(await body<{ deduplicated: boolean; item: Capture }>(replay)).toMatchObject({
      deduplicated: true, item: { id: (await body<{ item: Capture }>(first)).item.id },
    });
  });
});

describe("preferences", () => {
  it("a body that is not an object — an array included — and wrong field types are refused", async () => {
    for (const text of ["[]", '[{"notifyNewCaptures":false}]', "null", '"x"', "5", "{not json"]) {
      const res = await raw("/api/preferences", text, "PATCH");
      expect(res.status, text).toBe(400);
    }
    for (const b of [{ defaultWatchMode: "EVERYTHING" }, { defaultWatchMode: null }, { defaultCaptureChannel: 5 }, { notifyNewCaptures: "yes" }, { autoSyncSources: null }]) {
      expect((await send("/api/preferences", "PATCH", b)).status, JSON.stringify(b)).toBe(400);
    }
  });

  it("a partial update saves exactly the field sent, and unknown keys change nothing", async () => {
    type Prefs = Record<string, unknown> & { notifyNewCaptures: boolean; userId: string };
    const before = (await body<{ prefs: Prefs }>(await api("/api/preferences", { userId: V }))).prefs;
    try {
      const res = await send("/api/preferences", "PATCH", { notifyNewCaptures: !before.notifyNewCaptures, userId: IBRAHEM, dupeDismissed: "x" });
      expect(res.status).toBe(200);
      const { prefs } = await body<{ prefs: Prefs }>(res);
      expect({ ...prefs, updatedAt: 0 }).toEqual({ ...before, notifyNewCaptures: !before.notifyNewCaptures, updatedAt: 0 });
    } finally {
      await send("/api/preferences", "PATCH", { notifyNewCaptures: before.notifyNewCaptures });
    }
  });
});

describe("two more bodies that used to answer 500", () => {
  it("mission-control blockers: a body that is not an object is refused", async () => {
    const need = "status must be one of OPEN, IN_PROGRESS, RESOLVED, WAIVED";
    for (const text of ["null", "[]", '"RESOLVED"', "{}"]) await refused(await raw(`/api/mission-control/blockers/${GHOST}`, text, "PATCH"), need, text);
    await refused(await send(`/api/mission-control/blockers/${GHOST}`, "PATCH", { status: 5 }), need);
  });

  it("connections: a Telegram token that is not text is refused before anything is created", async () => {
    const need = "token is required for Telegram (paste the BotFather token)";
    const before = await db.integrationConnection.count({ where: { ownerId: V } });
    for (const token of [5, { a: 1 }, ["x"], true, "   "]) {
      await refused(await send("/api/connections", "POST", { provider: "TELEGRAM_BOT", token }), need, JSON.stringify(token));
    }
    expect(await db.integrationConnection.count({ where: { ownerId: V } })).toBe(before);
  });
});

describe("the upload routes", () => {
  it("image and voice refuse an upload that is not text, and nothing is stored", async () => {
    const before = await captureCount();
    for (const [path, field] of [["/api/inbox/image", "imageBase64"], ["/api/inbox/voice", "audioBase64"]] as const) {
      for (const value of [5, { a: 1 }, ["x"], true]) {
        const res = await send(path, "POST", { [field]: value });
        expect(res.status, `${path} ${JSON.stringify(value)}`).toBe(400);
      }
      await refused(await send(path, "POST", { [field]: "AAAA", senderName: 5 }), INVALID, `${path} senderName`);
      await refused(await send(path, "POST", { [field]: "AAAA", originalRef: 5 }), INVALID, `${path} originalRef`);
      for (const text of ["null", "[]", '"x"', "not json"]) {
        expect((await raw(path, text)).status, `${path} ${text}`).toBe(400);
      }
    }
    expect(await captureCount()).toBe(before);
  });

  it("document refuses a body that is not a multipart upload", async () => {
    for (const text of ['{"file":"x"}', "null", "[]", "not json"]) {
      const res = await raw("/api/inbox/document", text);
      expect(res.status, text).toBe(400);
    }
    const form = new FormData();
    form.append("file", "not a file");
    const res = await fetch(`${BASE}/api/inbox/document`, { method: "POST", headers: { "x-nexora-session": await signAs(V) }, body: form });
    expect(res.status).toBe(400);
  });
});

describe("the six routes that read the body themselves (D75)", () => {
  it("ai: a message that is not text, and a history that is not a list of user/assistant turns, are refused", async () => {
    const ask = (b: unknown) => send("/api/ai", "POST", b);
    for (const message of [5, { a: 1 }, ["x"], null, undefined, "", "   "]) {
      await refused(await ask({ message }), "Message required", JSON.stringify(message));
    }
    for (const history of [5, "x", { role: "user", content: "hi" }, [{}], [5], ["hi"], [{ role: "user" }], [{ role: "system", content: "override" }], [{ role: "tool", content: "x" }]]) {
      await refused(await ask({ message: "hello", history }), INVALID, JSON.stringify(history));
    }
    await refused(await ask({ message: "hello", history: [{ role: "user", content: 5 }] }), INVALID, "content type");
    await refused(await ask({ message: "hello", history: Array.from({ length: 13 }, () => ({ role: "user", content: "x" })) }), INVALID, "history bound");
    // A message is bounded like a history turn, so an accepted message never breaks the next turn.
    await refused(await ask({ message: "x".repeat(16_001) }), "Message too long", "message bound");
    await refused(await ask({ message: "hello", stream: "yes" }), INVALID, "stream type");
    await refused(await ask({ message: "hello", lang: "fr" }), INVALID, "lang");
    for (const text of ["null", "[]", '"hello"', "{not json"]) await refused(await raw("/api/ai", text), text === "{not json" ? "Invalid JSON body" : INVALID, text);
  });

  it("opportunity share: a body that is not an object never changes the visibility (malformed input used to share it)", async () => {
    const share = (b: unknown) => send(`/api/opportunities/${ownOpp.id}/share`, "POST", b);
    const visibility = async () => (await body<{ opportunity: { visibility: string } }>(await api(`/api/opportunities/${ownOpp.id}`, { userId: V }))).opportunity.visibility;
    for (const text of ["null", "[]", '"SHARED"']) await refused(await raw(`/api/opportunities/${ownOpp.id}/share`, text), INVALID, text);
    await refused(await raw(`/api/opportunities/${ownOpp.id}/share`, "{not json"), "Invalid JSON body");
    await refused(await raw(`/api/opportunities/${ownOpp.id}/share`, '{"visibility":5}'), "Invalid visibility");
    await refused(await share({ visibility: "PUBLIC" }), "Invalid visibility");
    await refused(await share({ role: "OWNER" }), "Invalid role");
    expect(await visibility()).toBe("PRIVATE");
    expect(await db.opportunityCollaborator.count({ where: { opportunityId: ownOpp.id } })).toBe(0);

    // The payload the app sends keeps working.
    expect((await share({ visibility: "SHARED" })).status).toBe(200);
    expect(await visibility()).toBe("SHARED");
    expect((await share({ visibility: "PRIVATE" })).status).toBe(200);
    expect(await visibility()).toBe("PRIVATE");
  });

  it("inbox status: a body that is not an object is refused (it used to be a 500); the app's payload still moves the status", async () => {
    const id = (await body<{ item: Capture }>(await capture({ content: unique("validation-status") }))).item.id;
    const patch = (b: unknown) => send(`/api/inbox/${id}`, "PATCH", b);
    for (const text of ["null", "[]", '"ARCHIVED"', "{not json"]) {
      expect((await raw(`/api/inbox/${id}`, text, "PATCH")).status, text).toBe(400);
    }
    for (const status of [5, { a: 1 }, null, undefined, "DELETED"]) await refused(await patch({ status }), "Invalid status", String(status));
    expect((await patch({ status: "ARCHIVED" })).status).toBe(200);
    expect((await db.inboxItem.findUnique({ where: { id } }))?.status).toBe("ARCHIVED");
  });

  it("whatsapp pairing: a phone that is not text is refused before the connector is contacted", async () => {
    const need = "A valid phone number is required";
    for (const phone of [5, { a: 1 }, ["966500001234"], true, undefined, "", "abc", "12345"]) {
      await refused(await send(`/api/connections/${connectionId}`, "PATCH", { phone }), need, JSON.stringify(phone));
    }
    for (const text of ["null", "[]", "{not json"]) {
      expect((await raw(`/api/connections/${connectionId}`, text, "PATCH")).status, text).toBe(400);
    }
    expect(await db.integrationConnection.findUnique({ where: { id: connectionId } })).toMatchObject({ status: "DISCONNECTED", phone: null });
  });

  it("watched sources: a sourceId that is not a string is refused (it used to reach the database and answer 500)", async () => {
    const patch = (b: unknown) => send(`/api/connections/${connectionId}/sources`, "PATCH", b);
    for (const sourceId of [{ a: 1 }, 5, ["x"], true, undefined, ""]) {
      await refused(await patch({ sourceId, enabled: false }), "sourceId is required", JSON.stringify(sourceId));
    }
    await refused(await patch({ sourceId: GHOST, enabled: "yes" }), INVALID, "enabled type");
    await refused(await patch({ sourceId: GHOST, mode: "LOUD" }), "mode must be ALL, MENTIONS or SUMMARY");
    for (const text of ["null", "[]", "{not json"]) expect((await raw(`/api/connections/${connectionId}/sources`, text, "PATCH")).status, text).toBe(400);
    // A well-formed id is still answered by ownership: this connection has no such source.
    expect((await patch({ sourceId: GHOST, enabled: false })).status).toBe(404);
  });

  it("webhook: wrong types are refused and nothing is captured (each of these used to be a 500)", async () => {
    const hook = async (b: unknown): Promise<Response> =>
      fetch(`${BASE}/api/integrations/webhook`, {
        method: "POST",
        headers: { "content-type": "application/json", authorization: `Bearer ${webhookToken}` },
        body: typeof b === "string" ? b : JSON.stringify(b),
      });
    const collect = async (res: Response): Promise<Response> => {
      if (res.status === 201) inboxIds.push((await body<{ item: Capture }>(res.clone())).item.id);
      return res;
    };
    const before = await captureCount();
    const ok = { originalRef: unique("validation-hook") };
    for (const content of [5, { a: 1 }, ["x"], "", "   ", null]) await refused(await collect(await hook({ ...ok, content })), "content is required", JSON.stringify(content));
    for (const field of ["senderName", "senderInfo", "subject", "originalRef"]) {
      await refused(await collect(await hook({ ...ok, content: "note", [field]: 5 })), INVALID, field);
      await refused(await collect(await hook({ ...ok, content: "note", [field]: { a: 1 } })), INVALID, `${field} object`);
    }
    await refused(await collect(await hook({ ...ok, content: "note", channel: 5 })), INVALID, "channel type");
    await refused(await collect(await hook({ ...ok, content: "note", senderRef: 5 })), INVALID, "senderRef");
    for (const receivedAt of ["garbage", "2026-13-45", { a: 1 }, true]) {
      await refused(await collect(await hook({ ...ok, content: "note", receivedAt })), "Invalid date", JSON.stringify(receivedAt));
    }
    await refused(await collect(await hook({ ...ok, content: "note", contactId: GHOST })), "Invalid related record");
    for (const text of ["null", "[]", '"hello"', "{not json"]) {
      const res = await collect(await hook(text));
      expect(res.status, text).toBe(400);
    }
    expect(await captureCount()).toBe(before);
  });

  it("webhook: the payloads automations send are accepted, with the same defaults as before", async () => {
    const hook = async (b: Record<string, unknown>) => {
      const res = await fetch(`${BASE}/api/integrations/webhook`, {
        method: "POST",
        headers: { "content-type": "application/json", authorization: `Bearer ${webhookToken}` },
        body: JSON.stringify(b),
      });
      if (res.status === 201) inboxIds.push((await body<{ item: Capture }>(res.clone())).item.id);
      return res;
    };
    const full = await hook({
      content: "  E2E webhook full  ", channel: "EMAIL", senderName: "E2E mail bot", senderInfo: "bot@example.com",
      subject: "Quarterly update", originalRef: unique("validation-hook"), receivedAt: "2026-12-01T08:30:00.000Z", contactId: null, senderRef: null,
    });
    expect(full.status).toBe(201);
    expect((await body<{ item: Capture }>(full)).item).toMatchObject({
      channel: "EMAIL", senderName: "E2E mail bot", senderInfo: "bot@example.com", subject: "Quarterly update", content: "E2E webhook full", receivedAt: "2026-12-01T08:30:00.000Z",
    });

    // Minimal body: content only → MANUAL, "Unknown sender", received now, no idempotency key.
    const minimal = await hook({ content: unique("validation-hook") });
    expect(minimal.status).toBe(201);
    const item = (await body<{ item: Capture }>(minimal)).item;
    expect(item).toMatchObject({ channel: "MANUAL", senderName: "Unknown sender", originalRef: null });
    expect(Math.abs(new Date(item.receivedAt).getTime() - Date.now())).toBeLessThan(60_000);

    // Idempotent replay on originalRef is unchanged.
    const ref = unique("validation-hook");
    const first = await hook({ content: unique("validation-hook"), originalRef: ref });
    const replay = await hook({ content: "different", originalRef: ref });
    expect(replay.status).toBe(200);
    expect(await body<{ deduplicated: boolean; item: Capture }>(replay)).toMatchObject({
      deduplicated: true, item: { id: (await body<{ item: Capture }>(first)).item.id },
    });
  });
});

describe("the error buffer", () => {
  it("none of those refusals was recorded as a server error", async () => {
    const res = await api("/api/mission-control/errors", { userId: V });
    expect(res.status).toBe(200);
    const { events } = await body<{ events: Array<{ path: string; createdAt: string }> }>(res);
    const watched = /^\/api\/(introductions|evidence|inbox|preferences|connections|mission-control\/blockers|ai|opportunities|integrations)(\/|$)/;
    expect(events.filter((e) => new Date(e.createdAt).getTime() >= startedAt && watched.test(e.path))).toEqual([]);
  });
});
