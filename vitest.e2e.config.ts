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
    testTimeout: 30_000,
    hookTimeout: 30_000,
  },
});
