/**
 * D50 — the internal service token is never a value from the repository.
 * The literal that used to be the development fallback must not open the
 * service sign-in path (no access code, no existing session).
 */
import { describe, expect, it } from "vitest";
import { BASE, IBRAHEM } from "./helpers";

const RETIRED_LITERAL = "nexora-dev-internal-token";

const serviceSignIn = (token: string) =>
  fetch(`${BASE}/api/session`, {
    method: "POST",
    headers: { "content-type": "application/json", "x-internal-token": token },
    body: JSON.stringify({ userId: IBRAHEM }),
  });

describe("internal service token", () => {
  it("the retired fallback literal is rejected on POST /api/session", async () => {
    const res = await serviceSignIn(RETIRED_LITERAL);
    // 401 = treated as an ordinary sign-in without an access code. 429 is the
    // same verdict when the per-IP sign-in budget is spent: a valid service
    // token is exempt from that limiter, so being limited proves rejection.
    expect([401, 429]).toContain(res.status);
    expect(res.headers.get("set-cookie")).toBeNull();
    expect(Object.keys(await res.json())).toEqual(["error"]);
  });

  it("the retired literal is rejected on the service-only routes", async () => {
    const res = await fetch(`${BASE}/api/connections/watched?connectionId=x`, {
      headers: { "x-internal-token": RETIRED_LITERAL },
    });
    expect(res.status).toBe(401);
  });
});
