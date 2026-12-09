/**
 * Route coverage (issue #44) — every route the 2026-12-09 audit listed as
 * untested gets at least one authorised request and one denied or invalid one.
 *
 *   network        contacts/dupes, contacts/merge, relationships/paths, companies
 *   pipeline       matches POST, dashboard, audit, both CSV exports
 *   inbox          [id]/extract, process, image
 *   account        sessions, preferences, events, events/ticket
 *   connections    the 6 session routes and the 2 service-token routes
 *   mission control  overview, detail, errors, blockers, gates/approve, verify, reconcile
 *
 * Evidence and introductions have their own suites (privacy-hardening,
 * body-validation, introductions). A = IBRAHEM, B = BASEM.
 *
 * No test depends on the AI provider or on the connector service being up.
 * Fixtures the public API cannot create (a relationship edge, a channel
 * connection, a watched source) are written to the database directly, so the
 * suite runs on the server's checkout. Two success paths are deliberately not
 * exercised because they write permanent governance history: resolving a
 * Mission Control blocker and recording the human release approval.
 */
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { db } from "@/lib/db";
import {
  BASE, BASEM, IBRAHEM, api, body, cleanupTracker, newTracker, requireServer, signAs, unique,
  type ContactRecord, type DealRecord, type OpportunityRecord, type Tracker,
} from "./helpers";

const A = IBRAHEM;
const B = BASEM;
const tracker: Tracker = newTracker();
const inboxIds: Array<{ id: string; owner: string }> = [];
const companyIds: string[] = [];
const dismissedKeys: string[] = [];
const GHOST = "cmzzzzzzzzzzzzzzzzzzzzzzz";
const SERVICE_TOKEN = process.env.NEXT_INTERNAL_SERVICE_TOKEN ?? "";
const ERROR_PATH = "e2e:route-coverage";
/** 1×1 transparent PNG. */
const PNG = "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==";

const errorOf = async (res: Response): Promise<string> => (await body<{ error: string }>(res)).error;

async function contact(userId: string, extra: Record<string, unknown> = {}): Promise<ContactRecord> {
  const res = await api("/api/contacts", { method: "POST", userId, body: { name: unique("coverage-contact"), visibility: "PRIVATE", ...extra } });
  expect(res.status).toBe(201);
  const { contact: c } = await body<{ contact: ContactRecord }>(res);
  tracker.contacts.push({ id: c.id, owner: userId });
  return c;
}
async function opp(userId: string, extra: Record<string, unknown> = {}): Promise<OpportunityRecord> {
  const res = await api("/api/opportunities", {
    method: "POST", userId, body: { title: unique("coverage-opp"), category: "OTHER", visibility: "PRIVATE", ...extra },
  });
  expect(res.status).toBe(201);
  const { opportunity } = await body<{ opportunity: OpportunityRecord }>(res);
  tracker.opportunities.push({ id: opportunity.id, owner: userId });
  return opportunity;
}
/** Open a streaming response just long enough to read its status line. */
async function openStream(pathname: string, headers: Record<string, string> = {}): Promise<{ status: number; type: string }> {
  const ctl = new AbortController();
  try {
    const res = await fetch(`${BASE}${pathname}`, { headers, signal: ctl.signal });
    return { status: res.status, type: res.headers.get("content-type") ?? "" };
  } finally {
    ctl.abort();
  }
}

beforeAll(async () => {
  await requireServer();
  await signAs(A);
  await signAs(B);
});

afterAll(async () => {
  for (const i of inboxIds) await api(`/api/inbox/${i.id}`, { method: "DELETE", userId: i.owner });
  const report = await cleanupTracker(tracker);
  await db.company.deleteMany({ where: { id: { in: companyIds } } });
  await db.mcErrorEvent.deleteMany({ where: { path: ERROR_PATH } });
  // Dismissed-pair keys of contacts that no longer exist: take them out again.
  if (dismissedKeys.length) {
    const prefs = await db.userPrefs.findUnique({ where: { userId: A } });
    if (prefs) {
      const kept = (JSON.parse(prefs.dupeDismissed) as string[]).filter((k) => !dismissedKeys.includes(k));
      await db.userPrefs.update({ where: { userId: A }, data: { dupeDismissed: JSON.stringify(kept) } });
    }
  }
  await db.$disconnect();
  expect(report.failures).toEqual([]);
});

describe("without a session", () => {
  it("every listed route answers 401", async () => {
    const routes: Array<[string, string]> = [
      ["GET", "/api/contacts/dupes"], ["POST", "/api/contacts/dupes"], ["POST", "/api/contacts/merge"],
      ["GET", `/api/relationships/paths?targetContactId=${GHOST}`], ["GET", "/api/companies"], ["POST", "/api/companies"],
      ["POST", "/api/matches"], ["GET", "/api/dashboard"], ["GET", "/api/audit"],
      ["GET", "/api/deals/export"], ["GET", "/api/opportunities/export"],
      ["GET", "/api/evidence"], ["POST", "/api/evidence"], ["PATCH", `/api/evidence/${GHOST}`], ["DELETE", `/api/evidence/${GHOST}`],
      ["POST", `/api/inbox/${GHOST}/extract`], ["POST", "/api/inbox/process"], ["POST", "/api/inbox/image"],
      ["GET", "/api/sessions"], ["DELETE", "/api/sessions?others=true"],
      ["GET", "/api/preferences"], ["PATCH", "/api/preferences"],
      ["GET", "/api/events"], ["POST", "/api/events/ticket"],
      ["GET", "/api/connections"], ["POST", "/api/connections"],
      ["PATCH", `/api/connections/${GHOST}`], ["DELETE", `/api/connections/${GHOST}?remove=true`],
      ["GET", `/api/connections/${GHOST}/check`], ["GET", `/api/connections/${GHOST}/qr`],
      ["POST", `/api/connections/${GHOST}/socket-ticket`],
      ["GET", `/api/connections/${GHOST}/sources`], ["PATCH", `/api/connections/${GHOST}/sources`],
      // Service-token routes: no token is 401 as well.
      ["POST", "/api/connections/events"], ["GET", `/api/connections/watched?connectionId=${GHOST}`],
      ["GET", "/api/mission-control/overview"], ["GET", "/api/mission-control/detail"],
      ["GET", "/api/mission-control/errors"], ["POST", "/api/mission-control/errors"],
      ["PATCH", "/api/mission-control/blockers/b-auth-hardening"], ["POST", "/api/mission-control/gates/g-release-approval/approve"],
      ["POST", "/api/mission-control/verify"], ["POST", "/api/mission-control/reconcile"],
    ];
    for (const [method, pathname] of routes) {
      const res = await api(pathname, { method, body: method === "GET" || method === "DELETE" ? undefined : {} });
      expect(res.status, `${method} ${pathname}`).toBe(401);
      await res.arrayBuffer();
    }
  });

  it("a session cannot stand in for the service token", async () => {
    const token = await signAs(A);
    const events = await fetch(`${BASE}/api/connections/events`, {
      method: "POST", headers: { "content-type": "application/json", "x-nexora-session": token }, body: JSON.stringify({ connectionId: GHOST, type: "status", status: "CONNECTED" }),
    });
    expect(events.status).toBe(401);
    const watched = await fetch(`${BASE}/api/connections/watched?connectionId=${GHOST}`, { headers: { "x-nexora-session": token } });
    expect(watched.status).toBe(401);
  });
});

describe("network", () => {
  it("contacts/dupes lists an explained pair of own contacts; dismissing it is owner-only and sticks", async () => {
    const name = unique("coverage-twin");
    const [one, two] = [await contact(A, { name, phone: "+966 50 000 1234" }), await contact(A, { name, phone: "966500001234" })];
    const key = [one.id, two.id].sort().join("|");
    type Pair = { key: string; aId: string; bId: string; reasons: string[] };
    const pairs = async (userId: string) => (await body<{ pairs: Pair[] }>(await api("/api/contacts/dupes", { userId }))).pairs;

    const found = (await pairs(A)).find((p) => p.key === key);
    expect(found?.reasons).toEqual(expect.arrayContaining(["nameIdentical", "samePhone"]));
    expect((await pairs(B)).some((p) => p.key === key)).toBe(false);

    const dismiss = (userId: string, b: unknown) => api("/api/contacts/dupes", { method: "POST", userId, body: b });
    expect((await dismiss(A, {})).status).toBe(400);
    expect((await dismiss(A, { aId: one.id, bId: one.id })).status).toBe(400);
    expect((await dismiss(A, { aId: one.id, bId: 5 })).status).toBe(400);
    expect((await dismiss(B, { aId: one.id, bId: two.id })).status).toBe(404);
    expect((await dismiss(A, { aId: one.id, bId: GHOST })).status).toBe(404);
    expect((await pairs(A)).some((p) => p.key === key)).toBe(true);

    dismissedKeys.push(key);
    expect((await dismiss(A, { aId: two.id, bId: one.id })).status).toBe(200);
    expect((await pairs(A)).some((p) => p.key === key)).toBe(false);
  });

  it("contacts/merge folds an own duplicate into the primary; a self-merge and a missing id are refused", async () => {
    const [primary, secondary] = [await contact(A), await contact(A)];
    const merge = (userId: string, b: unknown) => api("/api/contacts/merge", { method: "POST", userId, body: b });
    expect((await merge(A, {})).status).toBe(400);
    const self = await merge(A, { primaryId: primary.id, secondaryId: primary.id });
    expect(self.status).toBe(400);
    expect(await errorOf(self)).toBe("A contact cannot be merged with itself");
    expect((await merge(A, { primaryId: primary.id, secondaryId: GHOST })).status).toBeGreaterThanOrEqual(400);
    // The other partner cannot merge A's private contacts.
    expect((await merge(B, { primaryId: primary.id, secondaryId: secondary.id })).status).toBeGreaterThanOrEqual(400);
    expect((await api(`/api/contacts/${secondary.id}`, { userId: A })).status).toBe(200);

    expect((await merge(A, { primaryId: primary.id, secondaryId: secondary.id })).status).toBe(200);
    expect((await api(`/api/contacts/${secondary.id}`, { userId: A })).status).toBe(404);
    expect((await api(`/api/contacts/${primary.id}`, { userId: A })).status).toBe(200);
  });

  it("relationships/paths shows the owner a path and the other partner nothing", async () => {
    const [target, via] = [await contact(A), await contact(A)];
    await db.relationship.create({ data: { fromContactId: via.id, toContactId: target.id, ownerUserId: A, strength: 7 } });
    type Path = { via: { id: string }; hops: number; strength: number };
    const paths = async (userId: string, q: string) => (await body<{ paths: Path[] }>(await api(`/api/relationships/paths${q}`, { userId }))).paths;

    expect(await paths(A, `?targetContactId=${target.id}`)).toMatchObject([{ via: { id: via.id }, hops: 1, strength: 7 }]);
    expect(await paths(B, `?targetContactId=${target.id}`)).toEqual([]);
    expect(await paths(A, `?targetContactId=${GHOST}`)).toEqual([]);
    expect(await paths(A, "")).toEqual([]);
  });

  it("companies: a private company is created and listed for its owner only; a missing name is refused", async () => {
    const name = unique("coverage-company");
    const created = await api("/api/companies", { method: "POST", userId: A, body: { name, visibility: "PRIVATE" } });
    expect(created.status).toBe(201);
    const { company } = await body<{ company: { id: string; name: string; visibility: string; ownerId: string } }>(created);
    companyIds.push(company.id);
    expect(company).toMatchObject({ name, visibility: "PRIVATE", ownerId: A });

    const names = async (userId: string) =>
      (await body<{ companies: Array<{ name: string }> }>(await api("/api/companies", { userId }))).companies.map((c) => c.name);
    expect(await names(A)).toContain(name);
    expect(await names(B)).not.toContain(name);

    const bad = await api("/api/companies", { method: "POST", userId: A, body: { industry: "Logistics" } });
    expect(bad.status).toBe(400);
    expect(await errorOf(bad)).toBe("Name is required");
  });
});

describe("pipeline", () => {
  it("matches POST: an owner records a decision; the other partner and a bad status are refused", async () => {
    const topic = unique("coverage-topic").toLowerCase();
    const shared = { currency: "SAR", location: "Riyadh", timeline: "Q1 2027" };
    const buyer = await opp(A, { ...shared, category: "BUYER", budget: "10000", requirements: `${topic} reefer trucks` });
    const seller = await opp(A, { ...shared, category: "SELLER", budget: "9500", offer: `${topic} reefer trucks` });
    const decide = (userId: string, status: unknown) =>
      api("/api/matches", { method: "POST", userId, body: { opportunityAId: buyer.id, opportunityBId: seller.id, status } });

    expect((await decide(B, "DISMISSED")).status).toBe(404);
    expect((await decide(A, "MAYBE")).status).toBe(400);
    const ghost = await api("/api/matches", { method: "POST", userId: A, body: { opportunityAId: buyer.id, opportunityBId: GHOST, status: "DISMISSED" } });
    expect(ghost.status).toBe(404);
    expect((await decide(A, "DISMISSED")).status).toBe(200);
  });

  it("dashboard and audit answer the signed-in partner; audit honours its page limit", async () => {
    const dash = await api("/api/dashboard", { userId: A });
    expect(dash.status).toBe(200);
    expect(Object.keys(await body(dash))).toEqual(expect.arrayContaining(["brief", "counts", "tasks", "activeDeals", "commissionSummary"]));

    const audit = await api("/api/audit?limit=10", { userId: A });
    expect(audit.status).toBe(200);
    const page = await body<{ entries: Array<{ action: string; userId: string }>; nextCursor: string | null }>(audit);
    expect(page.entries.length).toBeGreaterThan(0);
    expect(page.entries.length).toBeLessThanOrEqual(10);
    // A cursor that is not one of ours is ignored, never a 500.
    expect((await api("/api/audit?cursor=not-a-cursor", { userId: A })).status).toBe(200);
  });

  it("deals/export: owner-scoped CSV with a BOM, localised headers and formulas neutralised", async () => {
    const formula = '=HYPERLINK("http://example.invalid","x")';
    const created = await api("/api/deals", { method: "POST", userId: A, body: { title: unique("coverage-deal"), counterparty: formula, value: "1500.50" } });
    expect(created.status).toBe(201);
    const { deal } = await body<{ deal: DealRecord }>(created);
    tracker.deals.push({ id: deal.id, owner: A });

    const res = await api("/api/deals/export", { userId: A });
    expect(res.status).toBe(200);
    expect(res.headers.get("content-type")).toBe("text/csv; charset=utf-8");
    expect(res.headers.get("content-disposition")).toMatch(/^attachment; filename="nexora-deals-\d{4}-\d{2}-\d{2}\.csv"$/);
    const bytes = new Uint8Array(await res.arrayBuffer());
    expect([...bytes.slice(0, 3)]).toEqual([0xef, 0xbb, 0xbf]);
    const lines = new TextDecoder().decode(bytes.slice(3)).split("\r\n");
    expect(lines[0]).toBe("Title (EN),Title (AR),Status,Value,Currency,Counterparty,Owner,Collected,Earned,Created,Closed");
    const row = lines.find((l) => l.startsWith(`${deal.title},`));
    // The counterparty cell is text (leading apostrophe), quoted because it holds commas and quotes.
    expect(row).toContain(`,1500.50,SAR,"'=HYPERLINK(""http://example.invalid"",""x"")",`);

    const ar = await api("/api/deals/export?lang=ar", { userId: A });
    expect((await ar.text()).split("\r\n")[0]).toContain("الطرف المقابل");

    // The other partner is not a participant: the deal is not in their file.
    expect(await (await api("/api/deals/export", { userId: B })).text()).not.toContain(deal.title);
  });

  it("opportunities/export: same visibility as the list, filters applied, formulas neutralised", async () => {
    const mine = await opp(A, { source: "=1+1", budget: "250", location: "Jeddah" });
    const res = await api(`/api/opportunities/export?q=${encodeURIComponent(mine.title)}`, { userId: A });
    expect(res.status).toBe(200);
    expect(res.headers.get("content-type")).toBe("text/csv; charset=utf-8");
    const lines = (await res.text()).replace(/^﻿/, "").split("\r\n");
    expect(lines).toHaveLength(2);
    expect(lines[1].startsWith(`${mine.title},,Open,250,SAR,`)).toBe(true);
    expect(lines[1].endsWith(",Private,'=1+1")).toBe(true);

    // PRIVATE to A: absent from B's export, with or without the filter.
    expect(await (await api("/api/opportunities/export", { userId: B })).text()).not.toContain(mine.title);
    const filtered = (await (await api(`/api/opportunities/export?q=${encodeURIComponent(mine.title)}`, { userId: B })).text()).split("\r\n");
    expect(filtered).toHaveLength(1);
  });
});

describe("inbox", () => {
  let captureId = "";

  beforeAll(async () => {
    const res = await api("/api/inbox", { method: "POST", userId: B, body: { content: unique("coverage-capture") } });
    expect(res.status).toBe(201);
    captureId = (await body<{ item: { id: string } }>(res)).item.id;
    inboxIds.push({ id: captureId, owner: B });
  });

  it("[id]/extract re-runs for the owner only, and whatever it stores is UNVERIFIED AI evidence (R4)", async () => {
    expect((await api(`/api/inbox/${captureId}/extract`, { method: "POST", userId: A })).status).toBe(404);
    expect((await api(`/api/inbox/${GHOST}/extract`, { method: "POST", userId: B })).status).toBe(404);

    const res = await api(`/api/inbox/${captureId}/extract`, { method: "POST", userId: B });
    expect(res.status).toBe(200);
    const out = await body<{ evidence: { origin: string; status: string; reviewerId: string | null } | null; status: string }>(res);
    // Without an AI provider there is no evidence and the capture stays NEW.
    expect(["NEW", "PROCESSING", "PROCESSED"]).toContain(out.status);
    if (out.evidence) expect(out.evidence).toMatchObject({ origin: "AI_EXTRACTED", status: "UNVERIFIED", reviewerId: null });
    const stored = await db.evidence.findMany({ where: { subjectType: "INBOX", subjectId: captureId } });
    expect(stored.every((e) => e.origin === "AI_EXTRACTED" && e.status === "UNVERIFIED")).toBe(true);
  });

  it("process queues the caller's own pending captures", async () => {
    const res = await api("/api/inbox/process", { method: "POST", userId: B });
    expect(res.status).toBe(200);
    const { queued } = await body<{ queued: number }>(res);
    expect(queued).toBeGreaterThanOrEqual(0);
    expect(queued).toBeLessThanOrEqual(10);
  });

  it("image: a capture is stored once per originalRef; a missing image, a foreign contact and a non-image type are refused", async () => {
    const image = (b: Record<string, unknown>) => api("/api/inbox/image", { method: "POST", userId: B, body: b });
    expect((await image({})).status).toBe(400);
    expect((await image({ imageBase64: PNG, mimeType: "text/plain" })).status).toBe(415);
    const foreign = await contact(A);
    const linked = await image({ imageBase64: PNG, mimeType: "image/png", originalRef: unique("coverage-img"), contactId: foreign.id });
    expect(linked.status).toBe(400);
    expect(await errorOf(linked)).toBe("Invalid related record");

    const originalRef = unique("coverage-img");
    const caption = unique("coverage-caption");
    const first = await image({ imageBase64: `data:image/png;base64,${PNG}`, caption, originalRef });
    expect(first.status).toBe(201);
    const { item } = await body<{ item: { id: string; ownerId: string; content: string; originalRef: string } }>(first);
    inboxIds.push({ id: item.id, owner: B });
    expect(item).toMatchObject({ ownerId: B, originalRef });
    expect(item.content.startsWith(`${caption}\n\n[image description] `)).toBe(true);

    const replay = await image({ imageBase64: PNG, mimeType: "image/png", originalRef });
    expect(replay.status).toBe(200);
    expect(await body(replay)).toMatchObject({ deduplicated: true, item: { id: item.id } });
  });
});

describe("account", () => {
  type SessionRow = { id: string; current: boolean };
  const sessions = async (userId: string) => (await body<{ sessions: SessionRow[] }>(await api("/api/sessions", { userId }))).sessions;

  it("sessions lists the caller's own sessions with the current one flagged; bad revocations are refused", async () => {
    const mine = await sessions(A);
    expect(mine.filter((s) => s.current)).toHaveLength(1);
    const current = mine.find((s) => s.current)!;
    const theirs = (await sessions(B)).find((s) => s.current)!;
    expect(mine.some((s) => s.id === theirs.id)).toBe(false);

    const revoke = (q: string) => api(`/api/sessions${q}`, { method: "DELETE", userId: A });
    expect((await revoke("")).status).toBe(400);
    expect((await revoke(`?id=${GHOST}`)).status).toBe(404);
    // Another partner's session id answers like one that does not exist.
    expect((await revoke(`?id=${theirs.id}`)).status).toBe(404);
    const own = await revoke(`?id=${current.id}`);
    expect(own.status).toBe(400);
    expect(await errorOf(own)).toBe("Use sign out for the current session");
    // Nothing above revoked anything.
    expect((await api("/api/session", { userId: B })).status).toBe(200);
    expect((await sessions(A)).some((s) => s.id === current.id)).toBe(true);
  });

  it("a revoked session stops working at once", async (ctx) => {
    // One fresh sign-in (the limit is 10 per 5 minutes per IP): skip when spent.
    const signIn = await fetch(`${BASE}/api/session`, {
      method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ userId: A, code: "nexora" }),
    });
    if (signIn.status === 429) return ctx.skip();
    expect(signIn.status).toBe(200);
    const { token } = await body<{ token: string }>(signIn);
    const extra = (await body<{ sessions: SessionRow[] }>(await api("/api/sessions", { token }))).sessions.find((s) => s.current)!;

    const res = await api(`/api/sessions?id=${extra.id}`, { method: "DELETE", userId: A });
    expect(res.status).toBe(200);
    expect(await body(res)).toEqual({ ok: true, revoked: 1 });
    expect((await api("/api/sessions", { token })).status).toBe(401);
    expect((await sessions(A)).some((s) => s.id === extra.id)).toBe(false);
  });

  it("preferences are per partner and provisioned on first read", async () => {
    const mine = await body<{ prefs: { userId: string; defaultWatchMode: string } }>(await api("/api/preferences", { userId: A }));
    expect(mine.prefs.userId).toBe(A);
    expect(["ALL", "MENTIONS", "SUMMARY"]).toContain(mine.prefs.defaultWatchMode);
    expect((await api("/api/preferences", { method: "PATCH", userId: A, body: { defaultWatchMode: "LOUD" } })).status).toBe(400);
  });

  it("events: the stream opens for a session or a ticket issued to one, and for nothing else", async () => {
    const token = await signAs(A);
    expect(await openStream("/api/events", { "x-nexora-session": token })).toMatchObject({ status: 200, type: expect.stringContaining("text/event-stream") });

    const issued = await api("/api/events/ticket", { method: "POST", userId: A });
    expect(issued.status).toBe(200);
    const { ticket } = await body<{ ticket: string }>(issued);
    expect(ticket).toMatch(/^v1\.[\w-]+\.[\w-]+$/);
    expect(await openStream(`/api/events?ticket=${encodeURIComponent(ticket)}`)).toMatchObject({ status: 200, type: expect.stringContaining("text/event-stream") });

    expect((await openStream("/api/events?ticket=not-a-ticket")).status).toBe(401);
    // A ticket with a tampered signature is refused.
    const forged = `${ticket.slice(0, -2)}${ticket.endsWith("AA") ? "BB" : "AA"}`;
    expect((await openStream(`/api/events?ticket=${encodeURIComponent(forged)}`)).status).toBe(401);
  });
});

describe("connections", () => {
  let connectionId = "";
  let sourceId = "";
  const externalId = unique("coverage-chat");

  beforeAll(async () => {
    // A dead (DISCONNECTED) Telegram row: nothing here needs the connector service.
    const row = await db.integrationConnection.create({
      data: { ownerId: B, provider: "TELEGRAM_BOT", status: "DISCONNECTED", accountName: unique("coverage-bot") },
    });
    connectionId = row.id;
    const source = await db.watchedSource.create({ data: { connectionId, externalId, name: unique("coverage-group"), type: "GROUP" } });
    sourceId = source.id;
  });

  afterAll(async () => {
    await db.watchedSource.deleteMany({ where: { connectionId } });
    await db.integrationConnection.deleteMany({ where: { id: connectionId } });
  });

  const service = (pathname: string, init: { method?: string; body?: unknown } = {}) =>
    fetch(`${BASE}${pathname}`, {
      method: init.method ?? "GET",
      headers: { "content-type": "application/json", "x-internal-token": SERVICE_TOKEN },
      body: init.body === undefined ? undefined : JSON.stringify(init.body),
    });

  it("the list is owner-scoped; an unknown provider is refused", async () => {
    type Row = { id: string; provider: string; sources: Array<{ id: string }> };
    const list = async (userId: string) => (await body<{ connections: Row[]; serviceOnline: boolean }>(await api("/api/connections", { userId })));
    const mine = await list(B);
    expect(typeof mine.serviceOnline).toBe("boolean");
    expect(mine.connections.find((c) => c.id === connectionId)).toMatchObject({ provider: "TELEGRAM_BOT", sources: [{ id: sourceId }] });
    expect((await list(A)).connections.some((c) => c.id === connectionId)).toBe(false);

    const bad = await api("/api/connections", { method: "POST", userId: B, body: { provider: "SMS" } });
    expect(bad.status).toBe(400);
    expect(await errorOf(bad)).toBe("provider must be WHATSAPP or TELEGRAM_BOT");
  });

  it("every per-connection route answers 404 to the other partner, exactly as for an id that does not exist", async () => {
    const routes: Array<[string, string, unknown?]> = [
      ["PATCH", "", { phone: "966500001234" }], ["DELETE", "?remove=true"], ["DELETE", ""],
      ["GET", "/check"], ["GET", "/qr"], ["POST", "/socket-ticket"],
      ["GET", "/sources"], ["PATCH", "/sources", { sourceId, enabled: false }],
    ];
    for (const [method, suffix, b] of routes) {
      const foreign = await api(`/api/connections/${connectionId}${suffix}`, { method, userId: A, body: b });
      const ghost = await api(`/api/connections/${GHOST}${suffix}`, { method, userId: A, body: b });
      expect(foreign.status, `${method} ${suffix}`).toBe(404);
      expect(await body(foreign)).toEqual(await body(ghost));
    }
    const untouched = await db.watchedSource.findUnique({ where: { id: sourceId } });
    expect(untouched).toMatchObject({ enabled: true, mode: "ALL" });
    expect(await db.integrationConnection.findUnique({ where: { id: connectionId } })).toMatchObject({ status: "DISCONNECTED" });
  });

  it("socket-ticket issues the owner a short-lived ticket", async () => {
    const res = await api(`/api/connections/${connectionId}/socket-ticket`, { method: "POST", userId: B });
    expect(res.status).toBe(200);
    const { ticket, expiresAt } = await body<{ ticket: string; expiresAt: string }>(res);
    expect(ticket).toMatch(/^v1\.[\w-]+\.[\w-]+$/);
    const ttl = new Date(expiresAt).getTime() - Date.now();
    expect(ttl).toBeGreaterThan(0);
    expect(ttl).toBeLessThanOrEqual(5 * 60_000);
    expect((await api("/api/connections/not%20an%20id/socket-ticket", { method: "POST", userId: B })).status).toBe(404);
  });

  it("sources: the owner reads and changes a watched chat; a bad mode and a foreign source are refused", async () => {
    type Source = { id: string; mode: string; enabled: boolean; capturedCount: number };
    const read = await api(`/api/connections/${connectionId}/sources`, { userId: B });
    expect(read.status).toBe(200);
    expect((await body<{ sources: Source[] }>(read)).sources).toMatchObject([{ id: sourceId, mode: "ALL", enabled: true, capturedCount: 0 }]);

    const patch = (b: unknown) => api(`/api/connections/${connectionId}/sources`, { method: "PATCH", userId: B, body: b });
    expect((await patch({})).status).toBe(400);
    expect((await patch({ sourceId: GHOST, enabled: false })).status).toBe(404);
    const badMode = await patch({ sourceId, mode: "LOUD" });
    expect(badMode.status).toBe(400);
    expect(await errorOf(badMode)).toBe("mode must be ALL, MENTIONS or SUMMARY");

    const ok = await patch({ sourceId, mode: "MENTIONS", enabled: false });
    expect(ok.status).toBe(200);
    expect((await body<{ source: Source }>(ok)).source).toMatchObject({ id: sourceId, mode: "MENTIONS", enabled: false });
  });

  it("pairing is WhatsApp-only; check and qr reach the owner's connection (the connector may be offline)", async () => {
    const pair = await api(`/api/connections/${connectionId}`, { method: "PATCH", userId: B, body: { phone: "966500001234" } });
    expect(pair.status).toBe(400);
    expect(await errorOf(pair)).toBe("Pairing codes apply to WhatsApp only");

    for (const suffix of ["/check", "/qr"]) {
      const res = await api(`/api/connections/${connectionId}${suffix}`, { userId: B });
      // Authorised: past the ownership check. 503 = connector service not running.
      expect([200, 404, 503], suffix).toContain(res.status);
      if (res.status !== 200) expect(await errorOf(res), suffix).not.toBe("Connection not found");
    }
  });

  it.skipIf(!SERVICE_TOKEN)("service routes: the connector's token reads the watched list and reports events", async () => {
    // watched: only enabled sources are handed to the connector (the source was disabled above).
    const watched = await service(`/api/connections/watched?connectionId=${connectionId}`);
    expect(watched.status).toBe(200);
    expect(await body(watched)).toMatchObject({ connectionId, provider: "TELEGRAM_BOT", owner: { id: B }, sources: [] });
    expect((await service("/api/connections/watched")).status).toBe(400);
    expect((await service(`/api/connections/watched?connectionId=${GHOST}`)).status).toBe(410);

    const report = (b: unknown) => service("/api/connections/events", { method: "POST", body: b });
    expect((await report({ type: "status", status: "ERROR" })).status).toBe(400);
    expect((await report({ connectionId: GHOST, type: "status", status: "ERROR" })).status).toBe(410);
    expect((await report({ connectionId, type: "status", status: "ONLINE" })).status).toBe(400);
    expect((await report({ connectionId, type: "teleport" })).status).toBe(400);
    expect((await report({ connectionId, type: "source-message" })).status).toBe(400);

    const at = "2026-12-01T08:30:00.000Z";
    expect((await report({ connectionId, type: "source-seen", sourceExternalId: externalId, at })).status).toBe(200);
    expect((await db.watchedSource.findUnique({ where: { id: sourceId } }))?.lastMessageAt?.toISOString()).toBe(at);
    // Forward-only: an older replay never moves the timestamp back.
    expect((await report({ connectionId, type: "source-message", externalId, lastMessageAt: "2026-11-01T00:00:00.000Z" })).status).toBe(200);
    expect((await db.watchedSource.findUnique({ where: { id: sourceId } }))?.lastMessageAt?.toISOString()).toBe(at);

    const status = await report({ connectionId, type: "status", status: "ERROR", lastError: "E2E probe" });
    expect(status.status).toBe(200);
    expect(await db.integrationConnection.findUnique({ where: { id: connectionId } })).toMatchObject({ status: "ERROR", lastError: "E2E probe" });

    // A wrong token is refused even with a valid body.
    const wrong = await fetch(`${BASE}/api/connections/events`, {
      method: "POST", headers: { "content-type": "application/json", "x-internal-token": `${SERVICE_TOKEN}x` },
      body: JSON.stringify({ connectionId, type: "status", status: "CONNECTED" }),
    });
    expect(wrong.status).toBe(401);
  });

  it("a dead channel is removed by its owner, watched sources included", async () => {
    const res = await api(`/api/connections/${connectionId}?remove=true`, { method: "DELETE", userId: B });
    expect(res.status).toBe(200);
    expect(await db.integrationConnection.findUnique({ where: { id: connectionId } })).toBeNull();
    expect(await db.watchedSource.count({ where: { connectionId } })).toBe(0);
    expect((await api(`/api/connections/${connectionId}/sources`, { userId: B })).status).toBe(404);
  });
});

describe("mission control", () => {
  type Detail = { gates: Array<{ key: string; requiresHumanApproval: boolean; approvedAt: string | null }>; blockers: Array<{ key: string; status: string }> };

  it("overview and detail describe the product", async () => {
    const overview = await api("/api/mission-control/overview", { userId: A });
    expect(overview.status).toBe(200);
    expect((await body<{ product: { key: string } }>(overview)).product.key).toBe("nexora");

    const detail = await api("/api/mission-control/detail", { userId: A });
    expect(detail.status).toBe(200);
    const d = await body<Detail>(detail);
    expect(d.gates.length).toBeGreaterThan(0);
    expect(d.gates.filter((g) => g.requiresHumanApproval).map((g) => g.key)).toEqual(["g-release-approval"]);
  });

  it("errors: a client report is stored and listed; a report without a message is refused", async () => {
    const message = unique("coverage-error");
    expect((await api("/api/mission-control/errors", { method: "POST", userId: A, body: {} })).status).toBe(400);
    expect((await api("/api/mission-control/errors", { method: "POST", userId: A, body: { message: "   " } })).status).toBe(400);
    expect((await api("/api/mission-control/errors", { method: "POST", userId: A, body: { message, path: ERROR_PATH } })).status).toBe(204);

    const res = await api("/api/mission-control/errors", { userId: A });
    expect(res.status).toBe(200);
    const { summary, events } = await body<{ summary: { kept: number; cap: number }; events: Array<{ kind: string; path: string; message: string }> }>(res);
    expect(summary.kept).toBeLessThanOrEqual(summary.cap);
    expect(events.find((e) => e.message === message)).toMatchObject({ kind: "CLIENT", path: ERROR_PATH });
  });

  it("blockers: an unknown status and an unknown blocker are refused and nothing changes", async () => {
    const before = (await body<Detail>(await api("/api/mission-control/detail", { userId: A }))).blockers;
    const target = before[0]?.key ?? "b-auth-hardening";
    const patch = (key: string, b: unknown) => api(`/api/mission-control/blockers/${key}`, { method: "PATCH", userId: A, body: b });
    expect((await patch(target, { status: "DONE" })).status).toBe(400);
    expect((await patch(target, {})).status).toBe(400);
    expect((await patch(GHOST, { status: "RESOLVED" })).status).toBe(404);
    expect((await body<Detail>(await api("/api/mission-control/detail", { userId: A }))).blockers).toEqual(before);
  });

  it("gates/approve: only the release gate takes a human approval, and an unknown gate is 404", async () => {
    const approve = (key: string) => api(`/api/mission-control/gates/${key}/approve`, { method: "POST", userId: A, body: { note: "E2E" } });
    expect((await approve(GHOST)).status).toBe(404);
    const automatic = await approve("g-requirements");
    expect(automatic.status).toBe(400);
    expect(await errorOf(automatic)).toBe("This gate does not accept human approval records.");
    const after = (await body<Detail>(await api("/api/mission-control/detail", { userId: A }))).gates.find((g) => g.key === "g-requirements");
    expect(after?.approvedAt).toBeNull();
  });

  it("verify runs the probes asked for; unknown or empty probe lists are refused", async () => {
    const verify = (b: unknown) => api("/api/mission-control/verify", { method: "POST", userId: A, body: b });
    const unknown = await verify({ probeKeys: ["no.such-probe"] });
    expect(unknown.status).toBe(400);
    expect(await errorOf(unknown)).toBe("Unknown probe key(s): no.such-probe");
    expect((await verify({ probeKeys: [] })).status).toBe(400);

    const res = await verify({ probeKeys: ["db.connectivity"] });
    expect(res.status).toBe(200);
    const out = await body<{ summary: { total: number; passed: number; failed: number }; runs: Array<{ probeKey: string; result: string }> }>(res);
    expect(out.summary).toMatchObject({ total: 1, passed: 1, failed: 0 });
    expect(out.runs).toMatchObject([{ probeKey: "db.connectivity", result: "PASS" }]);
  });

  it("reconcile reports the code fingerprint comparison for the signed-in partner", async () => {
    const res = await api("/api/mission-control/reconcile", { method: "POST", userId: A });
    expect(res.status).toBe(200);
    const out = await body<{ codeChanged: boolean; codeVersion: string; reconciledBy: string; milestonesReopened: string[] }>(res);
    expect(typeof out.codeChanged).toBe("boolean");
    expect(Array.isArray(out.milestonesReopened)).toBe(true);
    expect(out.reconciledBy).toBe("Ibrahem Darmosh");
    // A second pass right after finds nothing new.
    const again = await body<{ codeChanged: boolean }>(await api("/api/mission-control/reconcile", { method: "POST", userId: A }));
    expect(again.codeChanged).toBe(false);
  });
});
