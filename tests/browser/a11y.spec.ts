import { createRequire } from "node:module";
import { readFileSync } from "node:fs";
import { test, expect, type Page } from "@playwright/test";
import { bootAuthed, requireServer, SIDEBAR, VIEWS } from "./helpers";

/**
 * Accessibility gate (#26) — axe-core (wcag2a, wcag2aa, wcag21aa) on the
 * sign-in gate and all 9 views, in English AND Arabic. Any SERIOUS or
 * CRITICAL violation fails the run; moderate/minor ones are printed only.
 *
 * axe-core is injected from node_modules as a plain script (no wrapper
 * package). It is currently present through eslint-plugin-jsx-a11y; pinning
 * it as a direct devDependency is an open owner decision (D57).
 */

test.beforeAll(requireServer);

const require_ = createRequire(__filename);
const AXE_SOURCE = readFileSync(require_.resolve("axe-core/axe.min.js"), "utf8");
const BLOCKING = new Set(["serious", "critical"]);

interface AxeNode { target: string[]; failureSummary?: string }
interface AxeViolation { id: string; impact: string | null; help: string; nodes: AxeNode[] }

async function axe(page: Page, label: string): Promise<string[]> {
  // Entrance fades would be measured mid-flight (partial opacity reads as
  // low contrast): wait for every finite animation to end first.
  await page.evaluate(() =>
    Promise.all(
      document
        .getAnimations()
        .filter((a) => a.effect?.getTiming().iterations !== Infinity)
        .map((a) => a.finished.catch(() => undefined))
    )
  );
  if (!(await page.evaluate(() => "axe" in window))) await page.addScriptTag({ content: AXE_SOURCE });
  const violations = await page.evaluate(async () => {
    const w = window as unknown as {
      axe: { run: (ctx: Document, opts: unknown) => Promise<{ violations: AxeViolation[] }> };
    };
    const res = await w.axe.run(document, {
      runOnly: { type: "tag", values: ["wcag2a", "wcag2aa", "wcag21aa"] },
      resultTypes: ["violations"],
    });
    return res.violations.map((v) => ({
      id: v.id,
      impact: v.impact,
      help: v.help,
      nodes: v.nodes.slice(0, 5).map((n) => ({ target: n.target, failureSummary: n.failureSummary })),
    }));
  });
  const lines: string[] = [];
  for (const v of violations) {
    const line = `[${label}] ${v.impact} ${v.id}: ${v.help} — ${v.nodes.map((n) => n.target.join(" ")).join(" | ")}`;
    if (v.impact && BLOCKING.has(v.impact)) lines.push(line);
    else console.log(`(non-blocking) ${line}`);
  }
  return lines;
}

/** Let async view data land (skeletons → content) before scanning. */
async function settle(page: Page): Promise<void> {
  await expect(page.locator("main h1")).toBeVisible();
  await expect
    .poll(async () => (await page.locator("main").innerText()).replace(/\s+/g, " ").trim().length)
    .toBeGreaterThan(20);
  await expect(page.locator('[data-slot="skeleton"], .animate-pulse')).toHaveCount(0, { timeout: 15_000 }).catch(() => {});
}

for (const lang of ["en", "ar"] as const) {
  test(`sign-in gate has no serious/critical axe violations (${lang})`, async ({ page }) => {
    await page.emulateMedia({ reducedMotion: "reduce" });
    await page.addInitScript((l) => {
      try {
        window.localStorage.setItem("nexora-lang", l);
      } catch {
        /* storage unavailable */
      }
    }, lang);
    await page.goto("/app");
    await expect(page.locator("#access-code")).toBeVisible();
    await expect(page.locator("html")).toHaveAttribute("lang", lang);
    const blocking = await axe(page, `sign-in/${lang}`);
    expect(blocking, blocking.join("\n")).toEqual([]);
  });

  test(`all 9 views have no serious/critical axe violations (${lang})`, async ({ page }) => {
    test.setTimeout(120_000);
    await page.emulateMedia({ reducedMotion: "reduce" });
    await bootAuthed(page);
    if (lang === "ar") {
      await page.locator("header").getByRole("button", { name: "Profile" }).click();
      await page.getByRole("menuitem", { name: "العربية" }).click();
      await expect(page.locator("html")).toHaveAttribute("lang", "ar");
    }
    const blocking: string[] = [];
    for (const view of VIEWS) {
      const name = view[lang];
      await page.locator(SIDEBAR).getByRole("button", { name, exact: true }).click();
      await expect(page.locator("main")).toHaveAttribute("aria-label", name);
      await settle(page);
      blocking.push(...(await axe(page, `${view.key}/${lang}`)));
    }
    expect(blocking, blocking.join("\n")).toEqual([]);
  });
}
