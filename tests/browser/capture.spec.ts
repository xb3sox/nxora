import { test, expect } from "@playwright/test";
import {
  apiJson,
  bootAuthed,
  collectConsoleErrors,
  deletePWCaptures,
  openView,
  primaryPartner,
  requireServer,
} from "./helpers";

/**
 * Journey 4 — Quick Capture (MANUAL) end-to-end.
 * Open the top-bar Quick Capture, submit a MANUAL capture (sender PW-Capture,
 * content "PW-E2E capture content"), see the row land in the Inbox, then
 * DELETE it through the API so zero PW- residue remains.
 *
 * Determinism: never wait for the AI pipeline — the row is asserted the
 * moment it appears (badge is one of the pipeline states New/Processing, or
 * Processed if the AI happened to finish first; we never gate on it).
 *
 * Runs as the PRIMARY partner (the UI-gate default) to spread the per-user
 * authenticated-request budget across both partners on double runs.
 */

test.beforeAll(requireServer);

const SENDER = "PW-Capture";
const CONTENT = "PW-E2E capture content";

test("Quick Capture submits a MANUAL capture that lands in the Inbox, then self-cleans", async ({
  page,
}) => {
  const consoleCapture = collectConsoleErrors(page);
  const partner = await primaryPartner();
  const asOwner = { userId: partner.id };

  // Sweep any PW- leftovers from an interrupted prior run first.
  await deletePWCaptures(partner.id);

  await bootAuthed(page, partner);

  // Open Quick Capture from the top bar.
  await page.locator("header").getByRole("button", { name: "Quick Capture" }).click();
  const dialog = page.getByRole("dialog");
  await expect(dialog).toBeVisible();
  await expect(dialog.getByRole("heading", { name: "Quick Capture" })).toBeVisible();

  // Channel MANUAL — selected explicitly so the journey never depends on the
  // partner's saved default-capture-channel preference.
  await dialog.getByRole("combobox").click();
  await page.getByRole("option", { name: "Manual", exact: true }).click();

  // Sender (first free-text input in the dialog) + content.
  await dialog.locator("input").first().fill(SENDER);
  await dialog.locator("#capture-content").fill(CONTENT);
  await dialog.getByRole("button", { name: "Create", exact: true }).click();

  // The dialog closes on success — no error toast, no stuck form.
  await expect(dialog).toBeHidden();

  // The Inbox shows the new row. The row's accessible name is built by the
  // app as: "Open capture from {sender} via {channel}".
  await openView(page, "Inbox");
  const row = page
    .locator("main")
    .getByRole("button", { name: `Open capture from ${SENDER} via Manual` });
  await expect(row).toBeVisible();
  await expect(page.locator("main").getByText(CONTENT).first()).toBeVisible();

  // Status badge: a pipeline state (New | Processing; Processed only if the
  // AI already finished — the test never waits for it).
  await expect(
    row.getByText(/^(New|Processing|Processed)$/, { exact: true }),
    "capture row is not in a pipeline state"
  ).toBeVisible();

  // Clean up through the API: find the created row(s) and DELETE them.
  const d = await apiJson<{ items: Array<{ id: string; senderName: string; content: string }> }>(
    "/api/inbox?limit=100",
    asOwner
  );
  const mine = d.items.filter((i) => i.senderName === SENDER && i.content === CONTENT);
  expect(mine.length).toBeGreaterThanOrEqual(1);
  for (const item of mine) {
    const res = await apiJson(`/api/inbox/${item.id}`, { method: "DELETE", ...asOwner });
    expect(res).toBeTruthy();
  }

  // The deletion is gone from the UI (reload: the persisted view re-opens
  // Inbox with fresh data — deterministic, no SSE timing assumptions).
  await page.reload();
  await openView(page, "Inbox");
  await expect(page.locator("main").getByText(SENDER)).toHaveCount(0);
  await expect(page.locator("main").getByText(CONTENT)).toHaveCount(0);

  // Zero residue + zero console errors across the whole journey.
  const remaining = await deletePWCaptures(partner.id);
  expect(remaining).toBe(0);
  const errors = consoleCapture.errors();
  expect(errors, `console errors during the capture journey:\n${errors.join("\n")}`).toEqual([]);
});
