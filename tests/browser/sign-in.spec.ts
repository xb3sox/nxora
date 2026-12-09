import { test, expect } from "@playwright/test";
import { primaryPartner, requireServer, roster, signIn, SIDEBAR } from "./helpers";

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

  // #52 — the submit button names who signs in (first partner preselected).
  const submit = page.getByRole("button", { name: `Sign in as ${(await primaryPartner()).name}`, exact: true });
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

test("gate shows which partner is selected (#52)", async ({ page }) => {
  const partners = await roster();
  await page.goto("/app");
  await expect(page.getByText("Sign in as a partner")).toBeVisible();

  // One h1 and a main landmark.
  await expect(page.locator("h1")).toHaveCount(1);
  await expect(page.locator("main")).toHaveCount(1);

  // Nothing picked yet: the first row is preselected (pressed) and named on
  // the submit button; every other row is not pressed.
  const rows = page.locator("button[aria-pressed]");
  await expect(rows).toHaveCount(partners.length);
  await expect(rows.first()).toHaveAttribute("aria-pressed", "true");
  await expect(
    page.getByRole("button", { name: `Sign in as ${partners[0].name}`, exact: true })
  ).toBeVisible();

  if (partners.length > 1) {
    // Picking another partner moves the pressed state and the button name.
    await rows.nth(1).click();
    await expect(rows.nth(1)).toHaveAttribute("aria-pressed", "true");
    await expect(rows.first()).toHaveAttribute("aria-pressed", "false");
    await expect(
      page.getByRole("button", { name: `Sign in as ${partners[1].name}`, exact: true })
    ).toBeVisible();
  }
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
