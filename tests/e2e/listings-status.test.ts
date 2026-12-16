/**
 * GET /api/listings/status (D71) — the read-only Haraj collector status behind
 * the Settings card: session required, and nothing but a boolean, two
 * timestamps and one count in the answer. Writes nothing.
 */
import { beforeAll, describe, expect, it } from "vitest";
import { BASEM, IBRAHEM, api, body, requireServer } from "./helpers";

interface Status { enabled: unknown; lastRunAt: unknown; lastRunCreated: unknown; lastStoppedAt: unknown }

const isIsoOrNull = (v: unknown) => v === null || (typeof v === "string" && !Number.isNaN(Date.parse(v)) && new Date(v).toISOString() === v);

describe("GET /api/listings/status", () => {
  beforeAll(requireServer);

  it("401 without a session, and with a forged one", async () => {
    expect((await api("/api/listings/status")).status).toBe(401);
    expect((await api("/api/listings/status", { token: "not-a-session" })).status).toBe(401);
  });

  it("answers exactly the four aggregate fields", async () => {
    const res = await api("/api/listings/status", { userId: IBRAHEM });
    expect(res.status).toBe(200);
    const status = await body<Status>(res);
    expect(Object.keys(status).sort()).toEqual(["enabled", "lastRunAt", "lastRunCreated", "lastStoppedAt"]);
    expect(typeof status.enabled).toBe("boolean");
    expect(isIsoOrNull(status.lastRunAt)).toBe(true);
    expect(isIsoOrNull(status.lastStoppedAt)).toBe(true);
    expect(status.lastRunCreated === null || (Number.isInteger(status.lastRunCreated) && (status.lastRunCreated as number) >= 0)).toBe(true);
    // No run recorded means no count and no stop either.
    if (status.lastRunAt === null) {
      expect(status.lastRunCreated).toBeNull();
      expect(status.lastStoppedAt).toBeNull();
    }
  });

  it("is the same for both partners (what the collector stores is shared)", async () => {
    const [a, b] = await Promise.all([
      api("/api/listings/status", { userId: IBRAHEM }).then((r) => body<Status>(r)),
      api("/api/listings/status", { userId: BASEM }).then((r) => body<Status>(r)),
    ]);
    expect(b).toEqual(a);
  });

  it("has no write method", async () => {
    expect((await api("/api/listings/status", { method: "POST", userId: IBRAHEM, body: {} })).status).toBe(405);
  });
});
