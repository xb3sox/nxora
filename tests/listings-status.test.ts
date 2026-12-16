/**
 * Unit tests — Haraj collector status (D71): built from `listing.collect`
 * audit rows (newest first) and whether a usable tag is configured.
 */
import { describe, expect, it } from "vitest";
import { collectorStatus } from "@/lib/listings/status";

const row = (iso: string, meta: unknown) => ({ createdAt: new Date(iso), meta: typeof meta === "string" ? meta : JSON.stringify(meta) });

describe("collectorStatus", () => {
  it("no tag, no run: off and empty", () => {
    expect(collectorStatus(undefined, [])).toEqual({ enabled: false, lastRunAt: null, lastRunCreated: null, lastStoppedAt: null });
    expect(collectorStatus("  ,  ", []).enabled).toBe(false);
    // A tag the collector itself would refuse does not turn it on.
    expect(collectorStatus("../etc", []).enabled).toBe(false);
  });

  it("on with a usable tag — and nothing of the tag list is in the answer", () => {
    const status = collectorStatus("سيارات, تويوتا", []);
    expect(status.enabled).toBe(true);
    expect(JSON.stringify(status)).not.toMatch(/سيارات|تويوتا/);
    expect(Object.keys(status).sort()).toEqual(["enabled", "lastRunAt", "lastRunCreated", "lastStoppedAt"]);
  });

  it("the newest run gives the time and the stored count", () => {
    const status = collectorStatus("cars", [
      row("2026-12-16T08:00:00.000Z", { source: "haraj", tags: 2, parsed: 40, created: 3, createdBuyers: 1, stopped: null }),
      row("2026-12-15T08:00:00.000Z", { created: 9, stopped: null }),
    ]);
    expect(status).toEqual({ enabled: true, lastRunAt: "2026-12-16T08:00:00.000Z", lastRunCreated: 3, lastStoppedAt: null });
  });

  it("the last stop is the newest run that carries a reason, and the reason stays on the server", () => {
    const status = collectorStatus("cars", [
      row("2026-12-16T08:00:00.000Z", { created: 0, stopped: null }),
      row("2026-12-15T08:00:00.000Z", { created: 0, stopped: "HTTP 429 on a tag page" }),
      row("2026-12-14T08:00:00.000Z", { created: 1, stopped: "bot challenge on a tag page" }),
    ]);
    expect(status.lastStoppedAt).toBe("2026-12-15T08:00:00.000Z");
    expect(status.lastRunCreated).toBe(0);
    expect(JSON.stringify(status)).not.toMatch(/429|challenge/);
  });

  it("a broken or odd meta never throws and gives no count", () => {
    for (const meta of ["not json", "null", "[]", '{"created":"7"}', '{"created":-1}', '{"created":1.5}', '{"stopped":"  "}']) {
      const status = collectorStatus("cars", [row("2026-12-16T08:00:00.000Z", meta)]);
      expect(status.lastRunAt).toBe("2026-12-16T08:00:00.000Z");
      expect(status.lastRunCreated).toBeNull();
      expect(status.lastStoppedAt).toBeNull();
    }
    expect(collectorStatus("cars", [{ createdAt: new Date("2026-12-16T08:00:00.000Z"), meta: null }]).lastRunCreated).toBeNull();
  });
});
