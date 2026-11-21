/**
 * Unit tests — src/lib/socket-ticket.ts (HMAC socket-room tickets).
 *
 * Everything here is db-free: issueSocketTicket/verifySocketTicket are pure
 * (Date.now + randomUUID + HMAC over a base64url JSON body); the only external
 * input is NEXT_INTERNAL_SERVICE_TOKEN, from which the signing key is derived
 * (domain-separated digest — the raw token is never the key). Tests pin that
 * env to a known value and restore it in afterEach.
 *
 * Tampering/expiry cases are minted through a local re-implementation of the
 * documented ticket construction (same key derivation) because the internal
 * sign()/ticketKey() helpers are not exported.
 */
import { createHmac } from "node:crypto";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import {
  issueSocketTicket,
  TICKET_TTL_MS,
  verifySocketTicket,
  type SocketTicketPayload,
} from "@/lib/socket-ticket";

const ENV_KEY = "NEXT_INTERNAL_SERVICE_TOKEN";
const SERVICE_TOKEN = "unit-test-service-token";
const CONN = "conn-1";
const UID = "user-1";

let savedEnv: string | undefined;

beforeEach(() => {
  savedEnv = process.env[ENV_KEY];
  process.env[ENV_KEY] = SERVICE_TOKEN;
});

afterEach(() => {
  if (savedEnv === undefined) delete process.env[ENV_KEY];
  else process.env[ENV_KEY] = savedEnv;
});

/** Same key derivation as the impl: HMAC key = digest of the service token
 * under the domain-separation label (never the raw token itself). */
function ticketSign(body: string, token: string = SERVICE_TOKEN): string {
  const key = createHmac("sha256", token).update("connector-socket-ticket-v1").digest();
  return createHmac("sha256", key).update(body).digest("base64url");
}

/** Craft a fully valid, correctly signed ticket for arbitrary payloads. */
function craftTicket(payload: SocketTicketPayload): string {
  const body = Buffer.from(JSON.stringify(payload)).toString("base64url");
  return `v1.${body}.${ticketSign(body)}`;
}

function decodeBody(ticket: string): SocketTicketPayload {
  return JSON.parse(Buffer.from(ticket.split(".")[1], "base64url").toString("utf8")) as SocketTicketPayload;
}

describe("socket-ticket — constants", () => {
  it("TICKET_TTL_MS is two minutes", () => {
    expect(TICKET_TTL_MS).toBe(2 * 60 * 1000);
    expect(TICKET_TTL_MS).toBe(120_000);
  });
});

describe("socket-ticket — issue/verify round-trip", () => {
  it("a freshly issued ticket verifies for its own room", () => {
    const issueStart = Date.now();
    const { ticket, expiresAt } = issueSocketTicket(CONN, UID);
    const issueEnd = Date.now();
    expect(ticket.split(".")).toHaveLength(3);
    expect(ticket.startsWith("v1.")).toBe(true);

    const check = verifySocketTicket(ticket, CONN);
    const after = Date.now();

    expect(check.ok).toBe(true);
    if (!check.ok) return;
    expect(check.payload.v).toBe(1);
    expect(check.payload.cid).toBe(CONN);
    expect(check.payload.uid).toBe(UID);
    expect(check.payload.jti).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/);
    // Expiry math: issue()'s internal clock read happened somewhere in
    // [issueStart, issueEnd], so exp is exactly issueTime + TTL within that
    // tick-safe window, and still live at verification time.
    expect(check.payload.exp).toBeGreaterThanOrEqual(issueStart + TICKET_TTL_MS);
    expect(check.payload.exp).toBeLessThanOrEqual(issueEnd + TICKET_TTL_MS);
    expect(check.payload.exp).toBeGreaterThan(after); // still live at verify time
    // The endpoint echoes the expiry as an ISO timestamp of the same instant.
    expect(expiresAt).toBe(new Date(check.payload.exp).toISOString());
  });

  it("two issues never share a ticket (fresh nonce/expiry)", () => {
    const a = issueSocketTicket(CONN, UID);
    const b = issueSocketTicket(CONN, UID);
    expect(a.ticket).not.toBe(b.ticket);
    expect(decodeBody(a.ticket).jti).not.toBe(decodeBody(b.ticket).jti);
  });

  it("a ticket for room A cannot join room B (wrong-room)", () => {
    const { ticket } = issueSocketTicket(CONN, UID);
    expect(verifySocketTicket(ticket, "conn-2")).toEqual({ ok: false, reason: "wrong-room" });
    expect(verifySocketTicket(ticket, CONN).ok).toBe(true);
  });

  it("a ticket minted under a different service token does not verify", () => {
    // Both services must share NEXT_INTERNAL_SERVICE_TOKEN; a ticket signed
    // with any other token fails the signature check.
    const body = Buffer.from(
      JSON.stringify({ v: 1, cid: CONN, uid: UID, exp: Date.now() + 60_000, jti: "j-1" } satisfies SocketTicketPayload),
    ).toString("base64url");
    const forged = `v1.${body}.${ticketSign(body, "some-other-service-token")}`;
    expect(verifySocketTicket(forged, CONN)).toEqual({ ok: false, reason: "bad-signature" });
  });

  it("domain separation: a signature made with the RAW service token as key is rejected", () => {
    const body = Buffer.from(
      JSON.stringify({ v: 1, cid: CONN, uid: UID, exp: Date.now() + 60_000, jti: "j-1" } satisfies SocketTicketPayload),
    ).toString("base64url");
    const rawKeySig = createHmac("sha256", SERVICE_TOKEN).update(body).digest("base64url");
    expect(verifySocketTicket(`v1.${body}.${rawKeySig}`, CONN)).toEqual({ ok: false, reason: "bad-signature" });
  });
});

describe("socket-ticket — tamper rejection", () => {
  it("modified payload with the original signature is rejected (bad-signature)", () => {
    const { ticket } = issueSocketTicket(CONN, UID);
    const [, body, sig] = ticket.split(".");
    // Re-encode a well-formed payload with a different uid, keep the sig.
    const payload = decodeBody(ticket);
    const tamperedBody = Buffer.from(JSON.stringify({ ...payload, uid: "attacker" })).toString("base64url");
    expect(verifySocketTicket(`v1.${tamperedBody}.${sig}`, CONN)).toEqual({ ok: false, reason: "bad-signature" });
  });

  it("a flipped signature character is rejected", () => {
    const { ticket } = issueSocketTicket(CONN, UID);
    const [v, body, sig] = ticket.split(".");
    const last = sig.slice(-1);
    const flipped = sig.slice(0, -1) + (last === "A" ? "B" : "A");
    expect(verifySocketTicket(`${v}.${body}.${flipped}`, CONN)).toEqual({ ok: false, reason: "bad-signature" });
  });

  it("a truncated signature is rejected (length mismatch branch)", () => {
    const { ticket } = issueSocketTicket(CONN, UID);
    expect(verifySocketTicket(ticket.slice(0, -4), CONN)).toEqual({ ok: false, reason: "bad-signature" });
  });
});

describe("socket-ticket — expiry", () => {
  it("a correctly signed ticket with a past exp is rejected as expired", () => {
    const ticket = craftTicket({ v: 1, cid: CONN, uid: UID, exp: Date.now() - 1, jti: "j-1" });
    expect(verifySocketTicket(ticket, CONN)).toEqual({ ok: false, reason: "expired" });
  });

  it("expiry boundary: exp == now is already expired (>= comparison)", async () => {
    // verify uses `Date.now() >= payload.exp`, so the ticket is dead the
    // millisecond it expires (unlike session.ts, which uses a strict `<`).
    const exp = Date.now() + 3;
    const ticket = craftTicket({ v: 1, cid: CONN, uid: UID, exp, jti: "j-1" });
    await new Promise((resolve) => setTimeout(resolve, 10)); // let the clock pass exp
    expect(verifySocketTicket(ticket, CONN)).toEqual({ ok: false, reason: "expired" });
  });

  it("signature is checked BEFORE expiry (bad sig wins on an expired ticket)", () => {
    const body = Buffer.from(
      JSON.stringify({ v: 1, cid: CONN, uid: UID, exp: Date.now() - 1000, jti: "j-1" } satisfies SocketTicketPayload),
    ).toString("base64url");
    const wrongSig = ticketSign(Buffer.from("other-body").toString("base64url"));
    expect(verifySocketTicket(`v1.${body}.${wrongSig}`, CONN)).toEqual({ ok: false, reason: "bad-signature" });
  });

  it("expiry is checked BEFORE the room pin (expired ticket -> 'expired', not 'wrong-room')", () => {
    const ticket = craftTicket({ v: 1, cid: CONN, uid: UID, exp: Date.now() - 1, jti: "j-1" });
    expect(verifySocketTicket(ticket, "another-room")).toEqual({ ok: false, reason: "expired" });
  });
});

describe("socket-ticket — malformed inputs", () => {
  it("non-string tickets are malformed", () => {
    expect(verifySocketTicket(undefined, CONN)).toEqual({ ok: false, reason: "malformed" });
    expect(verifySocketTicket(null, CONN)).toEqual({ ok: false, reason: "malformed" });
    expect(verifySocketTicket(42, CONN)).toEqual({ ok: false, reason: "malformed" });
    expect(verifySocketTicket({}, CONN)).toEqual({ ok: false, reason: "malformed" });
  });

  it("wrong shape/version is malformed", () => {
    const body = Buffer.from(JSON.stringify({ v: 1, cid: CONN, uid: UID, exp: Date.now() + 60_000, jti: "j" })).toString(
      "base64url",
    );
    expect(verifySocketTicket("v2.body.sig", CONN)).toEqual({ ok: false, reason: "malformed" }); // wrong version
    expect(verifySocketTicket(`v1.${body}`, CONN)).toEqual({ ok: false, reason: "malformed" }); // 2 parts
    expect(verifySocketTicket(`v1.${body}.${ticketSign(body)}.extra`, CONN)).toEqual({
      ok: false,
      reason: "malformed",
    }); // 4 parts
    expect(verifySocketTicket(`v1..${ticketSign("")}`, CONN)).toEqual({ ok: false, reason: "malformed" }); // empty body
    expect(verifySocketTicket(`v1.${body}.`, CONN)).toEqual({ ok: false, reason: "malformed" }); // empty sig
  });

  it("an undecodable/non-JSON body is malformed", () => {
    const bad = Buffer.from("this is not json").toString("base64url");
    expect(verifySocketTicket(`v1.${bad}.${ticketSign(bad)}`, CONN)).toEqual({ ok: false, reason: "malformed" });
  });

  it("a JSON body that is not a valid ticket payload is malformed", () => {
    const cases: unknown[] = [
      "42", // JSON, but not an object
      { v: 2, cid: CONN, uid: UID, exp: Date.now() + 60_000, jti: "j" }, // wrong version
      { v: 1, cid: 5, uid: UID, exp: Date.now() + 60_000, jti: "j" }, // cid not a string
      { v: 1, cid: CONN, uid: 7, exp: Date.now() + 60_000, jti: "j" }, // uid not a string
      { v: 1, cid: CONN, uid: UID, exp: Date.now() + 60_000, jti: null }, // jti not a string
    ];
    for (const payload of cases) {
      const body = Buffer.from(JSON.stringify(payload)).toString("base64url");
      expect(verifySocketTicket(`v1.${body}.${ticketSign(body)}`, CONN)).toEqual({
        ok: false,
        reason: "malformed",
      });
    }
  });

  it("FIXED (was socket-ticket.ts:80 bug): a payload without exp is rejected as malformed", () => {
    // The type guard now requires typeof exp === 'number' — a correctly
    // signed exp-less payload (only possible from a buggy issuer) can no
    // longer verify as a never-expiring ticket.
    const { exp: _exp, ...rest } = { v: 1, cid: CONN, uid: UID, exp: 0, jti: "j-1" } satisfies SocketTicketPayload;
    const body = Buffer.from(JSON.stringify(rest)).toString("base64url");
    const check = verifySocketTicket(`v1.${body}.${ticketSign(body)}`, CONN);
    expect(check).toEqual({ ok: false, reason: "malformed" });
  });
});
