import { test, expect } from "@playwright/test";
import {
  apiJson,
  bootAuthed,
  collectConsoleErrors,
  deletePWOpportunities,
  deletePWTasks,
  openView,
  primaryPartner,
  requireServer,
} from "./helpers";

/**
 * Journey 5 — API setup, UI verify, API cleanup.
 * Create an opportunity (POST /api/opportunities — payload shape mirrors the
 * vitest API suites in tests/e2e) and a task (POST /api/tasks), watch both
 * surface in their views (Opportunities / Follow-ups), then DELETE both via
 * the API and watch them leave the UI. Zero PW- residue.
 *
 * Runs as the PRIMARY partner (the UI-gate default) to spread the per-user
 * authenticated-request budget across both partners on double runs.
 */

test.beforeAll(requireServer);

const OPP_TITLE = "PW- Opp Journey";
const TASK_TITLE = "PW- Task";

test("API-created opportunity and task surface in the UI, then disappear after cleanup", async ({
  page,
}) => {
  const consoleCapture = collectConsoleErrors(page);
  const partner = await primaryPartner();
  const asOwner = { userId: partner.id };

  // Sweep any PW- leftovers from an interrupted prior run, so the journey
  // starts from a clean, deterministic state (single row per assertion).
  await deletePWOpportunities(partner.id);
  await deletePWTasks(partner.id);

  // --- API setup -----------------------------------------------------------
  const oppRes = await apiJson<{ opportunity: { id: string; title: string } }>(
    "/api/opportunities",
    {
      method: "POST",
      ...asOwner,
      body: {
        title: OPP_TITLE,
        category: "BUYER",
        budget: "5000",
        currency: "SAR",
        location: "Riyadh",
        visibility: "PRIVATE",
      },
    }
  );
  expect(oppRes.opportunity.title).toBe(OPP_TITLE);

  const taskRes = await apiJson<{ task: { id: string; title: string } }>("/api/tasks", {
    method: "POST",
    ...asOwner,
    body: { title: TASK_TITLE, priority: "MEDIUM" },
  });
  expect(taskRes.task.title).toBe(TASK_TITLE);

  // --- UI verify -----------------------------------------------------------
  await bootAuthed(page, partner);

  await openView(page, "Opportunities");
  await expect(page.locator("main").getByText(OPP_TITLE, { exact: true })).toBeVisible();

  await openView(page, "Follow-ups");
  await expect(page.locator("main").getByText(TASK_TITLE, { exact: true })).toBeVisible();

  // --- API cleanup ---------------------------------------------------------
  await apiJson(`/api/opportunities/${oppRes.opportunity.id}`, { method: "DELETE", ...asOwner });
  await apiJson(`/api/tasks/${taskRes.task.id}`, { method: "DELETE", ...asOwner });

  // --- UI verifies the records are gone -------------------------------------
  // Reload for a fresh, deterministic read (the persisted view re-opens the
  // Follow-ups view; then sweep both views).
  await page.reload();
  await openView(page, "Follow-ups");
  await expect(page.locator("main").getByText(TASK_TITLE, { exact: true })).toHaveCount(0);

  await openView(page, "Opportunities");
  await expect(page.locator("main").getByText(OPP_TITLE, { exact: true })).toHaveCount(0);

  // Zero residue + zero console errors across the journey.
  expect(await deletePWOpportunities(partner.id)).toBe(0);
  expect(await deletePWTasks(partner.id)).toBe(0);
  const errors = consoleCapture.errors();
  expect(errors, `console errors during the data journey:\n${errors.join("\n")}`).toEqual([]);
});
