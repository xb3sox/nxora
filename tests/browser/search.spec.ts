import { test, expect, type Page } from "@playwright/test";
import { bootAuthed, collectConsoleErrors, requireServer } from "./helpers";

/**
 * Journey — global search (#18).
 * Seeded data: "Food Manufacturing" matches ONE company (Nova Foods
 * Industries, by industry) and no other entity. The dialog must show a
 * labeled Companies group for it (never "No results"), keep loading / empty /
 * error distinct, and give keyboard focus back on Escape — to the opener, or
 * to the visible topbar search button when opened by a shortcut.
 */

test.beforeAll(requireServer);

const dialog = (page: Page) => page.getByRole("dialog");
const NO_RESULTS = "No results.";

test("company-only match renders a Companies group and opens People", async ({ page }) => {
  const consoleCapture = collectConsoleErrors(page);
  await bootAuthed(page);

  await page.locator("header").getByRole("button", { name: "Search" }).first().click();
  await expect(dialog(page)).toBeVisible();

  // Empty query: quick actions, no empty-state message.
  await expect(dialog(page).getByText("Quick actions")).toBeVisible();
  await expect(dialog(page).getByText(NO_RESULTS)).toHaveCount(0);

  await page.keyboard.type("Food Manufacturing");
  // The company result lands with its labeled group; "No results" never shows.
  await expect(dialog(page).getByText("Nova Foods Industries")).toBeVisible();
  await expect(dialog(page).getByText("Companies", { exact: true })).toBeVisible();
  await expect(dialog(page).getByText(NO_RESULTS)).toHaveCount(0);

  // Keyboard select: the first (only) item is active; Enter opens it.
  await page.keyboard.press("Enter");
  await expect(dialog(page)).toHaveCount(0);
  await expect(page.locator("main")).toHaveAttribute("aria-label", "People");
  // …on the Companies tab, with THAT company's card highlighted in view.
  const focused = page.locator('[id^="company-"][data-focused="true"]');
  await expect(focused).toContainText("Nova Foods Industries");
  await expect(focused).toBeInViewport();

  const errors = consoleCapture.errors();
  expect(errors, `console errors:\n${errors.join("\n")}`).toEqual([]);
});

test("person match, empty result and a rejected request stay distinct", async ({ page }) => {
  await bootAuthed(page);
  await page.locator("header").getByRole("button", { name: "Search" }).first().click();
  const input = dialog(page).getByRole("combobox");

  await input.fill("Yousef");
  await expect(dialog(page).getByText("People", { exact: true })).toBeVisible();
  await expect(dialog(page).getByText("Yousef Barakat")).toBeVisible();

  await input.fill("zz-no-such-record-qq");
  await expect(dialog(page).getByText(NO_RESULTS)).toBeVisible();

  // A failed request is an error, not an empty result.
  await page.route(/\/api\/search\?/, (route) => route.fulfill({ status: 500, body: "{}" }));
  await input.fill("Food");
  await expect(dialog(page).getByRole("alert")).toContainText("Search didn't go through");
  await expect(dialog(page).getByText(NO_RESULTS)).toHaveCount(0);
});

test("Escape restores focus to the opener, or the search button after a shortcut", async ({ page }) => {
  await bootAuthed(page);
  const opener = page.locator("header").getByRole("button", { name: "Search" }).first();

  // Opened by click → focus returns to that button.
  await opener.click();
  await expect(dialog(page)).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(dialog(page)).toHaveCount(0);
  await expect(opener).toBeFocused();

  // Opened by the "/" shortcut with nothing focused → the visible search button.
  await page.evaluate(() => (document.activeElement as HTMLElement | null)?.blur());
  await page.keyboard.press("/");
  await expect(dialog(page)).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(dialog(page)).toHaveCount(0);
  await expect(opener).toBeFocused();
});
