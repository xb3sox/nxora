import { test, expect } from "@playwright/test";
import { requireServer, signIn, SIDEBAR } from "./helpers";

/**
 * Journey 1 — the sign-in gate.
 * The gate is the product's front door: on EN it must show ONLY the English
 * tagline (no Arabic leak), reject a wrong code with an inline error (never
 * a silent pass), stay inert on empty-code submit, and let a correct code
 * through to the app shell.
 */

test.beforeAll(requireServer);

test("EN gate shows only the English tagline — no Arabic leak", async ({ page }) => {
  await page.goto("/app");
  await expect(page.getByText("Sign in as a partner")).toBeVisible();

  // The EN frame stays LTR with the English tagline…
  await expect(page.locator("html")).toHaveAttribute("dir", "ltr");
  await expect(page.getByText("Connections. Intelligence. Opportunity.")).toBeVisible();

  // …and the Arabic tagline must NOT be rendered anywhere (bilingual leak).
  await expect(page.getByText("الاتصال الذي يصنع الفرص")).toHaveCount(0);

  // Stronger sweep: no Arabic script anywhere in the visible EN gate text
  // (partner rows render their EN names; the AR mirrors stay hidden).
  const gateText = await page.locator("body").innerText();
  expect(gateText, `Arabic glyphs leaked into the EN gate: ${gateText}`).not.toMatch(
    /[\u0600-\u06FF]/
  );

  // The pre-login language toggle offers AR (i.e. the gate is currently EN).
  await expect(page.getByRole("button", { name: "Language" })).toBeVisible();
});

test("empty-code submit is inert; wrong code shows the inline error", async ({ page }) => {
  await page.goto("/app");
  await expect(page.getByText("Sign in as a partner")).toBeVisible();

  const submit = page.getByRole("button", { name: "Sign in", exact: true });
  // Empty code: the submit button is disabled — an eager tap can never flash
  // a false "Incorrect code" error before anything was typed. (The page hosts
  // an always-present empty live region, so assert on the error TEXT, not on
  // the mere existence of an alert role.)
  await expect(submit).toBeDisabled();
  await expect(page.getByText("Incorrect code — try again.")).toHaveCount(0);

  // Wrong code → the inline error appears (no toast-only failure, no pass).
  await page.locator("#access-code").fill("definitely-not-the-code");
  await expect(submit).toBeEnabled();
  await submit.click();
  const inlineError = page
    .getByRole("alert")
    .filter({ hasText: "Incorrect code — try again." });
  await expect(inlineError).toBeVisible();
  await expect(page.locator("#access-code")).toHaveAttribute("aria-invalid", "true");

  // The gate is still up — no shell, no sidebar.
  await expect(page.locator(SIDEBAR)).toHaveCount(0);
});

test("correct code signs in and renders the app shell", async ({ page }) => {
  await signIn(page);

  // App shell: sidebar nav + the Command Center main region.
  await expect(page.locator(SIDEBAR)).toBeVisible();
  await expect(page.locator("main")).toHaveAttribute("aria-label", "Command Center");
  const active = page
    .locator(SIDEBAR)
    .getByRole("button", { name: "Command Center", exact: true });
  await expect(active).toHaveAttribute("aria-current", "page");
});
