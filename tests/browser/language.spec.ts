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
  await expect(page.locator("main")).toHaveAttribute("aria-label", "Home");

  // The language toggle lives in the profile menu (the gate has its own).
  await page.locator("header").getByRole("button", { name: "Profile" }).click();
  await page.getByRole("menuitem", { name: "العربية" }).click();

  // Native RTL: <html dir> and <html lang> both flip.
  await expect(page.locator("html")).toHaveAttribute("dir", "rtl");
  await expect(page.locator("html")).toHaveAttribute("lang", "ar");

  // The main region's accessible label follows the active language.
  await expect(page.locator("main")).toHaveAttribute("aria-label", "الرئيسية");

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

  // Toggle back via the profile menu (its item now names the target: English).
  await page.locator("header").getByRole("button", { name: "الملف الشخصي" }).click();
  await page.getByRole("menuitem", { name: "English" }).click();

  await expect(page.locator("html")).toHaveAttribute("dir", "ltr");
  await expect(page.locator("html")).toHaveAttribute("lang", "en");
  await expect(page.locator("main")).toHaveAttribute("aria-label", "Home");
  await expect(
    page.locator(SIDEBAR).getByRole("button", { name: "Inbox", exact: true })
  ).toBeVisible();
});
