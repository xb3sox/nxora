/**
 * Unit tests — fixed-window rate limiter (src/lib/rate-limit.ts, issue #44).
 *
 * The SQLite upsert is replaced by an in-memory bucket with the same window
 * rule (first hit opens the window; a hit after resetAt re-opens it at 1), so
 * the tests cover what the limiter does with the returned count.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const state = vi.hoisted(() => ({
  buckets: new Map<string, { count: number; resetAt: Date }>(),
  broken: false,
  queries: 0,
}));

vi.mock("@/lib/db", () => ({
  db: {
    // Tagged template: values = [key, resetAt, now, ...] (see the INSERT in rate-limit.ts).
    $queryRaw: async (_strings: TemplateStringsArray, ...values: unknown[]) => {
      state.queries++;
      if (state.broken) throw new Error("db down");
      const [key, resetAt, now] = values as [string, Date, Date];
      const b = state.buckets.get(key);
      const next = !b || b.resetAt <= now ? { count: 1, resetAt } : { count: b.count + 1, resetAt: b.resetAt };
      state.buckets.set(key, next);
      // SQLite hands the DateTime back as a number: the limiter must cope.
      return [{ count: next.count, resetAt: next.resetAt.getTime() }];
    },
    rateLimitBucket: { deleteMany: async () => ({ count: 0 }) },
  },
}));

import { RATE_LIMITS, consumeRateLimit } from "@/lib/rate-limit";

beforeEach(() => {
  state.buckets.clear();
  state.broken = false;
  state.queries = 0;
  vi.useFakeTimers();
  vi.setSystemTime(new Date("2026-12-09T10:00:00Z"));
});
afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

describe("consumeRateLimit", () => {
  const opts = { limit: 3, windowSec: 60 };

  it("allows exactly `limit` requests in a window and counts down the remaining slots", async () => {
    expect(await consumeRateLimit("k", opts)).toEqual({ ok: true, retryAfterSec: 0, remaining: 2 });
    expect(await consumeRateLimit("k", opts)).toEqual({ ok: true, retryAfterSec: 0, remaining: 1 });
    expect(await consumeRateLimit("k", opts)).toEqual({ ok: true, retryAfterSec: 0, remaining: 0 });
  });

  it("refuses the next request and says how long until the window resets", async () => {
    for (let i = 0; i < 3; i++) await consumeRateLimit("k", opts);
    vi.advanceTimersByTime(20_000);
    expect(await consumeRateLimit("k", opts)).toEqual({ ok: false, retryAfterSec: 40, remaining: 0 });
    // Still refused right before the reset; never less than one second.
    vi.advanceTimersByTime(39_900);
    expect(await consumeRateLimit("k", opts)).toEqual({ ok: false, retryAfterSec: 1, remaining: 0 });
  });

  it("opens a fresh window once the old one has passed", async () => {
    for (let i = 0; i < 4; i++) await consumeRateLimit("k", opts);
    vi.advanceTimersByTime(60_000);
    expect(await consumeRateLimit("k", opts)).toEqual({ ok: true, retryAfterSec: 0, remaining: 2 });
  });

  it("keeps one bucket per key: one caller's traffic never spends another's budget", async () => {
    for (let i = 0; i < 4; i++) await consumeRateLimit("api:u1", opts);
    expect((await consumeRateLimit("api:u1", opts)).ok).toBe(false);
    expect(await consumeRateLimit("api:u2", opts)).toEqual({ ok: true, retryAfterSec: 0, remaining: 2 });
  });

  it("consumes a slot with a single statement", async () => {
    await consumeRateLimit("k", opts);
    expect(state.queries).toBe(1);
  });

  it("fails open, with the full budget, when the database is unavailable", async () => {
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    state.broken = true;
    expect(await consumeRateLimit("k", opts)).toEqual({ ok: true, retryAfterSec: 0, remaining: 3 });
    expect(await consumeRateLimit("k", opts)).toEqual({ ok: true, retryAfterSec: 0, remaining: 3 });
    // Logged once, not per request.
    expect(log).toHaveBeenCalledTimes(1);
  });
});

describe("RATE_LIMITS", () => {
  it("pins the published budgets (a looser limit must be a deliberate, reviewed change)", () => {
    expect(RATE_LIMITS).toEqual({
      signIn: { limit: 10, windowSec: 300 },
      api: { limit: 300, windowSec: 60 },
      anon: { limit: 120, windowSec: 60 },
      webhook: { limit: 600, windowSec: 60 },
    });
  });
});
