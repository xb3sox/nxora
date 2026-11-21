import { test, expect } from "@playwright/test";
import { bootAuthed, requireServer, SIDEBAR, VIEWS } from "./helpers";

/**
 * Journey 3 — the language toggle (EN <-> AR).
 * The toggle in the top bar must flip the WHOLE shell: native RTL direction
 * on <html>, Arabic accessible labels across the sidebar (no mixed-language
 * leakage), and back to LTR/EN on the second tap.
 */

test.beforeAll(requireServer);

test("toggling to Arabic flips the shell to RTL with Arabic labels; back to EN restores LTR", async ({
  page,
}) => {
  await bootAuthed(page);

  // Baseline: the EN shell is LTR with EN labels.
  await expect(page.locator("html")).toHaveAttribute("dir", "ltr");
  await expect(page.locator("html")).toHaveAttribute("lang", "en");
  await expect(page.locator("main")).toHaveAttribute("aria-label", "Command Center");

  // The top-bar language toggle (the gate has one too; here we are signed in).
  const toggle = page.locator("header").getByRole("button", { name: "Language" });
  await expect(toggle).toBeVisible();
  await toggle.click();

  // Native RTL: <html dir> and <html lang> both flip.
  await expect(page.locator("html")).toHaveAttribute("dir", "rtl");
  await expect(page.locator("html")).toHaveAttribute("lang", "ar");

  // The main region's accessible label follows the active language.
  await expect(page.locator("main")).toHaveAttribute("aria-label", "مركز القيادة");

  // Sidebar labels are ALL Arabic — key UI strings localized, no EN leftovers.
  for (const view of VIEWS) {
    await expect(
      page.locator(SIDEBAR).getByRole("button", { name: view.ar, exact: true })
    ).toBeVisible();
    expect(
      await page.locator(SIDEBAR).getByRole("button", { name: view.en, exact: true }).count(),
      `EN label "${view.en}" leaked into the AR sidebar`
    ).toBe(0);
  }

  // Top-bar actions localize too (Quick Capture).
  await expect(page.locator("header").getByRole("button", { name: "التقاط سريع" })).toBeVisible();

  // Toggle back: the control's accessible name is now Arabic.
  const toggleAr = page.locator("header").getByRole("button", { name: "اللغة" });
  await expect(toggleAr).toBeVisible();
  await toggleAr.click();

  await expect(page.locator("html")).toHaveAttribute("dir", "ltr");
  await expect(page.locator("html")).toHaveAttribute("lang", "en");
  await expect(page.locator("main")).toHaveAttribute("aria-label", "Command Center");
  await expect(
    page.locator(SIDEBAR).getByRole("button", { name: "Inbox", exact: true })
  ).toBeVisible();
});
