/**
 * Build-time safety — secrets are refused lazily at first use, never at
 * module load (docs/RUNBOOK.md §1, D62).
 *
 * `next build` imports every route module to collect its config, with
 * NODE_ENV=production and no secrets in the build environment. A module-level
 * constant derived from internalServiceToken() / sessionSecret() /
 * expectedAccessCode() therefore breaks the build. These tests import the
 * modules under exactly those conditions and assert:
 *  (a) import does not throw, and
 *  (b) the first real use still fails closed (no fallback value).
 *
 * db-free: '@/lib/db' constructs a PrismaClient at import but opens no
 * connection; nothing here queries or reaches the network.
 */
import { readdirSync } from "node:fs";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const SECRET_KEYS = ["NEXT_INTERNAL_SERVICE_TOKEN", "NEXORA_SESSION_SECRET", "NEXORA_ACCESS_CODE"] as const;

beforeEach(() => {
  vi.resetModules();
  vi.stubEnv("NODE_ENV", "production");
  // stubEnv(key, undefined) deletes the variable until unstubAllEnvs().
  for (const key of SECRET_KEYS) vi.stubEnv(key, undefined);
});

afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
  vi.resetModules();
});

function routeFiles(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) return routeFiles(full);
    return entry.name === "route.ts" ? [full] : [];
  });
}

describe("production without secrets — module load", () => {
  it("connector-client imports cleanly and refuses at first use", async () => {
    const fetchSpy = vi.fn();
    vi.stubGlobal("fetch", fetchSpy);
    const client = await import("@/lib/connector-client");

    // Inbound check: throws the fail-closed error (not a 401) — there is no
    // expected token to compare against, and none is invented.
    const req = new Request("http://localhost/x", { headers: { "x-internal-token": "anything" } });
    expect(() => client.assertInternalToken(req)).toThrow(/NEXT_INTERNAL_SERVICE_TOKEN must be set in production/);
    expect(() => client.assertInternalToken(new Request("http://localhost/x"))).toThrow(
      /NEXT_INTERNAL_SERVICE_TOKEN must be set in production/,
    );

    // Outbound call: refused before any request leaves the process.
    await expect(client.connectorJson("/status/abc")).rejects.toThrow(
      /NEXT_INTERNAL_SERVICE_TOKEN must be set in production/,
    );
    // Liveness probe degrades to "not healthy" — still no request without a token.
    await expect(client.connectorHealthy()).resolves.toBe(false);
    expect(fetchSpy).not.toHaveBeenCalled();
  });

  it("connector-client reads the token at use time (set after import)", async () => {
    const fetchSpy = vi.fn(async () => new Response("{}", { status: 200 }));
    vi.stubGlobal("fetch", fetchSpy);
    const client = await import("@/lib/connector-client");
    vi.stubEnv("NEXT_INTERNAL_SERVICE_TOKEN", "late-token");

    await client.connectorJson("/status/abc");
    const init = (fetchSpy.mock.calls[0] as unknown as [string, RequestInit])[1];
    expect((init.headers as Record<string, string>)["x-internal-token"]).toBe("late-token");
    const ok = new Request("http://localhost/x", { headers: { "x-internal-token": "late-token" } });
    expect(() => client.assertInternalToken(ok)).not.toThrow();
  });

  it("session, socket-ticket and events-bus import cleanly and refuse at first use", async () => {
    const session = await import("@/lib/session");
    const ticket = await import("@/lib/socket-ticket");
    await import("@/lib/events-bus");

    expect(() => session.internalServiceToken()).toThrow(/NEXT_INTERNAL_SERVICE_TOKEN must be set in production/);
    expect(() => session.verifyAccessCode("nexora")).toThrow(/NEXORA_ACCESS_CODE must be set in production/);
    expect(() => session.verifySessionCookie("v2.u.j.9999999999999.sig")).toThrow(
      /NEXORA_SESSION_SECRET must be set in production/,
    );
    expect(() => ticket.issueSocketTicket("conn-1", "user-1")).toThrow(
      /NEXT_INTERNAL_SERVICE_TOKEN must be set in production/,
    );
  });

  // The actual `next build` failure mode: collecting route config imports each
  // route module. Every one must load with no secrets present.
  it("every API route module imports without secrets", async () => {
    const files = routeFiles(path.resolve(__dirname, "../src/app/api"));
    expect(files.length).toBeGreaterThan(50);
    const failures: string[] = [];
    for (const file of files) {
      try {
        await import(/* @vite-ignore */ file);
      } catch (e) {
        failures.push(`${path.relative(process.cwd(), file)}: ${e instanceof Error ? e.message : String(e)}`);
      }
    }
    expect(failures).toEqual([]);
  }, 120_000);
});
