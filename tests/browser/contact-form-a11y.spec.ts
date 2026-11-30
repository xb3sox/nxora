/** #15: every Add Contact control is named by its visible label (screen readers). */
import { test, expect } from "@playwright/test";
import { bootAuthed, collectConsoleErrors, openView } from "./helpers";

test("Add Contact dialog: each field is reachable by its label", async ({ page }) => {
  const consoleErrors = collectConsoleErrors(page);
  await bootAuthed(page);
  await openView(page, "People");
  await page.getByRole("button", { name: "Add contact" }).first().click();

  const dialog = page.getByRole("dialog");
  await expect(dialog).toBeVisible();
  for (const label of ["Job title", "Company", "Email", "Phone", "City", "Visibility", "Tags", "Private notes"]) {
    await expect(dialog.getByLabel(label, { exact: true }), label).toBeVisible();
  }
  await expect(dialog.getByLabel(/^Name/)).toBeVisible();
  expect(consoleErrors.errors()).toEqual([]);
});
