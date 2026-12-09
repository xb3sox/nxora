/**
 * Unit tests — PURE crypto/format layer of src/lib/session.ts.
 *
 * What is tested (all db-free):
 *  - SESSION_COOKIE / SESSION_HEADER constant values.
 *  - verifySessionCookie: the v2 token sign/verify layer (HMAC-SHA256,
 *    base64url, `v2.<userId>.<jti>.<expMs>.<sig>`). signSessionCookie itself
 *    writes a SessionRecord row, so tokens are minted in-test with the same
 *    documented construction instead of calling it.
 *  - verifyAccessCode / accessCodeConfigured / internalServiceToken (pure
 *    env-reading helpers).
 *
 * Explicitly NOT tested here (they hit the DB or need a NextRequest):
 * signSessionCookie, getSessionUser, requireUser, revokeSession, gcSessions,
 * orgPartnerIds, sessionTokenFromRequest, assertSameOrigin, hasInternalToken.
 * Importing the module is safe: '@/lib/db' constructs a PrismaClient but no
 * connection or query happens at import time.
 *
 * Env handling: NEXORA_SESSION_SECRET / NEXORA_ACCESS_CODE /
 * NEXT_INTERNAL_SERVICE_TOKEN are snapshotted in beforeEach and restored in
 * afterEach — tests never leak env mutations into other suites.
 */
import { createHmac } from "node:crypto";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  accessCodeConfigured,
  SESSION_COOKIE,
  SESSION_HEADER,
  internalServiceToken,
  verifyAccessCode,
  verifySessionCookie,
  type SessionClaims,
} from "@/lib/session";

const ENV_KEYS = ["NEXORA_SESSION_SECRET", "NEXORA_ACCESS_CODE", "NEXT_INTERNAL_SERVICE_TOKEN"] as const;
const SECRET = "unit-test-session-secret";
const OTHER_SECRET = "a-completely-different-secret";
const USER_ID = "user_42";
const JTI = "0195abcd-1234-4ef0-a1b2-000000000001";

let savedEnv: Record<string, string | undefined> = {};

beforeEach(() => {
  for (const key of ENV_KEYS) savedEnv[key] = process.env[key];
  process.env.NEXORA_SESSION_SECRET = SECRET;
});

afterEach(() => {
  for (const key of ENV_KEYS) {
    if (savedEnv[key] === undefined) delete process.env[key];
    else process.env[key] = savedEnv[key];
  }
});

/** HMAC-SHA256/base64url over the payload — the session token signature. */
function sign(payload: string, secret: string = SECRET): string {
  return createHmac("sha256", secret).update(payload).digest("base64url");
}

/** Mint a structurally valid `v2.<userId>.<jti>.<expMs>.<sig>` token. */
function mintToken(opts: { userId?: string; jti?: string; exp?: number | string; secret?: string } = {}): string {
  const userId = opts.userId ?? USER_ID;
  const jti = opts.jti ?? JTI;
  const exp = opts.exp ?? Date.now() + 60_000;
  const secret = opts.secret ?? SECRET;
  const payload = `v2.${userId}.${jti}.${exp}`;
  return `${payload}.${sign(payload, secret)}`;
}

describe("session — transport constants", () => {
  it("SESSION_COOKIE is 'nexora_uid'", () => {
    expect(SESSION_COOKIE).toBe("nexora_uid");
  });

  it("SESSION_HEADER is 'x-nexora-session'", () => {
    expect(SESSION_HEADER).toBe("x-nexora-session");
  });
});

describe("session — verifySessionCookie (signature + expiry, no DB)", () => {
  it("accepts a correctly signed token and returns its claims", () => {
    const exp = Date.now() + 60_000;
    const claims = verifySessionCookie(mintToken({ exp }));
    expect(claims).toEqual({ userId: USER_ID, jti: JTI, expMs: exp } satisfies SessionClaims);
  });

  it("accepts a far-future 30-day token", () => {
    const exp = Date.now() + 30 * 24 * 60 * 60 * 1000;
    expect(verifySessionCookie(mintToken({ exp }))?.expMs).toBe(exp);
  });

  it("the signature is base64url over the exact payload string", () => {
    const exp = Date.now() + 60_000;
    const token = mintToken({ exp });
    const [version, , , , sig] = token.split(".");
    expect(version).toBe("v2");
    expect(sig).toMatch(/^[A-Za-z0-9_-]+$/); // base64url alphabet, no + /
    expect(sig).toBe(sign(`v2.${USER_ID}.${JTI}.${exp}`)); // exact construction
    // Sanity: the same fields signed with a different separator must not
    // verify (the payload string, not the fields, is what is signed).
    const colonPayload = `v2:${USER_ID}:${JTI}:${exp}`;
    expect(verifySessionCookie(`v2.${USER_ID}.${JTI}.${exp}.${sign(colonPayload)}`)).toBeNull();
  });

  it("rejects a tampered payload character (signature kept)", () => {
    const token = mintToken();
    const parts = token.split(".");
    // userId tampered, original signature retained.
    const tamperedUserId = ["v2", `${USER_ID}X`, JTI, parts[3], parts[4]].join(".");
    expect(verifySessionCookie(tamperedUserId)).toBeNull();
    // jti tampered, original signature retained.
    const tamperedJti = ["v2", USER_ID, `${JTI.slice(0, -1)}9`, parts[3], parts[4]].join(".");
    expect(verifySessionCookie(tamperedJti)).toBeNull();
    // exp tampered (same digit count), original signature retained.
    const tamperedExp = ["v2", USER_ID, JTI, `${Date.now() + 61_000}`, parts[4]].join(".");
    expect(verifySessionCookie(tamperedExp)).toBeNull();
  });

  it("rejects a tampered signature", () => {
    const token = mintToken();
    // Flip the last character of the signature.
    const parts = token.split(".");
    const last = parts[4].slice(-1);
    const flipped = parts[4].slice(0, -1) + (last === "A" ? "B" : "A");
    expect(verifySessionCookie(["v2", USER_ID, JTI, parts[3], flipped].join("."))).toBeNull();
  });

  it("rejects a truncated signature (length mismatch branch)", () => {
    const token = mintToken();
    expect(verifySessionCookie(token.slice(0, -4))).toBeNull();
  });

  it("rejects a token signed with the wrong secret", () => {
    const forged = mintToken({ secret: OTHER_SECRET });
    expect(verifySessionCookie(forged)).toBeNull();
  });

  it("re-reads the secret per call: rotating the env invalidates old tokens", () => {
    const token = mintToken(); // signed with SECRET
    expect(verifySessionCookie(token)).not.toBeNull();
    process.env.NEXORA_SESSION_SECRET = OTHER_SECRET;
    expect(verifySessionCookie(token)).toBeNull();
    process.env.NEXORA_SESSION_SECRET = SECRET;
    expect(verifySessionCookie(token)).not.toBeNull();
  });

  it("rejects an expired token (valid signature, past exp)", () => {
    expect(verifySessionCookie(mintToken({ exp: Date.now() - 1 }))).toBeNull();
    expect(verifySessionCookie(mintToken({ exp: Date.now() - 60_000 }))).toBeNull();
  });

  it("rejects a non-numeric or NaN exp even with a valid signature", () => {
    expect(verifySessionCookie(mintToken({ exp: "NaN" }))).toBeNull();
    expect(verifySessionCookie(mintToken({ exp: "abc" }))).toBeNull();
  });

  it("rejects v1 tokens (only v2 is accepted)", () => {
    const payload = `v1.${USER_ID}.${JTI}.${Date.now() + 60_000}`;
    expect(verifySessionCookie(`${payload}.${sign(payload)}`)).toBeNull();
  });

  it("rejects structural garbage", () => {
    expect(verifySessionCookie(undefined)).toBeNull();
    expect(verifySessionCookie("")).toBeNull();
    expect(verifySessionCookie("v2.a.b.c")).toBeNull(); // 4 parts
    expect(verifySessionCookie("v2.a.b.c.d.e")).toBeNull(); // 6 parts
    expect(verifySessionCookie("not-a-token")).toBeNull();
  });

  it("rejects empty userId or jti", () => {
    expect(verifySessionCookie(mintToken({ userId: "" }))).toBeNull();
    expect(verifySessionCookie(mintToken({ jti: "" }))).toBeNull();
  });
});

describe("session — verifyAccessCode (pure, env-gated)", () => {
  it("constant-time match against NEXORA_ACCESS_CODE, with input trimming", () => {
    process.env.NEXORA_ACCESS_CODE = "partner-code-9";
    expect(accessCodeConfigured()).toBe(true);
    expect(verifyAccessCode("partner-code-9")).toBe(true);
    expect(verifyAccessCode("  partner-code-9  ")).toBe(true); // input is trimmed
    expect(verifyAccessCode("partner-code-8")).toBe(false); // same length, wrong value
    expect(verifyAccessCode("short")).toBe(false); // length mismatch
    expect(verifyAccessCode("")).toBe(false);
  });

  it("non-string inputs never match", () => {
    process.env.NEXORA_ACCESS_CODE = "partner-code-9";
    expect(verifyAccessCode(undefined)).toBe(false);
    expect(verifyAccessCode(null)).toBe(false);
    expect(verifyAccessCode(123)).toBe(false);
    expect(verifyAccessCode({})).toBe(false);
  });

  it("unconfigured: accessCodeConfigured false; dev fallback code 'nexora' applies", () => {
    // Vitest runs with NODE_ENV='test', so expectedAccessCode() falls back to
    // DEFAULT_ACCESS_CODE ('nexora') instead of throwing.
    delete process.env.NEXORA_ACCESS_CODE;
    expect(accessCodeConfigured()).toBe(false);
    expect(verifyAccessCode("nexora")).toBe(true);
    expect(verifyAccessCode("anything-else")).toBe(false);
  });

  it("FIXED (was session.ts:227 bug): a whitespace-padded NEXORA_ACCESS_CODE is trimmed and matchable", () => {
    // expectedAccessCode now trims the env value, so padded config works.
    process.env.NEXORA_ACCESS_CODE = " padded-code ";
    expect(verifyAccessCode("padded-code")).toBe(true);
    expect(verifyAccessCode(" padded-code ")).toBe(true); // provided side trimmed too
    expect(verifyAccessCode("padded-code ")).toBe(true);
    expect(verifyAccessCode("wrong")).toBe(false);
  });
});

describe("session — internalServiceToken (env-gated fallback)", () => {
  it("returns NEXT_INTERNAL_SERVICE_TOKEN when set", () => {
    process.env.NEXT_INTERNAL_SERVICE_TOKEN = "svc-token-xyz";
    expect(internalServiceToken()).toBe("svc-token-xyz");
  });

  it("uses the per-install dev token file when unset (non-production runtime, D50)", () => {
    // Vitest sets NODE_ENV='test', so the production fail-closed branch is
    // inactive. The value is random per checkout, never a repository literal.
    expect(process.env.NODE_ENV).not.toBe("production");
    delete process.env.NEXT_INTERNAL_SERVICE_TOKEN;
    const token = internalServiceToken();
    expect(token).toMatch(/^[0-9a-f]{64}$/);
    expect(internalServiceToken()).toBe(token);
  });

  it("fails closed in production when the env var is missing", () => {
    delete process.env.NEXT_INTERNAL_SERVICE_TOKEN;
    vi.stubEnv("NODE_ENV", "production");
    try {
      expect(() => internalServiceToken()).toThrow(/NEXT_INTERNAL_SERVICE_TOKEN must be set/);
    } finally {
      vi.unstubAllEnvs();
    }
  });
});
