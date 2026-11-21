import { defineConfig } from "vitest/config";
import path from "node:path";

export default defineConfig({
  resolve: {
    alias: { "@": path.resolve(__dirname, "src") },
  },
  test: {
    environment: "node",
    include: ["tests/**/*.test.ts"],
    // E2E API suites opt in via E2E_BASE (they need a running server).
    exclude: ["tests/e2e/**", "node_modules/**"],
  },
});
