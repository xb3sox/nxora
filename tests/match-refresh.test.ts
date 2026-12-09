/**
 * Unit tests — src/lib/match-refresh.ts (D60).
 *
 * The recompute runs AFTER the opportunity write has committed. A failure
 * there (e.g. P2002 when a decision lands between its read and its write)
 * must not turn a successful write into a 500: it is logged, recorded for
 * Mission Control, and the caller carries on.
 */
import { afterEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";

const state = vi.hoisted(() => ({
  recompute: null as null | (() => Promise<void>),
  recorded: [] as Array<Record<string, unknown>>,
}));

vi.mock("@/lib/match-service", () => ({
  recomputeMatchesForPartners: () => state.recompute!(),
}));
vi.mock("@/lib/error-track", () => ({
  recordMcError: async (input: Record<string, unknown>) => { state.recorded.push(input); },
}));

import { refreshMatchesAfterWrite } from "@/lib/match-refresh";

const req = () => new NextRequest("http://localhost/api/opportunities", { method: "POST" });

afterEach(() => {
  state.recorded.length = 0;
  vi.restoreAllMocks();
});

describe("refreshMatchesAfterWrite", () => {
  it("runs the recompute and records nothing when it succeeds", async () => {
    let ran = 0;
    state.recompute = async () => { ran++; };
    await refreshMatchesAfterWrite(req());
    expect(ran).toBe(1);
    expect(state.recorded).toEqual([]);
  });

  it("does not throw when the recompute fails — logs and records it", async () => {
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    const p2002 = Object.assign(new Error("Unique constraint failed on the fields: (`opportunityAId`,`opportunityBId`)"), {
      name: "PrismaClientKnownRequestError",
      code: "P2002",
    });
    state.recompute = async () => { throw p2002; };

    await expect(refreshMatchesAfterWrite(req())).resolves.toBeUndefined();

    expect(log).toHaveBeenCalledTimes(1);
    expect(state.recorded).toHaveLength(1);
    expect(state.recorded[0]).toMatchObject({ kind: "API", path: "/api/opportunities", method: "POST" });
    expect(String(state.recorded[0].message)).toContain("Unique constraint failed");
  });
});
