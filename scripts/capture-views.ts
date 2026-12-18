/**
 * NEXORA — screenshot + console sweep for UI verification.
 *
 * Run:          bun scripts/capture-views.ts [--base URL] [--out DIR] [--partner N]
 *                              [--views inbox,network] [--sizes desktop,mobile]
 * Overridables: E2E_BASE (default http://localhost:3000)
 *               NEXORA_ACCESS_CODE (default "nexora" — dev partner access code)
 *
 * Signs in ONCE through the API (one POST /api/session — the sign-in budget is
 * 10 attempts / 5 min / IP) and boots the app with that token, so the sweep
 * spends no sign-in budget per shot. For every view × language × theme ×
 * viewport it writes a screenshot under --out (default qa-screenshots/views,
 * git-ignored) and reports:
 *   - console errors + uncaught page errors (dev-only noise filtered)
 *   - horizontal overflow at the viewport width
 * Exit code 1 when either is found. READ-ONLY against app data.
 */
import { mkdirSync } from "node:fs";
import path from "node:path";
import { chromium, type Browser, type Page } from "@playwright/test";

const argv = process.argv;
const opt = (name: string, fallback: string): string => {
  const i = argv.indexOf(`--${name}`);
  return i > -1 && argv[i + 1] && !argv[i + 1].startsWith("--") ? argv[i + 1] : fallback;
};

const BASE = opt("base", process.env.E2E_BASE ?? "http://localhost:3000").replace(/\/+$/, "");
const OUT = path.resolve(opt("out", "qa-screenshots/views"));
const PARTNER = Number(opt("partner", "0"));
const ONLY = new Set(opt("views", "").split(",").filter(Boolean));
const SIZES = {
  desktop: { width: 1440, height: 900 },
  mobile: { width: 390, height: 844 },
} as const;
const onlySizes = opt("sizes", "desktop,mobile").split(",") as Array<keyof typeof SIZES>;
const ACCESS_CODE = process.env.NEXORA_ACCESS_CODE ?? "nexora";

/** The 9 app views: key → sidebar label (= the view <main> aria-label) per language. Mirrors NAV_GROUPS. */
const VIEWS = [
  { key: "command", label: { en: "Command Center", ar: "مركز القيادة" } },
  { key: "inbox", label: { en: "Inbox", ar: "صندوق الوارد" } },
  { key: "opportunities", label: { en: "Opportunities", ar: "الفرص" } },
  { key: "deals", label: { en: "Deals", ar: "الصفقات" } },
  { key: "actions", label: { en: "Follow-ups", ar: "المتابعات" } },
  { key: "network", label: { en: "People", ar: "الأشخاص" } },
  { key: "channels", label: { en: "Channels", ar: "القنوات" } },
  { key: "ai", label: { en: "Nexora AI", ar: "نيكسورا الذكي" } },
  { key: "settings", label: { en: "Settings", ar: "الإعدادات" } },
];

/** Benign dev-mode console noise — same list as tests/browser/helpers.ts. */
const BENIGN_CONSOLE: RegExp[] = [
  /^Download the React DevTools/i,
  /\[next-dev-tools\]/i,
  /next\.js.*telemetry/i,
  /favicon\.ico/i,
];

const LANGS = ["en", "ar"] as const;
const THEMES = ["light", "dark"] as const;
type Lang = (typeof LANGS)[number];
type Theme = (typeof THEMES)[number];

const started = Date.now();
let shots = 0;
const failures: string[] = [];

async function signIn(): Promise<string> {
  const roster = (await (await fetch(`${BASE}/api/session`)).json()) as {
    partners?: Array<{ id: string }>;
  };
  const partner = roster.partners?.[PARTNER];
  if (!partner) throw new Error(`No partner #${PARTNER} on the ${BASE} roster`);
  const res = await fetch(`${BASE}/api/session`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ userId: partner.id, code: ACCESS_CODE }),
  });
  if (!res.ok) throw new Error(`Sign-in failed: HTTP ${res.status} ${await res.text()}`);
  const { token } = (await res.json()) as { token?: string };
  if (!token) throw new Error("POST /api/session returned no token");
  return token;
}

async function capture(page: Page, name: string, errors: string[]): Promise<void> {
  const overflow = await page.evaluate(
    () => document.documentElement.scrollWidth - document.documentElement.clientWidth
  );
  shots += 1;
  if (overflow > 1) failures.push(`${name}: horizontal overflow ${overflow}px`);
  const dir = path.dirname(name);
  const label = `${path.basename(dir)}/${path.basename(name)}`;
  await page.screenshot({ path: name });
  console.log(`${overflow > 1 ? "OVERFLOW" : "ok      "}  ${label}${overflow > 1 ? ` (+${overflow}px)` : ""}`);
  for (const err of errors.splice(0)) {
    failures.push(`${label}: ${err}`);
    console.log(`CONSOLE  ${label}: ${err}`);
  }
}

/** Bundled Chromium when installed, else an installed system browser — a cold
 *  machine may have Edge/Chrome but no `playwright install` download. */
async function launchBrowser(): Promise<Browser> {
  const attempts: Array<Parameters<typeof chromium.launch>[0]> = [
    {},
    { channel: "chrome" },
    { channel: "msedge" },
  ];
  for (const options of attempts) {
    try {
      return await chromium.launch(options);
    } catch {
      // try the next browser; the last launch below surfaces the real error
    }
  }
  return chromium.launch();
}

async function main(): Promise<void> {
  const token = await signIn();
  const browser = await launchBrowser();

  for (const lang of LANGS) {
    for (const theme of THEMES) {
      const context = await browser.newContext({ viewport: SIZES.desktop, locale: "en-US" });
      // Cookie + the app's own localStorage token key (src/lib/api-client.ts),
      // shared language key (src/lib/store.ts) and the next-themes key.
      await context.addCookies([
        { name: "nexora_uid", value: token, url: BASE, httpOnly: true, sameSite: "Lax" },
      ]);
      await context.addInitScript(
        (init: { lang: string; theme: string; token: string }) => {
          localStorage.setItem("nexora-lang", init.lang);
          localStorage.setItem("theme", init.theme);
          localStorage.setItem("nexora_session_token", init.token);
        },
        { lang, theme, token }
      );
      const page = await context.newPage();
      const errors: string[] = [];
      page.on("console", (msg) => {
        if (msg.type() === "error") errors.push(`console.error: ${msg.text()}`);
      });
      page.on("pageerror", (err) => errors.push(`pageerror: ${err.message}`));
      const realErrors = (): string[] => errors.filter((line) => !BENIGN_CONSOLE.some((re) => re.test(line)));

      const dir = path.join(OUT, `${lang}-${theme}`);
      mkdirSync(dir, { recursive: true });

      if (ONLY.size === 0) {
        await page.goto(`${BASE}/`, { waitUntil: "load", timeout: 120_000 });
        await page.waitForTimeout(1500); // marketing entrance reveals
        for (const size of onlySizes) {
          await page.setViewportSize(SIZES[size]);
          await page.waitForTimeout(500);
          await capture(page, path.join(dir, `${size}-marketing.png`), realErrors());
        }
      }

      await page.setViewportSize(SIZES.desktop);
      await page.goto(`${BASE}/app`, { waitUntil: "load", timeout: 120_000 });
      await page.locator("main[aria-label]").first().waitFor({ timeout: 120_000 });
      for (const view of VIEWS) {
        if (ONLY.size > 0 && !ONLY.has(view.key)) continue;
        const label = view.label[lang as Lang];
        // The sidebar is desktop-only: switch the view there, then resize.
        await page.setViewportSize(SIZES.desktop);
        await page
          .locator('[data-testid="sidebar"]')
          .getByRole("button", { name: label, exact: true })
          .click();
        await page.locator(`main[aria-label="${label}"]`).waitFor();
        await page.waitForTimeout(900); // data + skeletons (SSE keeps the network busy, so no networkidle)
        for (const size of onlySizes) {
          await page.setViewportSize(SIZES[size]);
          await page.waitForTimeout(400);
          await capture(page, path.join(dir, `${size}-${view.key}.png`), realErrors());
        }
      }
      await context.close();
      // Drain errors raised after the last capture (e.g. on unmount).
      failures.push(...realErrors().map((e) => `${lang}-${theme} (teardown): ${e}`));
    }
  }
  await browser.close();

  console.log(`\n${shots} shots in ${((Date.now() - started) / 1000).toFixed(0)}s → ${OUT}`);
  if (failures.length > 0) {
    console.log(`\n${failures.length} problem(s):`);
    for (const failure of failures) console.log(`  - ${failure}`);
    process.exit(1);
  }
  console.log("Clean: zero console errors, zero horizontal overflow.");
}

main().catch((error: unknown) => {
  console.error(error instanceof Error ? error.message : error);
  process.exit(1);
});
