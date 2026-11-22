/**
 * Unit tests — D45 CSRF double-submit layer of src/lib/session.ts.
 *
 * What is tested (db-free, NextRequest built in-memory):
 *  - csrfTokenFor: stateless HMAC derivation (deterministic, base64url,
 *    bound to the session token, domain-separated from session signatures,
 *    re-reads the secret per call).
 *  - assertSameCsrfToken: the requireUser guard — valid/missing/wrong token,
 *    session binding (another session's token must fail), and every
 *    documented exemption (GETs, header-bearer transport, internal service
 *    token, dead/expired cookies that 401 one layer down).
 *  - literal sync: CSRF_ERROR (session.ts) === CSRF_ERROR (i18n.ts) so the
 *    client's 403 self-heal match key can never drift from the thrown message.
 *
 * Explicitly NOT tested here (DB or route integration — covered by
 * tests/e2e/csrf.test.ts against the live server): requireUser end-to-end,
 * GET /api/session delivery of the token, DELETE /api/session. Importing the
 * module is safe: '@/lib/db' constructs a PrismaClient but no connection or
 * query happens at import time.
 *
 * Env handling mirrors tests/session-token.test.ts: NEXORA_SESSION_SECRET /
 * NEXT_INTERNAL_SERVICE_TOKEN are snapshotted in beforeEach and restored in
 * afterEach — tests never leak env mutations into other suites.
 */
import { createHmac } from "node:crypto";
import { NextRequest } from "next/server";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import {
  assertSameCsrfToken,
  CSRF_ERROR,
  csrfTokenFor,
  SESSION_COOKIE,
  verifySessionCookie,
} from "@/lib/session";
import { CSRF_ERROR as CSRF_ERROR_I18N } from "@/lib/i18n";

const ENV_KEYS = ["NEXORA_SESSION_SECRET", "NEXT_INTERNAL_SERVICE_TOKEN"] as const;
const SECRET = "unit-test-session-secret";
const OTHER_SECRET = "a-completely-different-secret";
const USER_ID = "user_42";
const JTI = "0195abcd-1234-4ef0-a1b2-000000000001";
const JTI_OTHER = "0195abcd-1234-4ef0-a1b2-000000000002";
const SERVICE_TOKEN = "svc-token-xyz";

let savedEnv: Record<string, string | undefined> = {};

beforeEach(() => {
  for (const key of ENV_KEYS) savedEnv[key] = process.env[key];
  process.env.NEXORA_SESSION_SECRET = SECRET;
  delete process.env.NEXT_INTERNAL_SERVICE_TOKEN;
});

afterEach(() => {
  for (const key of ENV_KEYS) {
    if (savedEnv[key] === undefined) delete process.env[key];
    else process.env[key] = savedEnv[key];
  }
});

/** Mint a structurally valid `v2.<userId>.<jti>.<expMs>.<sig>` session token. */
function mintToken(opts: { jti?: string; exp?: number; secret?: string } = {}): string {
  const jti = opts.jti ?? JTI;
  const exp = opts.exp ?? Date.now() + 60_000;
  const secret = opts.secret ?? SECRET;
  const payload = `v2.${USER_ID}.${jti}.${exp}`;
  return `${payload}.${createHmac("sha256", secret).update(payload).digest("base64url")}`;
}

/** Build a NextRequest the way the route handlers receive it. */
function makeReq(
  path: string,
  init: { method?: string; cookie?: string; headers?: Record<string, string> } = {}
): NextRequest {
  const headers = { ...(init.headers ?? {}) };
  if (init.cookie !== undefined) headers.cookie = init.cookie;
  return new NextRequest(`http://localhost:3000${path}`, {
    method: init.method ?? "GET",
    headers,
  });
}

describe("csrf — csrfTokenFor derivation", () => {
  it("is deterministic and stable for the same session token", () => {
    const token = mintToken();
    expect(csrfTokenFor(token)).toBe(csrfTokenFor(token));
  });

  it("emits base64url (no + / padding chars) — safe as a header value", () => {
    expect(csrfTokenFor(mintToken())).toMatch(/^[A-Za-z0-9_-]+$/);
  });

  it("is bound to the session token: different sessions → different tokens", () => {
    const a = mintToken({ jti: JTI });
    const b = mintToken({ jti: JTI_OTHER });
    expect(csrfTokenFor(a)).not.toBe(csrfTokenFor(b));
  });

  it("is domain-separated: never equal to a session signature or raw HMAC", () => {
    const token = mintToken();
    const sessionSig = token.split(".")[4];
    expect(csrfTokenFor(token)).not.toBe(sessionSig);
    // A plain HMAC over the token with the session secret is NOT the csrf
    // token (the domain-separated subkey must be applied first).
    const naive = createHmac("sha256", SECRET).update(token).digest("base64url");
    expect(csrfTokenFor(token)).not.toBe(naive);
  });

  it("re-reads the secret per call: rotating the env invalidates old tokens", () => {
    const token = mintToken();
    const before = csrfTokenFor(token);
    process.env.NEXORA_SESSION_SECRET = OTHER_SECRET;
    expect(csrfTokenFor(token)).not.toBe(before);
    process.env.NEXORA_SESSION_SECRET = SECRET;
    expect(csrfTokenFor(token)).toBe(before);
  });
});

describe("csrf — assertSameCsrfToken enforcement (cookie-authenticated mutations)", () => {
  it("accepts a cookie-authenticated POST with the matching x-csrf-token", () => {
    const token = mintToken();
    expect(() =>
      assertSameCsrfToken(
        makeReq("/api/contacts", {
          method: "POST",
          cookie: `${SESSION_COOKIE}=${token}`,
          headers: { "x-csrf-token": csrfTokenFor(token) },
        })
      )
    ).not.toThrow();
  });

  it("rejects a cookie-authenticated POST with NO x-csrf-token (403)", () => {
    const token = mintToken();
    const req = makeReq("/api/contacts", {
      method: "POST",
      cookie: `${SESSION_COOKIE}=${token}`,
    });
    expect(() => assertSameCsrfToken(req)).toThrowError(CSRF_ERROR);
    try {
      assertSameCsrfToken(req);
      expect.unreachable("must throw");
    } catch (e) {
      expect((e as { status?: number }).status).toBe(403);
    }
  });

  it("rejects a cookie-authenticated POST with a wrong x-csrf-token (403)", () => {
    const token = mintToken();
    expect(() =>
      assertSameCsrfToken(
        makeReq("/api/contacts", {
          method: "POST",
          cookie: `${SESSION_COOKIE}=${token}`,
          headers: { "x-csrf-token": csrfTokenFor(mintToken({ jti: JTI_OTHER })) },
        })
      )
    ).toThrowError(CSRF_ERROR);
  });

  it("is session-bound: another live session's token must not pass", () => {
    const cookieSession = mintToken({ jti: JTI });
    const otherSession = mintToken({ jti: JTI_OTHER });
    expect(() =>
      assertSameCsrfToken(
        makeReq("/api/contacts", {
          method: "POST",
          cookie: `${SESSION_COOKIE}=${cookieSession}`,
          headers: { "x-csrf-token": csrfTokenFor(otherSession) },
        })
      )
    ).toThrowError(CSRF_ERROR);
  });

  it("covers all four mutating methods (PUT/PATCH/DELETE too)", () => {
    const token = mintToken();
    for (const method of ["PUT", "PATCH", "DELETE"]) {
      expect(() =>
        assertSameCsrfToken(
          makeReq("/api/deals/x", { method, cookie: `${SESSION_COOKIE}=${token}` })
        )
      ).toThrowError(CSRF_ERROR);
    }
  });
});

describe("csrf — assertSameCsrfToken exemptions (documented in session.ts)", () => {
  it("GETs are exempt (no token needed, cookie or not)", () => {
    const token = mintToken();
    expect(() =>
      assertSameCsrfToken(
        makeReq("/api/contacts", { method: "GET", cookie: `${SESSION_COOKIE}=${token}` })
      )
    ).not.toThrow();
    expect(() =>
      assertSameCsrfToken(makeReq("/api/contacts", { method: "GET" }))
    ).not.toThrow();
  });

  it("header-bearer transport (x-nexora-session, no cookie) is exempt", () => {
    // Structurally CSRF-immune: a cross-site page cannot attach custom
    // headers (forms are simple requests; fetch with custom headers needs a
    // CORS preflight this API never grants).
    const token = mintToken();
    expect(() =>
      assertSameCsrfToken(
        makeReq("/api/contacts", { method: "POST", headers: { "x-nexora-session": token } })
      )
    ).not.toThrow();
  });

  it("internal service token (connector ingestion agent) is exempt", () => {
    process.env.NEXT_INTERNAL_SERVICE_TOKEN = SERVICE_TOKEN;
    const token = mintToken();
    expect(() =>
      assertSameCsrfToken(
        makeReq("/api/inbox/voice", {
          method: "POST",
          cookie: `${SESSION_COOKIE}=${token}`,
          headers: { "x-internal-token": SERVICE_TOKEN },
        })
      )
    ).not.toThrow();
  });

  it("an invalid x-internal-token does NOT earn the exemption", () => {
    process.env.NEXT_INTERNAL_SERVICE_TOKEN = SERVICE_TOKEN;
    const token = mintToken();
    expect(() =>
      assertSameCsrfToken(
        makeReq("/api/inbox/voice", {
          method: "POST",
          cookie: `${SESSION_COOKIE}=${token}`,
          headers: { "x-internal-token": "not-the-token" },
        })
      )
    ).toThrowError(CSRF_ERROR);
  });

  it("a garbage cookie is skipped here (authentication 401s one layer down)", () => {
    expect(() =>
      assertSameCsrfToken(
        makeReq("/api/contacts", { method: "POST", cookie: `${SESSION_COOKIE}=garbage` })
      )
    ).not.toThrow();
  });

  it("an expired-but-signed cookie is skipped (verify fails → 401 downstream)", () => {
    const token = mintToken({ exp: Date.now() - 60_000 });
    expect(verifySessionCookie(token)).toBeNull(); // precondition: expired
    expect(() =>
      assertSameCsrfToken(
        makeReq("/api/contacts", { method: "POST", cookie: `${SESSION_COOKIE}=${token}` })
      )
    ).not.toThrow();
  });
});

describe("csrf — client/server contract pins", () => {
  it("CSRF_ERROR literals in session.ts and i18n.ts are identical (self-heal match key)", () => {
    // api-client matches the 403 body's error string to trigger its one-shot
    // re-fetch-and-retry; i18n localizes the same string for AR users. Both
    // must equal the message the server actually throws.
    expect(CSRF_ERROR).toBe("Invalid CSRF token");
    expect(CSRF_ERROR_I18N).toBe(CSRF_ERROR);
  });
});
