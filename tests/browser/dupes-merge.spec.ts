/** #14: People surfaces a duplicate pair; the owner merges it and the survivor stays after reload. */
import { test, expect } from "@playwright/test";
import { api, apiJson, bootAuthed, collectConsoleErrors, openView, requireServer } from "./helpers";

test.beforeAll(requireServer);

const NAME = `PW Dupe ${Date.now().toString(36)}`;
const EMAIL = `pw-dupe-${Date.now().toString(36)}@probe.test`;

test("duplicate contacts can be merged from People", async ({ page }) => {
  const consoleErrors = collectConsoleErrors(page);
  const ids: string[] = [];
  for (const title of ["First", "Second"]) {
    const { contact } = await apiJson<{ contact: { id: string } }>("/api/contacts", {
      method: "POST",
      body: { name: NAME, email: EMAIL, title, visibility: "PRIVATE" },
    });
    ids.push(contact.id);
  }

  try {
    await bootAuthed(page);
    await openView(page, "People");

    const card = page.getByRole("region", { name: "Possible duplicates" });
    const row = card.getByRole("listitem").filter({ hasText: NAME });
    await expect(row).toBeVisible();
    await expect(row).toContainText("Same email");

    await row.getByRole("button", { name: `Keep ${NAME}` }).first().click();
    await page.getByRole("alertdialog").getByRole("button", { name: "Merge" }).click();
    await expect(page.getByText("Contacts merged").first()).toBeVisible();

    await page.reload();
    await openView(page, "People");
    await expect(page.getByRole("button", { name: new RegExp(`^${NAME}`) })).toHaveCount(1);
    await expect(card.getByRole("listitem").filter({ hasText: NAME })).toHaveCount(0);
    expect(consoleErrors.errors()).toEqual([]);
  } finally {
    for (const id of ids) await api(`/api/contacts/${id}`, { method: "DELETE" }); // survivor; the merged one is already gone
  }
});
