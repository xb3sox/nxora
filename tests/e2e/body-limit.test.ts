/**
 * E2E — request bodies are bounded (D75, security audit P1-1).
 *
 * Nothing used to limit how much of a request body the server buffered: an
 * unauthenticated POST /api/session with a multi-megabyte body was read and
 * parsed in full before the access code was even looked at, the upload routes
 * enforced their caps only after the whole body was in memory, and a webhook
 * could store an unbounded capture.
 *
 * Layers asserted here, outermost first:
 *   - a declared Content-Length above the route's ceiling is refused BEFORE the
 *     body is read (the server answers while the client is still sending);
 *   - a body without Content-Length (chunked) is cut off at the same ceiling;
 *   - the route-specific ceilings are unchanged: a file just under 15 MB still
 *     uploads, the webhook still accepts its largest capture.
 *
 * Every refusal is the project's normal JSON error and never reaches the
 * Mission Control error buffer.
 *
 * The "declared, never sent" probes use a raw TCP socket: they send only the
 * request head with a large Content-Length and wait for a response.
 */
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import net from "node:net";
import { BASE, BASEM, api, body, requireServer, signAs, unique } from "./helpers";

const V = BASEM;
const SESSION_HEADER = "x-nexora-session";
const TOO_LARGE = "Request body too large";
/** Comfortably above every route ceiling except the two base64 upload routes. */
const DECLARED_HUGE = 31_457_280;
const KB = 1024;

const inboxIds: string[] = [];
const taskIds: string[] = [];
let startedAt = 0;
let token = "";
let webhookToken = "";

/** A JSON body of about `kb` kilobytes. */
const padded = (kb: number, extra: Record<string, unknown> = {}) =>
  JSON.stringify({ ...extra, pad: "x".repeat(kb * KB) });

/** POST `text` as a chunked body (no Content-Length header). */
async function postChunked(pathname: string, text: string, headers: Record<string, string> = {}): Promise<Response> {
  const bytes = new TextEncoder().encode(text);
  const stream = new ReadableStream<Uint8Array>({
    start(controller) {
      // Deliver in small slices so the server has to enforce the limit while reading.
      for (let at = 0; at < bytes.length; at += 8 * KB) controller.enqueue(bytes.subarray(at, at + 8 * KB));
      controller.close();
    },
  });
  return fetch(`${BASE}${pathname}`, {
    method: "POST",
    headers: { "content-type": "application/json", ...headers },
    body: stream,
    // Node requires duplex for streaming request bodies; not in the DOM lib types.
    ...({ duplex: "half" } as Record<string, string>),
  });
}

/**
 * Send only the request head (method, path, headers, Content-Length) and never
 * the body. Resolves with the HTTP status line, or null when the server did
 * not answer within `waitMs` — i.e. it is still waiting for the body.
 */
function headOnly(method: string, pathname: string, headers: Record<string, string>, waitMs = 6000): Promise<string | null> {
  return new Promise((resolve) => {
    const sock = net.connect(Number(new URL(BASE).port || 80), new URL(BASE).hostname, () => {
      const lines = [`${method} ${pathname} HTTP/1.1`, `Host: ${new URL(BASE).host}`];
      for (const [k, v] of Object.entries(headers)) lines.push(`${k}: ${v}`);
      sock.write(`${lines.join("\r\n")}\r\n\r\n`);
    });
    let out = "";
    const done = (value: string | null) => {
      clearTimeout(timer);
      sock.destroy();
      resolve(value);
    };
    const timer = setTimeout(() => done(null), waitMs);
    sock.on("data", (d) => {
      out += d.toString("latin1");
      if (out.includes("\r\n")) done(out.split("\r\n")[0]);
    });
    sock.on("error", () => done(null));
  });
}

beforeAll(async () => {
  await requireServer();
  token = await signAs(V);
  startedAt = Date.now();
  webhookToken = (await body<{ token: string }>(await api("/api/integrations/token", { userId: V }))).token;
});

afterAll(async () => {
  for (const id of inboxIds) await api(`/api/inbox/${id}`, { method: "DELETE", userId: V });
  for (const id of taskIds) await api(`/api/tasks/${id}`, { method: "DELETE", userId: V });
});

describe("request bodies are bounded (D75)", () => {
  it("sign-in: an oversized body is refused with 413 before it is parsed (it used to be read in full, then answered 401)", async () => {
    const post = (init: RequestInit) => fetch(`${BASE}/api/session`, init);
    const declared = await post({
      method: "POST", headers: { "content-type": "application/json" }, body: padded(70, { userId: V, code: "wrong-code" }),
    });
    expect(declared.status).toBe(413);
    expect(await body<{ error: string }>(declared)).toEqual({ error: TOO_LARGE });

    const chunked = await postChunked("/api/session", padded(200, { userId: V, code: "wrong-code" }));
    expect(chunked.status).toBe(413);
    expect(await body<{ error: string }>(chunked)).toEqual({ error: TOO_LARGE });

    // Declared but never sent: the answer must not wait for the body.
    const status = await headOnly("POST", "/api/session", { "content-type": "application/json", "content-length": String(DECLARED_HUGE) });
    expect(status, status === null ? "server still waiting for the body" : "status line").toMatch(/^HTTP\/1\.[01] 413/);

    // A normal sign-in body is unaffected.
    const ok = await post({ method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ userId: V, code: "wrong-code" }) });
    expect(ok.status).toBe(401);
  });

  it("a JSON route refuses an oversized body with 413 and stores nothing", async () => {
    const auth = { "content-type": "application/json", [SESSION_HEADER]: token };
    const count = async () => (await body<{ tasks: unknown[] }>(await api("/api/tasks?status=ALL", { userId: V }))).tasks.length;

    const declared = await fetch(`${BASE}/api/tasks`, { method: "POST", headers: auth, body: padded(70, { title: unique("body-limit") }) });
    expect(declared.status).toBe(413);
    expect(await body<{ error: string }>(declared)).toEqual({ error: TOO_LARGE });

    const before = await count();
    const chunked = await postChunked("/api/tasks", padded(200, { title: unique("body-limit") }), { [SESSION_HEADER]: token });
    expect(chunked.status).toBe(413);
    expect(await count()).toBe(before);

    const status = await headOnly("POST", "/api/tasks", { ...auth, "content-length": String(DECLARED_HUGE) });
    expect(status, status === null ? "server still waiting for the body" : "status line").toMatch(/^HTTP\/1\.[01] 413/);

    // A body just under the ceiling is still accepted and stored.
    const fits = await fetch(`${BASE}/api/tasks`, { method: "POST", headers: auth, body: padded(60, { title: unique("body-limit") }) });
    expect(fits.status).toBe(201);
    taskIds.push((await body<{ task: { id: string } }>(fits)).task.id);
  });

  it("the upload routes refuse an oversized upload on its declared length, before buffering any of it", async () => {
    const headers = { [SESSION_HEADER]: token, "content-type": "multipart/form-data; boundary=zz" };
    for (const pathname of ["/api/inbox/document", "/api/inbox/voice", "/api/inbox/image"]) {
      // Before the fix the server waited for the whole body (no answer at all).
      const status = await headOnly("POST", pathname, { ...headers, "content-length": String(DECLARED_HUGE) });
      expect(status, `${pathname}: ${status === null ? "server still waiting for the body" : "status line"}`).toMatch(/^HTTP\/1\.[01] 413/);
    }
    // A JSON body well past the base64 envelope of a 20 MB voice note is refused while being read.
    const chunked = await postChunked("/api/inbox/voice", JSON.stringify({ audioBase64: "A".repeat(30 * 1024 * KB) }), { [SESSION_HEADER]: token });
    expect(chunked.status).toBe(413);
    expect(await body<{ error: string }>(chunked)).toEqual({ error: TOO_LARGE });
  });

  it("a document just under the 15 MB cap still uploads (the declared-length check leaves room for the multipart envelope)", async () => {
    const size = 15 * 1024 * KB - 100;
    const name = `${unique("body-limit")}.txt`;
    const form = new FormData();
    form.append("file", new File([new Uint8Array(size).fill(97)], name, { type: "text/plain" }));
    const res = await fetch(`${BASE}/api/inbox/document`, { method: "POST", headers: { [SESSION_HEADER]: token }, body: form });
    expect(res.status).toBe(201);
    const { item } = await body<{ item: { id: string; fileSizeBytes: number } }>(res);
    expect(item.fileSizeBytes).toBe(size);
    inboxIds.push(item.id);
  }, 60_000);

  it("webhook: content is capped, and so is the body that carries it", async () => {
    const hook = (payload: string) =>
      fetch(`${BASE}/api/integrations/webhook`, {
        method: "POST",
        headers: { "content-type": "application/json", authorization: `Bearer ${webhookToken}` },
        body: payload,
      });
    const collect = async (res: Response): Promise<Response> => {
      if (res.status === 201) inboxIds.push((await body<{ item: { id: string; content: string } }>(res.clone())).item.id);
      return res;
    };

    const limit = 40_000;
    const edge = await collect(await hook(JSON.stringify({ content: "x".repeat(limit), originalRef: unique("body-limit") })));
    expect(edge.status).toBe(201);
    expect((await body<{ item: { content: string } }>(edge)).item.content).toHaveLength(limit);

    const over = await hook(JSON.stringify({ content: "x".repeat(limit + 1) }));
    expect(over.status).toBe(400);
    expect(await body<{ error: string }>(over)).toEqual({ error: `content is too large (max ${limit} characters)` });

    for (const field of ["senderName", "senderInfo", "subject", "originalRef", "senderRef"]) {
      const res = await hook(JSON.stringify({ content: "note", [field]: "x".repeat(501) }));
      expect(res.status, field).toBe(400);
    }

    // A body over the webhook's own ceiling: declared, and chunked (no Content-Length).
    const declared = await hook(padded(300, { content: "note" }));
    expect(declared.status).toBe(413);
    expect(await body<{ error: string }>(declared)).toEqual({ error: TOO_LARGE });
    const chunked = await postChunked("/api/integrations/webhook", padded(300, { content: "note" }), { authorization: `Bearer ${webhookToken}` });
    expect(chunked.status).toBe(413);
  });

  it("none of those refusals was recorded as a server error", async () => {
    const res = await api("/api/mission-control/errors", { userId: V });
    expect(res.status).toBe(200);
    const { events } = await body<{ events: Array<{ path: string; createdAt: string }> }>(res);
    const watched = /^\/api\/(session|tasks|inbox|integrations)(\/|$)/;
    expect(events.filter((e) => new Date(e.createdAt).getTime() >= startedAt && watched.test(e.path))).toEqual([]);
  });
});
