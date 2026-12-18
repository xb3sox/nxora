import { defineConfig, devices } from "@playwright/test";

/**
 * Browser E2E (qa-e2e milestone) — Playwright journeys under tests/browser.
 *
 * Target: the ALREADY-RUNNING dev server on :3000 (local + shared live DB).
 * No `webServer` block on purpose — booting a server is the CI lane's job.
 *
 * workers: 1 — the journeys share one live seeded database; parallel browser
 * contexts would race on records and rate-limit budgets. Determinism only:
 * retries: 0 (a flaky test is a bug, not a retry).
 */
export default defineConfig({
  testDir: "tests/browser",
  timeout: 30_000,
  expect: { timeout: 10_000 },
  fullyParallel: false,
  workers: 1,
  retries: 0,
  reporter: [["list"]],
  use: {
    baseURL: process.env.E2E_BASE ?? "http://localhost:3000",
    trace: "off",
    screenshot: "off",
    video: "off",
  },
  projects: [
    {
      name: "chromium",
      // PW_CHANNEL=chrome|msedge runs the journeys on an installed system
      // browser where the bundled Chromium download is unavailable.
      use: { ...devices["Desktop Chrome"], ...(process.env.PW_CHANNEL ? { channel: process.env.PW_CHANNEL } : {}) },
    },
  ],
});
