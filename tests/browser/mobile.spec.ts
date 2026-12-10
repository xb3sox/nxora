import { test, expect } from "@playwright/test";
import { bootAuthed, collectConsoleErrors, requireServer, VIEWS } from "./helpers";

/**
 * Journey 6 — mobile (390x844).
 * Boot signed-in at a phone-sized viewport (fresh storage state — the
 * responsive gate is Journey 1's subject; this keeps the shared
 * 10/5min/IP sign-in budget healthy on double runs). The phone nav (#23) is
 * three primary views + ONE "More" menu — no horizontal strip. Every one of
 * the 9 views must be reachable in at most 2 taps, and the shell must never
 * scroll horizontally (no layout blowout at 390px).
 */

test.use({ viewport: { width: 390, height: 844 } });

test.beforeAll(requireServer);

/** The views that sit directly in the phone nav (MOBILE_PRIMARY in nav.ts). */
const PRIMARY = new Set(["command", "inbox", "opportunities"]);

test("mobile 390x844: all 9 views in at most 2 taps via the More nav, no horizontal overflow", async ({
  page,
}) => {
  const consoleCapture = collectConsoleErrors(page);

  await bootAuthed(page);

  const nav = page.locator('[data-testid="mobile-nav"]');
  await expect(nav).toBeVisible();
  // No horizontal strip: the nav itself never scrolls sideways.
  const navOverflow = await nav.evaluate((el) => el.scrollWidth - el.clientWidth);
  expect(navOverflow, "mobile nav scrolls horizontally").toBeLessThanOrEqual(0);
  // Exactly one clear More entry.
  await expect(nav.getByRole("button", { name: "More", exact: true })).toHaveCount(1);

  for (const view of VIEWS) {
    if (PRIMARY.has(view.key)) {
      // 1 tap: a primary cell.
      const cell = nav.getByRole("button", { name: view.en, exact: true });
      await cell.click();
      await expect(page.locator("main")).toHaveAttribute("aria-label", view.en);
      await expect(cell).toHaveAttribute("aria-current", "page");
    } else {
      // 2 taps: More, then the view in the menu.
      await nav.getByRole("button", { name: "More", exact: true }).click();
      await page.getByRole("menuitem", { name: view.en, exact: true }).click();
      await expect(page.locator("main")).toHaveAttribute("aria-label", view.en);
      await expect(page.getByRole("menu")).toHaveCount(0);
    }

    // No horizontal overflow: the document never scrolls past 390px.
    const metrics = await page.evaluate(() => ({
      scrollWidth: document.documentElement.scrollWidth,
      clientWidth: document.documentElement.clientWidth,
      bodyScrollWidth: document.body.scrollWidth,
    }));
    expect(
      metrics.scrollWidth,
      `horizontal overflow on ${view.en}: ${JSON.stringify(metrics)}`
    ).toBeLessThanOrEqual(390);
  }

  const errors = consoleCapture.errors();
  expect(errors, `console errors during the mobile journey:\n${errors.join("\n")}`).toEqual([]);
});
