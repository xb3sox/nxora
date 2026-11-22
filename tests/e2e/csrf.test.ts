/**
 * E2E — D45 CSRF double-submit token, cookie-transport enforcement.
 *
 * The guard under test (src/lib/session.ts assertSameCsrfToken, wired into
 * requireUser): a mutation that authenticates via the session COOKIE must
 * echo the session-bound token (HMAC of the session token, delivered by
 * GET /api/session — never in a URL) via the x-csrf-token header. This is
 * exactly the request shape a hostile cross-site page can produce: it can
 * make the browser send the cookie, but it cannot read the token (CORS) nor
 * set custom headers.
 *
 * Verified against the live server:
 *  - delivery: GET /api/session body carries a non-empty csrfToken
 *  - missing token (cookie POST)            -> 403 "Invalid CSRF token"
 *  - wrong token (cookie POST)              -> 403
 *  - another live session's token           -> 403 (session-bound)
 *  - matching token (cookie POST/DELETE)    -> 201/200
 *  - GETs unaffected (cookie GET, no token) -> 200
 *  - header-bearer POST (x-nexora-session)  -> 201 (documented exemption)
 *  - sign-in POST needs no token (no session yet; D39 origin check still
 *    applies) and its fresh session's token works immediately
 *  - sign-out DELETE /api/session carries the same guard
 *
 * Sign-in budget note: this suite performs ONE fresh POST /api/session
 * (the fresh-session test) beyond the cached signAs() calls.
 */
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import {
  BASE,
  BASEM,
  IBRAHEM,
  SESSION_COOKIE_NAME,
  api,
  body,
  cleanupTracker,
  csrfFor,
  newTracker,
  requireServer,
  signAs,
  unique,
  type Tracker,
} from "./helpers";

const tracker: Tracker = newTracker();

const ACCESS_CODE = "nexora"; // dev access code (see helpers)
const CSRF_HEADER = "x-csrf-token";
const SESSION_HEADER = "x-nexora-session";

/** Cookie-transport request — the browser's actual wire shape for the
 * session (what a CSRF attack rides), built manually because the shared
 * api() helper deliberately uses the header transport. */
async function cookieFetch(
  pathname: string,
  token: string,
  init: { method?: string; csrf?: string; json?: unknown } = {}
): Promise<Response> {
  const headers: Record<string, string> = { cookie: `${SESSION_COOKIE_NAME}=${token}` };
  if (init.json !== undefined) headers["content-type"] = "application/json";
  if (init.csrf !== undefined) headers[CSRF_HEADER] = init.csrf;
  return fetch(`${BASE}${pathname}`, {
    method: init.method ?? "GET",
    headers,
    body: init.json !== undefined ? JSON.stringify(init.json) : undefined,
  });
}

/** The fresh session minted by the sign-in-exemption test, consumed by the
 * sign-out-guard test (file-order dependency — vitest runs tests in order). */
let freshToken: string | null = null;
let freshCsrf: string | null = null;

beforeAll(async () => {
  await requireServer();
  // Cached sign-ins (rate-limit friendly): both partners, once per process.
  await signAs(IBRAHEM);
  await signAs(BASEM);
});

afterAll(async () => {
  const report = await cleanupTracker(tracker);
  expect(report.failures).toEqual([]);
});

describe("CSRF double-submit token (D45) — delivery", () => {
  it("GET /api/session carries a non-empty csrfToken in the response body", async () => {
    const token = await signAs(IBRAHEM);
    const res = await api("/api/session", { userId: IBRAHEM });
    expect(res.status).toBe(200);
    const data = await body<{ user: { id: string }; csrfToken?: string | null }>(res);
    expect(data.user.id).toBe(IBRAHEM);
    expect(typeof data.csrfToken).toBe("string");
    expect(data.csrfToken?.length ?? 0).toBeGreaterThan(0);
    // Stable per session token (stateless derivation).
    const again = await csrfFor(token);
    expect(again).toBe(data.csrfToken);
  });
});

describe("Session route hardening (D46) — malformed sign-in body", () => {
  it("POST /api/session without userId answers a clean 400, never a 500", async () => {
    // Before D46 a missing userId reached Prisma as `where.id: undefined`
    // and produced a 500 stack — a probe's tell. Regression-pinned here.
    await signAs(IBRAHEM); // cached — keeps the one fresh POST budget untouched
    const res = await fetch(`${BASE}/api/session`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ code: ACCESS_CODE }),
    });
    expect(res.status).toBe(400);
    const data = await body<{ error?: string }>(res);
    expect(data.error).toBe("Missing user");
  });
});

describe("CSRF double-submit token (D45) — cookie-transport enforcement", () => {
  it("cookie POST without the token is rejected 403 with the standard error shape", async () => {
    const token = await signAs(IBRAHEM);
    const res = await cookieFetch("/api/contacts", token, {
      method: "POST",
      json: { name: unique("csrf-missing") },
    });
    expect(res.status).toBe(403);
    expect(await body<{ error: string }>(res)).toEqual({ error: "Invalid CSRF token" });
  });

  it("cookie POST with a wrong token is rejected 403", async () => {
    const token = await signAs(IBRAHEM);
    const res = await cookieFetch("/api/contacts", token, {
      method: "POST",
      csrf: "not-a-real-token",
      json: { name: unique("csrf-wrong") },
    });
    expect(res.status).toBe(403);
  });

  it("the token is session-bound: another live session's token is rejected 403", async () => {
    const token = await signAs(IBRAHEM);
    const otherCsrf = await csrfFor(await signAs(BASEM));
    expect(otherCsrf).toBeTruthy();
    const res = await cookieFetch("/api/contacts", token, {
      method: "POST",
      csrf: otherCsrf,
      json: { name: unique("csrf-cross-session") },
    });
    expect(res.status).toBe(403);
  });

  it("cookie POST with the matching token succeeds (201)", async () => {
    const token = await signAs(IBRAHEM);
    const csrf = await csrfFor(token);
    expect(csrf).toBeTruthy();
    const res = await cookieFetch("/api/contacts", token, {
      method: "POST",
      csrf,
      json: { name: unique("csrf-valid"), city: "Riyadh" },
    });
    expect(res.status).toBe(201);
    const data = await body<{ contact: { id: string } }>(res);
    tracker.contacts.push({ id: data.contact.id, owner: IBRAHEM });
  });

  it("cookie GET without any token is unaffected (200)", async () => {
    const token = await signAs(IBRAHEM);
    const res = await cookieFetch("/api/contacts?limit=5", token);
    expect(res.status).toBe(200);
  });
});

describe("CSRF double-submit token (D45) — documented exemptions", () => {
  it("header-bearer transport (x-nexora-session, no cookie) needs no token", async () => {
    // Structurally CSRF-immune: a cross-site page cannot attach custom
    // headers (forms are simple requests; fetch with custom headers trips a
    // CORS preflight this API never grants).
    const res = await api("/api/contacts", {
      method: "POST",
      userId: IBRAHEM,
      body: { name: unique("csrf-header-bearer") },
    });
    expect(res.status).toBe(201);
    const data = await body<{ contact: { id: string } }>(res);
    tracker.contacts.push({ id: data.contact.id, owner: IBRAHEM });
  });

  it("sign-in POST needs no token (no session yet) and the fresh session's token works", async () => {
    // One deliberate fresh sign-in: proves the anonymous gate is CSRF-exempt
    // (the D39 origin check still applies there) and that a brand-new
    // session's token is immediately valid for cookie transport.
    const res = await fetch(`${BASE}/api/session`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ userId: IBRAHEM, code: ACCESS_CODE }),
    });
    expect(res.status).toBe(200);
    const data = await body<{ token: string; csrfToken?: string }>(res);
    expect(data.token).toBeTruthy();
    expect(typeof data.csrfToken).toBe("string");
    expect(data.csrfToken?.length ?? 0).toBeGreaterThan(0);

    const create = await cookieFetch("/api/contacts", data.token, {
      method: "POST",
      csrf: data.csrfToken,
      json: { name: unique("csrf-fresh-session") },
    });
    expect(create.status).toBe(201);
    const created = await body<{ contact: { id: string } }>(create);
    tracker.contacts.push({ id: created.contact.id, owner: IBRAHEM });

    freshToken = data.token;
    freshCsrf = data.csrfToken ?? null;
  });
});

describe("CSRF double-submit token (D45) — sign-out guard", () => {
  it("cookie DELETE /api/session without the token is rejected 403; with it, signs out", async () => {
    // Uses the fresh session minted by the previous test (file-order).
    expect(freshToken).toBeTruthy();
    const blocked = await cookieFetch("/api/session", freshToken!, { method: "DELETE" });
    expect(blocked.status).toBe(403);

    const signedOut = await cookieFetch("/api/session", freshToken!, {
      method: "DELETE",
      csrf: freshCsrf!,
    });
    expect(signedOut.status).toBe(200);
    expect(await body<{ ok: boolean }>(signedOut)).toEqual({ ok: true });

    // D20: the revoked session is dead for later calls too (401, not 403 —
    // the CSRF guard skips dead cookies; authentication answers first).
    const after = await fetch(`${BASE}/api/contacts?limit=1`, {
      headers: { [SESSION_HEADER]: freshToken! },
    });
    expect(after.status).toBe(401);
  });
});
