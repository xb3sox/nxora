import { test, expect } from "@playwright/test";
import { bootAuthed, collectConsoleErrors, requireServer } from "./helpers";

/**
 * Journey 6 — mobile (390x844).
 * Boot signed-in at a phone-sized viewport (fresh storage state — the
 * responsive gate is Journey 1's subject; this keeps the shared
 * 10/5min/IP sign-in budget healthy on double runs), hop between three
 * representative views via the mobile nav pill bar, and prove the shell
 * never scrolls horizontally (no layout blowout at 390px).
 */

test.use({ viewport: { width: 390, height: 844 } });

test.beforeAll(requireServer);

/** Three representative surfaces: a data list, a card grid, the AI shell. */
const MOBILE_VIEWS = ["Inbox", "Opportunities", "Nexora AI"] as const;

test("mobile 390x844: signed-in shell, 3 views via the pill bar, no horizontal overflow", async ({
  page,
}) => {
  const consoleCapture = collectConsoleErrors(page);

  await bootAuthed(page);

  for (const label of MOBILE_VIEWS) {
    // The mobile nav pill bar (sidebar is md+ only) drives navigation.
    const pill = page.getByRole("button", { name: label, exact: true });
    await pill.click();
    await expect(page.locator("main")).toHaveAttribute("aria-label", label);

    // The pill bar reflects the current view.
    await expect(pill).toHaveAttribute("aria-current", "page");

    // No horizontal overflow: the document never scrolls past 390px.
    const metrics = await page.evaluate(() => ({
      scrollWidth: document.documentElement.scrollWidth,
      clientWidth: document.documentElement.clientWidth,
      bodyScrollWidth: document.body.scrollWidth,
    }));
    expect(
      metrics.scrollWidth,
      `horizontal overflow on ${label}: ${JSON.stringify(metrics)}`
    ).toBeLessThanOrEqual(390);
  }

  const errors = consoleCapture.errors();
  expect(errors, `console errors during the mobile journey:\n${errors.join("\n")}`).toEqual([]);
});
