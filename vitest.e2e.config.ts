import { defineConfig } from "vitest/config";
import path from "node:path";

// E2E API suites run against a live server (default: local dev).
// They are excluded from the unit config and from CI's fast lane.
export default defineConfig({
  resolve: {
    alias: { "@": path.resolve(__dirname, "src") },
  },
  test: {
    environment: "node",
    include: ["tests/e2e/**/*.test.ts"],
    // Generous: a request can be paced (tests/e2e/setup-pacing.ts) for up to a
    // rate-limit window before it is sent.
    testTimeout: 90_000,
    hookTimeout: 90_000,
    setupFiles: ["tests/e2e/setup-pacing.ts"],
    // One file at a time: all suites share two partner sessions, so parallel
    // files pool their requests into the same per-user api budget (300/min).
    fileParallelism: false,
  },
});
