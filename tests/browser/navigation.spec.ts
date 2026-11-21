import { test, expect } from "@playwright/test";
import { bootAuthed, collectConsoleErrors, requireServer, SIDEBAR, VIEWS } from "./helpers";

/**
 * Journey 2 — the full navigation sweep.
 * Signed in (fresh storage state — the real UI gate is Journey 1's subject;
 * this keeps the shared 10/5min/IP sign-in budget healthy on double runs),
 * click through ALL 9 sidebar views. Every view must render non-empty
 * content under a <main> whose aria-label equals the view label (the app's
 * own source of truth — do NOT assert on the top-bar title, which is being
 * reworked in parallel), the sidebar must mark the current view with
 * aria-current="page", and the WHOLE sweep must produce ZERO console errors
 * (pageerror + console.error, dev-tools noise filtered).
 */

test.beforeAll(requireServer);

test("signed-in sweep: all 9 views render content with zero console errors", async ({ page }) => {
  const consoleCapture = collectConsoleErrors(page);
  await bootAuthed(page);

  for (const view of VIEWS) {
    // Click the sidebar item and wait for the view swap (aria-label flips).
    await page
      .locator(SIDEBAR)
      .getByRole("button", { name: view.en, exact: true })
      .click();
    await expect(page.locator("main")).toHaveAttribute("aria-label", view.en);

    // The sidebar reflects the current view.
    await expect(
      page.locator(SIDEBAR).getByRole("button", { name: view.en, exact: true })
    ).toHaveAttribute("aria-current", "page");

    // Main content is non-empty: every view renders a ViewHeader <h1> plus
    // body text (the AI view's empty-state is content too — it must render,
    // we deliberately do not send AI messages: streaming is non-deterministic).
    // Views load their data async (skeletons first), so poll until real
    // content lands rather than snapshotting a possibly-skeleton frame.
    await expect(page.locator("main h1")).toBeVisible();
    await expect
      .poll(
        async () =>
          (await page.locator("main").innerText()).replace(/\s+/g, " ").trim().length,
        { message: `${view.en} view rendered empty main content` }
      )
      .toBeGreaterThan(20);
  }

  // Zero console errors across the whole sweep (filter excludes only benign
  // Next.js dev-tools noise — see collectConsoleErrors).
  const errors = consoleCapture.errors();
  expect(
    errors,
    `console errors during the 9-view sweep:\n${errors.join("\n")}`
  ).toEqual([]);
});
