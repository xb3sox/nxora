/**
 * Unit tests — request bodies are bounded (src/lib/body-limit.ts and the
 * reading half of src/lib/body.ts; D75, security audit P1-1).
 *
 * Pure logic: requests are built in memory with streaming bodies, nothing
 * listens on a port and no query runs. The database client is constructed at
 * import (as in every suite that imports src/lib/session.ts) but never used:
 * the ceiling in `requireUser` is checked before anything else in it.
 */
import { NextRequest } from "next/server";
import { describe, expect, it, vi } from "vitest";
import { z } from "zod";
import {
  MAX_JSON_BYTES,
  MAX_REQUEST_BYTES,
  MULTIPART_ENVELOPE_BYTES,
  PAYLOAD_TOO_LARGE,
  base64BodyLimit,
  declaredTooLarge,
} from "@/lib/body-limit";
import { INVALID_JSON, parseBody, readBodyBytes, readJsonBody } from "@/lib/body";
import { HttpError, requireUser } from "@/lib/session";

const MB = 1024 * 1024;
const enc = new TextEncoder();

/** A request whose body arrives as a stream, with or without a declared length. */
function streaming(
  chunks: Uint8Array[],
  { contentLength, errorAfter = Infinity }: { contentLength?: number; errorAfter?: number } = {}
): NextRequest {
  let sent = 0;
  const body = new ReadableStream<Uint8Array>({
    pull(controller) {
      if (sent >= errorAfter) {
        controller.error(new TypeError("socket hang up"));
        return;
      }
      if (sent >= chunks.length) controller.close();
      else controller.enqueue(chunks[sent++]);
    },
  });
  return new NextRequest("http://localhost/api/x", {
    method: "POST",
    headers: { "content-type": "application/json", ...(contentLength === undefined ? {} : { "content-length": String(contentLength) }) },
    body,
    // Streaming request bodies need duplex in Node's Request; the DOM lib type has no field for it.
    ...({ duplex: "half" } as Record<string, string>),
  });
}

/** The thrown error of `pending`, or null when it resolves. */
async function rejection(pending: Promise<unknown>): Promise<unknown> {
  return pending.then(
    () => null,
    (e: unknown) => e
  );
}

describe("declaredTooLarge", () => {
  it("answers true only for a declared length strictly above the ceiling", () => {
    expect(declaredTooLarge("100", 100)).toBe(false); // exactly at the ceiling is allowed
    expect(declaredTooLarge("101", 100)).toBe(true);
    expect(declaredTooLarge("100000000000", 100)).toBe(true);
  });

  it("never judges an absent or unparseable length — the stream is limited instead", () => {
    expect(declaredTooLarge(null, 100)).toBe(false); // chunked body: no Content-Length
    expect(declaredTooLarge("", 100)).toBe(false);
    expect(declaredTooLarge("abc", 100)).toBe(false);
    expect(declaredTooLarge("-5", 100)).toBe(false);
    expect(declaredTooLarge("NaN", 100)).toBe(false);
  });
});

describe("the ceilings", () => {
  it("base64BodyLimit covers 4 characters per 3 bytes plus the JSON envelope", () => {
    expect(base64BodyLimit(3)).toBe(4 + 64 * 1024);
    expect(base64BodyLimit(10 * MB)).toBe(Math.ceil((10 * MB * 4) / 3) + 64 * 1024);
    expect(base64BodyLimit(20 * MB)).toBeGreaterThan((20 * MB * 4) / 3);
  });

  it("no layer blocks a legitimate upload: the global ceiling is above the largest base64 body", () => {
    expect(MAX_REQUEST_BYTES).toBeGreaterThan(base64BodyLimit(20 * MB));
    // ...and it is the gateway's `request_body max_size 32MB` (go-humanize: MB = 10^6 bytes).
    expect(MAX_REQUEST_BYTES).toBe(32 * 1000 * 1000);
    // A 15 MB file plus its multipart envelope fits under the global ceiling too.
    expect(MAX_REQUEST_BYTES).toBeGreaterThan(15 * MB + MULTIPART_ENVELOPE_BYTES);
  });

  it("the JSON default is far below the upload ceilings", () => {
    expect(MAX_JSON_BYTES).toBe(64 * 1024);
    expect(MAX_JSON_BYTES).toBeLessThan(base64BodyLimit(10 * MB));
  });
});

describe("readBodyBytes", () => {
  it("returns exactly the bytes of a body within the limit", async () => {
    const req = streaming([enc.encode("abc"), enc.encode("de")]);
    const out = await readBodyBytes(req, 5);
    expect(new TextDecoder().decode(out)).toBe("abcde");
  });

  it("answers 413 as soon as the limit is crossed and cancels the rest of the stream", async () => {
    const cancel = vi.fn();
    const body = new ReadableStream<Uint8Array>({
      pull(controller) {
        controller.enqueue(enc.encode("xx"));
      },
      cancel,
    });
    const req = new NextRequest("http://localhost/api/x", {
      method: "POST", body, ...({ duplex: "half" } as Record<string, string>),
    });
    const e = await rejection(readBodyBytes(req, 5));
    expect(e).toBeInstanceOf(HttpError);
    expect((e as HttpError).status).toBe(413);
    expect((e as HttpError).message).toBe(PAYLOAD_TOO_LARGE);
    expect(cancel).toHaveBeenCalledTimes(1);
  });

  it("an absent body is empty", async () => {
    const out = await readBodyBytes(new NextRequest("http://localhost/api/x", { method: "POST" }), 5);
    expect(out.byteLength).toBe(0);
  });
});

describe("readJsonBody", () => {
  it("refuses a declared length above the ceiling without touching the body", async () => {
    const req = streaming([enc.encode("{}")], { contentLength: 200 });
    const e = await rejection(readJsonBody(req, 100));
    expect((e as HttpError).status).toBe(413);
    expect(req.body?.locked).toBe(false); // no reader was ever acquired
  });

  it("cuts a body without a declared length off at the ceiling", async () => {
    const e = await rejection(readJsonBody(streaming([enc.encode("x".repeat(60)), enc.encode("x".repeat(60))]), 100));
    expect((e as HttpError).status).toBe(413);
  });

  it("parses JSON and reports anything else as undefined", async () => {
    expect(await readJsonBody(streaming([enc.encode('{"a":1}')]))).toEqual({ a: 1 });
    // A byte-order mark is not part of the document.
    expect(await readJsonBody(streaming([new Uint8Array([0xef, 0xbb, 0xbf]), enc.encode('{"a":1}')]))).toEqual({ a: 1 });
    expect(await readJsonBody(streaming([enc.encode("null")]))).toBeNull();
    expect(await readJsonBody(streaming([]))).toBeUndefined(); // empty body
    expect(await readJsonBody(streaming([enc.encode("{not json")]))).toBeUndefined();
    expect(await readJsonBody(streaming([enc.encode("{}")], { errorAfter: 0 }))).toBeUndefined(); // stream broke off
  });
});

describe("parseBody", () => {
  const Schema = z.object({ title: z.string() });
  const padded = (kb: number) => enc.encode(JSON.stringify({ title: "x".repeat(kb * 1024) }));

  it("applies the JSON ceiling by default and the route's own when given", async () => {
    const tooBig = await rejection(parseBody(streaming([padded(70)], { contentLength: padded(70).byteLength }), Schema));
    expect((tooBig as HttpError).status).toBe(413);

    const chunked = await rejection(parseBody(streaming([padded(70)]), Schema));
    expect((chunked as HttpError).status).toBe(413);

    const allowed = await rejection(parseBody(streaming([padded(70)]), Schema, { maxBytes: 100 * 1024 }));
    expect(allowed).toBeNull();
    expect((await parseBody(streaming([padded(70)]), Schema, { maxBytes: 100 * 1024 })).title).toHaveLength(70 * 1024);
  });

  it("a body under the ceiling is validated exactly as before", async () => {
    expect((await parseBody(streaming([enc.encode('{"title":"ok"}')]), Schema)).title).toBe("ok");
    for (const text of ["", "{not json"]) {
      const e = await rejection(parseBody(streaming([enc.encode(text)]), Schema));
      expect(e).toBeInstanceOf(HttpError);
      expect((e as HttpError).status).toBe(400);
      expect((e as HttpError).message).toBe(INVALID_JSON);
    }
    const shape = await rejection(parseBody(streaming([enc.encode("[]")]), Schema));
    expect((shape as HttpError).status).toBe(400);
  });
});

describe("requireUser", () => {
  it("refuses a declared body above the global ceiling with 413 before anything else", async () => {
    const req = new NextRequest("http://localhost/api/tasks", {
      method: "POST",
      headers: { "content-length": String(MAX_REQUEST_BYTES + 1) },
    });
    const e = await rejection(requireUser(req));
    expect(e).toBeInstanceOf(HttpError);
    expect((e as HttpError).status).toBe(413);
    expect((e as HttpError).message).toBe(PAYLOAD_TOO_LARGE);
  });

  it("leaves a body at or under the global ceiling to the route", async () => {
    // Past the ceiling check and on to authentication, which fails here: no session was sent.
    const e = await rejection(requireUser(new NextRequest("http://localhost/api/tasks", {
      method: "POST", headers: { "content-length": String(MAX_REQUEST_BYTES) },
    })));
    expect((e as HttpError).status).toBe(401);
  });
});
