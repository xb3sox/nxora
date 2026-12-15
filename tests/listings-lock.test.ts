/**
 * Unit tests — Haraj collector run lock (D67, review finding 5): one run at a
 * time per database, a lock left by a dead run goes stale, and a run never
 * removes a lock it no longer holds. Works on a temporary directory only.
 */
import { existsSync, mkdtempSync, readFileSync, rmSync, statSync, utimesSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { LOCK_STALE_MS, acquireRunLock, runLockPath } from "@/lib/listings/lock";

let dir: string;
let lockFile: string;
beforeEach(() => { dir = mkdtempSync(path.join(tmpdir(), "nexora-lock-")); lockFile = path.join(dir, "custom.db.collect-haraj.lock"); });
afterEach(() => { rmSync(dir, { recursive: true, force: true }); });

describe("runLockPath", () => {
  it("sits next to the database file, whatever form DATABASE_URL has", () => {
    expect(runLockPath("file:/data/db/custom.db", "/app")).toBe("/data/db/custom.db.collect-haraj.lock");
    expect(runLockPath("file:./db/custom.db", "/app")).toBe("/app/prisma/db/custom.db.collect-haraj.lock");
    expect(runLockPath("file:../db/custom.db", "/app")).toBe("/app/db/custom.db.collect-haraj.lock");
    expect(runLockPath("file:/data/db/custom.db?connection_limit=1", "/app")).toBe("/data/db/custom.db.collect-haraj.lock");
    expect(runLockPath(undefined, "/app")).toBe("/app/db/custom.db.collect-haraj.lock");
    expect(runLockPath("", "/app")).toBe("/app/db/custom.db.collect-haraj.lock");
  });
});

describe("acquireRunLock", () => {
  it("the first run gets the lock, a second one does not, and release frees it", () => {
    const first = acquireRunLock(lockFile);
    expect(first).not.toBeNull();
    expect(existsSync(lockFile)).toBe(true);
    expect(acquireRunLock(lockFile)).toBeNull();
    expect(acquireRunLock(lockFile)).toBeNull();
    first!.release();
    expect(existsSync(lockFile)).toBe(false);
    const next = acquireRunLock(lockFile);
    expect(next).not.toBeNull();
    next!.release();
  });

  it("a lock nobody refreshed for longer than the stale time is taken over", () => {
    expect(LOCK_STALE_MS).toBeGreaterThan(600_000 + 20_000); // longer than the longest pause plus one request
    const dead = acquireRunLock(lockFile)!;
    const now = Date.now();
    expect(acquireRunLock(lockFile, () => now + LOCK_STALE_MS - 1_000)).toBeNull();
    const taker = acquireRunLock(lockFile, () => now + LOCK_STALE_MS + 1_000);
    expect(taker).not.toBeNull();
    // The run that lost its lock must not remove or refresh the new owner's.
    dead.release();
    expect(existsSync(lockFile)).toBe(true);
    const old = new Date(Date.now() - 5 * 60_000);
    utimesSync(lockFile, old, old);
    dead.touch();
    expect(Math.abs(statSync(lockFile).mtimeMs - old.getTime())).toBeLessThan(2_000);
    taker!.release();
    expect(existsSync(lockFile)).toBe(false);
  });

  it("touch keeps a long run's lock fresh", () => {
    const lock = acquireRunLock(lockFile)!;
    const old = new Date(Date.now() - LOCK_STALE_MS - 60_000);
    utimesSync(lockFile, old, old);
    lock.touch();
    expect(Date.now() - statSync(lockFile).mtimeMs).toBeLessThan(5_000);
    expect(acquireRunLock(lockFile)).toBeNull();
    lock.release();
  });

  it("release is safe to call twice and after the file is gone", () => {
    const lock = acquireRunLock(lockFile)!;
    lock.release();
    lock.release();
    lock.touch();
    expect(existsSync(lockFile)).toBe(false);
  });

  it("a stale lock file of any content is taken over; the lock holds no personal data", () => {
    writeFileSync(lockFile, "garbage");
    const old = new Date(Date.now() - LOCK_STALE_MS - 60_000);
    utimesSync(lockFile, old, old);
    const lock = acquireRunLock(lockFile);
    expect(lock).not.toBeNull();
    expect(readFileSync(lockFile, "utf8")).toMatch(/^[0-9a-f-]{36} pid \d+ \d{4}-\d\d-\d\dT/);
    lock!.release();
  });

  it("throws when the lock cannot be created at all (the run must not go ahead unlocked)", () => {
    expect(() => acquireRunLock(path.join(dir, "missing-dir", "x.lock"))).toThrow();
  });
});
