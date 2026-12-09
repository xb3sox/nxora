/**
 * E2E request pacing (setup file for vitest.e2e.config.ts).
 *
 * The API enforces RATE_LIMITS.api (300 req / 60 s / user, src/lib/rate-limit.ts)
 * and the whole suite shares just two partner sessions, so a full run (~1100
 * requests in ~20 s) trips the production limiter. Instead of weakening the
 * limiter, every authenticated request the tests send is paced client-side to
 * stay under a sliding-window budget below the server's fixed window.
 *
 * Test files run one at a time, each in its own worker, so the sliding window
 * is shared through a small on-disk ledger (tests/e2e/.rate-ledger.json).
 * Only requests carrying a session header/cookie are paced; anonymous bursts
 * (webhook / sign-in limiter assertions) are untouched, so tests that
 * deliberately provoke 429 still hit the real limiter.
 */
import { readFileSync, renameSync, writeFileSync } from "node:fs";
import path from "node:path";

const BASE = process.env.E2E_BASE ?? "http://localhost:3000";
const LEDGER = path.join(__dirname, ".rate-ledger.json");
/** Server window is 60 s / 300; stay well below (margin for probes + skew). */
const WINDOW_MS = 61_000;
const BUDGET = 240;

function read(): Record<string, number[]> {
  try {
    return JSON.parse(readFileSync(LEDGER, "utf8")) as Record<string, number[]>;
  } catch {
    return {};
  }
}

function write(m: Record<string, number[]>): void {
  try {
    const tmp = `${LEDGER}.${process.pid}.tmp`;
    writeFileSync(tmp, JSON.stringify(m));
    renameSync(tmp, LEDGER);
  } catch {
    // best effort
  }
}

function keyOf(input: unknown, init?: RequestInit): string | null {
  const url = typeof input === "string" ? input : input instanceof URL ? input.href : (input as Request).url;
  if (!url.startsWith(`${BASE}/api/`)) return null;
  const h = new Headers(init?.headers);
  return h.get("x-nexora-session") ?? h.get("cookie");
}

/** Reserve one slot (sync read-modify-write); returns ms to wait (0 = go now). */
function reserve(key: string): number {
  const now = Date.now();
  const m = read();
  const hits = (m[key] ?? []).filter((t) => t > now - WINDOW_MS);
  let wait = 0;
  let at = now;
  if (hits.length >= BUDGET) {
    // The slot frees when the (len - BUDGET + 1)-th oldest hit leaves the window.
    at = hits[hits.length - BUDGET] + WINDOW_MS;
    wait = Math.max(0, at - now);
  }
  hits.push(at);
  hits.sort((a, b) => a - b);
  m[key] = hits;
  write(m);
  return wait;
}

const realFetch = globalThis.fetch.bind(globalThis);
globalThis.fetch = (async (input: Parameters<typeof fetch>[0], init?: RequestInit) => {
  const key = keyOf(input, init);
  if (key) {
    const wait = reserve(key.length > 200 ? key.slice(0, 200) : key);
    if (wait > 0) await new Promise((r) => setTimeout(r, wait));
  }
  return realFetch(input, init);
}) as typeof fetch;
