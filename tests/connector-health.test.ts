/** #16: a stalled connector must not delay callers once a health result is cached. */
import { afterEach, describe, expect, it, vi } from "vitest";

afterEach(() => { vi.unstubAllGlobals(); vi.useRealTimers(); vi.resetModules(); });

describe("connectorHealthy (stale-while-revalidate)", () => {
  it("returns the cached result immediately while a stalled refresh runs", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => new Response("ok", { status: 200 })));
    const { connectorHealthy } = await import("@/lib/connector-client");
    expect(await connectorHealthy()).toBe(true); // cold: waits for the probe

    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(Date.now() + 11_000); // past the 10s TTL
    // stalls until aborted (the probe's own timeout), so no timer leaks past the test
    const stalled = vi.fn((_url: string, init?: RequestInit) => new Promise<Response>((_, reject) => {
      init?.signal?.addEventListener("abort", () => reject(new Error("aborted")));
    }));
    vi.stubGlobal("fetch", stalled);

    expect(await connectorHealthy(50)).toBe(true); // stale value returned while refresh is pending
    expect(stalled).toHaveBeenCalledOnce(); // refresh was started in the background
    await new Promise((r) => setTimeout(r, 100)); // let the aborted refresh settle
    expect(await connectorHealthy(50)).toBe(false); // refresh result (offline) now cached
  });

  it("reports offline when the cold probe fails", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => { throw new Error("ECONNREFUSED"); }));
    const { connectorHealthy } = await import("@/lib/connector-client");
    expect(await connectorHealthy()).toBe(false);
  });
});
