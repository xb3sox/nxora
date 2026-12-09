/**
 * Browser E2E helpers — shared by the Playwright journeys under tests/browser.
 *
 * Target: the LIVE dev server (baseURL, default http://localhost:3000) with
 * its live seeded DB. Every record these journeys create is prefixed "PW-"
 * and removed by the journeys themselves (and by scripts/e2e-cleanup.ts as
 * a belt-and-braces sweep).
 *
 * Sign-in budget (HARD product constraint): POST /api/session is rate limited
 * to 10 attempts / 5 min / IP, PERSISTENT in the DB and shared with the live
 * product and the vitest API suites. Therefore:
 *  - `signIn(page)` drives the real UI gate — used ONLY where the journey IS
 *    the sign-in (sign-in.spec: wrong code + correct code = 2 POSTs/run).
 *  - `bootAuthed(page)` builds a FRESH storage state per test from an
 *    API-issued token (signed in once per process, memoized + disk-cached in
 *    tests/e2e/.session-cache.json — the SAME cache the vitest API suites
 *    use, so both suites share one budget). Each test still gets a fresh,
 *    isolated browser context — nothing is shared between tests. Shell
 *    journeys run as the SECOND partner (journeyPartner) to split the
 *    per-user authenticated-request budget (300/min — requireUser).
 *  - `api()` (setup/cleanup fetches) rides the same memoized token via the
 *    x-nexora-session header; as a non-browser caller it passes the CSRF
 *    origin guard (src/lib/session.ts assertSameOrigin).
 */
import { readFileSync, renameSync, writeFileSync } from "node:fs";
import path from "node:path";
import { expect, type Page } from "@playwright/test";

export const BASE = process.env.E2E_BASE ?? "http://localhost:3000";
/** Dev access code for POST /api/session (verified against the live gate). */
const ACCESS_CODE = "nexora";
const SESSION_HEADER = "x-nexora-session";
/** Cookie name — see SESSION_COOKIE in src/lib/session.ts. */
const SESSION_COOKIE = "nexora_uid";
/** localStorage token key the app itself uses — src/lib/api-client.ts. */
const TOKEN_STORAGE_KEY = "nexora_session_token";
/** Shared with the vitest API suites (D40) — one sign-in budget for both. */
const CACHE_FILE = path.join(__dirname, "..", "e2e", ".session-cache.json");

export interface Partner {
  id: string;
  name: string;
  nameAr?: string | null;
  title?: string | null;
  [k: string]: unknown;
}

/* ---------------------------------------------------------------------------
 * Server / roster
 * ------------------------------------------------------------------------- */

/** Fail fast with a clear message when the dev server is not reachable. */
export async function requireServer(): Promise<void> {
  try {
    const res = await fetch(`${BASE}/api/health`);
    if (!res.ok) throw new Error(`health check returned HTTP ${res.status}`);
  } catch (e) {
    throw new Error(
      `Browser E2E target not reachable at ${BASE} (set E2E_BASE to override). ` +
        `Cause: ${e instanceof Error ? e.message : String(e)}`
    );
  }
}

let rosterCache: Partner[] | null = null;

/** Partner roster from the anonymous GET /api/session (memoized per run). */
export async function roster(): Promise<Partner[]> {
  if (rosterCache) return rosterCache;
  await requireServer();
  const res = await fetch(`${BASE}/api/session`);
  if (!res.ok) throw new Error(`GET /api/session failed: HTTP ${res.status}`);
  const data = (await res.json()) as { partners: Partner[] };
  if (!Array.isArray(data.partners) || data.partners.length === 0) {
    throw new Error("No partner profiles on the gate roster — cannot sign in");
  }
  rosterCache = data.partners;
  return rosterCache;
}

/**
 * The partner every journey signs in as: the first gate row (the app's own
 * fallback when no row is explicitly selected — see SignInGate).
 */
export async function primaryPartner(): Promise<Partner> {
  const partners = await roster();
  return partners[0];
}

/**
 * The partner the shell-booted journeys run as: the SECOND gate row when one
 * exists. Splitting users keeps the journeys far below the per-user
 * authenticated-request budget (300/min — requireUser) even when the whole
 * suite runs twice back-to-back; the UI sign-in journeys stay on the primary
 * partner (the gate's own default).
 */
export async function journeyPartner(): Promise<Partner> {
  const partners = await roster();
  return partners[1] ?? partners[0];
}

/* ---------------------------------------------------------------------------
 * API session (memoized + disk-cached, shared with the vitest API suites)
 * ------------------------------------------------------------------------- */

const tokenMemo = new Map<string, string>();

function readCache(): Record<string, string> {
  try {
    return JSON.parse(readFileSync(CACHE_FILE, "utf8")) as Record<string, string>;
  } catch {
    return {};
  }
}

function writeCache(map: Record<string, string>): void {
  try {
    // Atomic write (tmp + rename) — the vitest suites may write concurrently.
    const tmp = `${CACHE_FILE}.${process.pid}.tmp`;
    writeFileSync(tmp, JSON.stringify(map));
    renameSync(tmp, CACHE_FILE);
  } catch {
    /* best-effort cache only */
  }
}

/** A cached token is valid only if GET /api/session still resolves this user. */
async function tokenWorks(token: string, userId: string): Promise<boolean> {
  try {
    const res = await fetch(`${BASE}/api/session`, { headers: { [SESSION_HEADER]: token } });
    if (!res.ok) return false;
    const data = (await res.json()) as { user?: { id?: string } | null };
    return data.user?.id === userId;
  } catch {
    return false;
  }
}

/** API session token for a partner — at most one POST per partner per process. */
export async function apiToken(userId?: string): Promise<string> {
  const id = userId ?? (await journeyPartner()).id;
  const memo = tokenMemo.get(id);
  if (memo) return memo;
  const cached = readCache()[id];
  if (cached && (await tokenWorks(cached, id))) {
    tokenMemo.set(id, cached);
    return cached;
  }
  const res = await fetch(`${BASE}/api/session`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ userId: id, code: ACCESS_CODE }),
  });
  if (!res.ok) {
    throw new Error(`POST /api/session failed for ${id}: HTTP ${res.status} ${await res.text()}`);
  }
  const data = (await res.json()) as { token?: string };
  if (!data.token) throw new Error("POST /api/session response is missing a token");
  tokenMemo.set(id, data.token);
  writeCache({ ...readCache(), [id]: data.token });
  return data.token;
}

export interface ApiOptions {
  method?: string;
  body?: unknown;
  /** Partner user id; defaults to the journeys' partner. */
  userId?: string;
}

/**
 * API fetch for setup/cleanup. Global fetch WITHOUT Origin/Referer headers —
 * a non-browser caller per the CSRF origin guard. Session rides the
 * x-nexora-session header (the API resolves cookie OR header).
 */
export async function api(pathname: string, opts: ApiOptions = {}): Promise<Response> {
  const token = await apiToken(opts.userId ?? (await journeyPartner()).id);
  const headers: Record<string, string> = {
    accept: "application/json",
    [SESSION_HEADER]: token,
  };
  const hasBody = opts.body !== undefined;
  if (hasBody) headers["content-type"] = "application/json";
  return fetch(`${BASE}${pathname}`, {
    method: opts.method ?? "GET",
    headers,
    body: hasBody ? JSON.stringify(opts.body) : undefined,
  });
}

/** API fetch + JSON parse with a status assertion. */
export async function apiJson<T = Record<string, unknown>>(
  pathname: string,
  opts: ApiOptions = {}
): Promise<T> {
  const res = await api(pathname, opts);
  if (!res.ok) {
    throw new Error(`${opts.method ?? "GET"} ${pathname} failed: HTTP ${res.status} ${await res.text()}`);
  }
  return (await res.json()) as T;
}

/* ---------------------------------------------------------------------------
 * UI sign-in — the real gate
 * ------------------------------------------------------------------------- */

/** The app shell's sidebar (data-testid in src/components/nexora/app-shell.tsx). */
export const SIDEBAR = `[data-testid="sidebar"]`;

/**
 * Wait for the signed-in app shell. Viewport-independent: on <md widths the
 * sidebar is hidden (md:flex) and the mobile nav takes over, so the shell
 * signal is the view <main aria-label> — the sign-in gate's own <main>
 * landmark (#52) carries no aria-label, so it never satisfies this.
 */
export async function expectShell(page: Page): Promise<void> {
  await expect(page.locator("main[aria-label]")).toBeVisible();
  await expect(page.locator("main")).toHaveAttribute("aria-label", /\S+/);
}

/**
 * Sign in through the REAL UI gate: pick the first partner row, type the dev
 * access code, click "Sign in as <partner>", wait for the app shell. Consumes one
 * POST /api/session attempt from the shared 10/5min/IP budget — prefer
 * bootAuthed() for journeys that don't exercise the gate itself.
 */
export async function signIn(page: Page): Promise<void> {
  const partner = await primaryPartner();
  await page.goto("/app");
  // Gate: roster cards + access-code form.
  await expect(page.getByText("Sign in as a partner")).toBeVisible();
  await page.getByRole("button").filter({ hasText: partner.name }).first().click();
  await page.locator("#access-code").fill(ACCESS_CODE);
  // #52 — the submit button names the selected partner.
  await page.getByRole("button", { name: `Sign in as ${partner.name}`, exact: true }).click();
  await expectShell(page);
}

/**
 * Boot the app signed in WITHOUT spending sign-in budget: inject a FRESH
 * storage state (session cookie + the app's own localStorage token key) built
 * from the memoized API token, then load /app. Every call constructs new
 * state for the test's own fresh browser context — no state is shared
 * between tests (each context is isolated; the token is read-only).
 * Defaults to journeyPartner(); pass an override to spread the per-user API
 * budget across partners on double runs.
 */
export async function bootAuthed(page: Page, partner?: Partner): Promise<void> {
  const who = partner ?? (await journeyPartner());
  const token = await apiToken(who.id);
  await page.context().addCookies([
    {
      name: SESSION_COOKIE,
      value: token,
      url: BASE,
      httpOnly: true,
      sameSite: "Lax",
    },
  ]);
  await page.addInitScript(
    (init: { key: string; value: string }) => {
      try {
        window.localStorage.setItem(init.key, init.value);
      } catch {
        /* storage unavailable — cookie transport still applies */
      }
    },
    { key: TOKEN_STORAGE_KEY, value: token }
  );
  await page.goto("/app");
  await expectShell(page);
}

/* ---------------------------------------------------------------------------
 * Console error capture
 * ------------------------------------------------------------------------- */

/**
 * Benign dev-mode console noise (NEVER app errors):
 *  - "Download the React DevTools…" banner (dev builds).
 *  - Next.js dev tools indicator chatter.
 *  - /favicon.ico 404 resource message (no favicon ships with the app).
 */
const BENIGN_CONSOLE: RegExp[] = [
  /^Download the React DevTools/i,
  /\[next-dev-tools\]/i,
  /next\.js.*telemetry/i,
  /favicon\.ico/i,
];

export interface ConsoleCapture {
  /** console.error messages + pageerrors, benign dev noise filtered out. */
  errors(): string[];
  /** Everything captured (for debugging a failing zero-errors assertion). */
  raw(): string[];
}

/**
 * Collect console errors (type "error") and pageerrors from this point on.
 * Attach BEFORE navigating to catch early errors.
 */
export function collectConsoleErrors(page: Page): ConsoleCapture {
  const raw: string[] = [];
  page.on("console", (msg) => {
    if (msg.type() === "error") raw.push(`console.error: ${msg.text()}`);
  });
  page.on("pageerror", (err) => {
    raw.push(`pageerror: ${err.message}`);
  });
  return {
    errors: () => raw.filter((line) => !BENIGN_CONSOLE.some((re) => re.test(line))),
    raw: () => [...raw],
  };
}

/* ---------------------------------------------------------------------------
 * Views
 * ------------------------------------------------------------------------- */

/** The 9 sidebar views: key → accessible label (en/ar). Mirrors NAV_GROUPS. */
export const VIEWS: Array<{ key: string; en: string; ar: string }> = [
  { key: "command", en: "Command Center", ar: "مركز القيادة" },
  { key: "inbox", en: "Inbox", ar: "صندوق الوارد" },
  { key: "opportunities", en: "Opportunities", ar: "الفرص" },
  { key: "deals", en: "Deals", ar: "الصفقات" },
  { key: "actions", en: "Follow-ups", ar: "المتابعات" },
  { key: "network", en: "People", ar: "الأشخاص" },
  { key: "channels", en: "Channels", ar: "القنوات" },
  { key: "ai", en: "Nexora AI", ar: "نيكسورا الذكي" },
  { key: "settings", en: "Settings", ar: "الإعدادات" },
];

/** Click a sidebar nav item (by accessible label) and wait for the view. */
export async function openView(page: Page, label: string): Promise<void> {
  await page.locator(SIDEBAR).getByRole("button", { name: label, exact: true }).click();
  await expect(page.locator("main")).toHaveAttribute("aria-label", label);
}

/*
 * PW- record cleanup (public DELETE routes; tolerant of already-gone rows).
 * All sweeps accept the owning partner's id (records are owner-scoped).
 */

interface InboxList {
  items: Array<{ id: string; senderName: string; content: string }>;
}

/** Delete every PW- inbox capture created by these journeys. */
export async function deletePWCaptures(userId?: string): Promise<number> {
  const d = await apiJson<InboxList>("/api/inbox?limit=100", { userId });
  const rows = (d.items ?? []).filter(
    (i) => i.senderName.startsWith("PW-") || i.content.startsWith("PW-")
  );
  for (const row of rows) {
    const res = await api(`/api/inbox/${row.id}`, { method: "DELETE", userId });
    if (!res.ok && res.status !== 404) {
      throw new Error(`DELETE /api/inbox/${row.id} failed: HTTP ${res.status}`);
    }
  }
  return rows.length;
}

interface OppList {
  opportunities: Array<{ id: string; title: string }>;
}

/** Delete every PW- opportunity (owner-scoped). */
export async function deletePWOpportunities(userId?: string): Promise<number> {
  const d = await apiJson<OppList>("/api/opportunities", { userId });
  const rows = (d.opportunities ?? []).filter((o) => o.title.startsWith("PW-"));
  for (const row of rows) {
    const res = await api(`/api/opportunities/${row.id}`, { method: "DELETE", userId });
    if (!res.ok && res.status !== 404) {
      throw new Error(`DELETE /api/opportunities/${row.id} failed: HTTP ${res.status}`);
    }
  }
  return rows.length;
}

interface TaskList {
  tasks: Array<{ id: string; title: string }>;
}

/** Delete every PW- task (assignee/creator-scoped). */
export async function deletePWTasks(userId?: string): Promise<number> {
  const d = await apiJson<TaskList>("/api/tasks", { userId });
  const rows = (d.tasks ?? []).filter((t) => t.title.startsWith("PW-"));
  for (const row of rows) {
    const res = await api(`/api/tasks/${row.id}`, { method: "DELETE", userId });
    if (!res.ok && res.status !== 404) {
      throw new Error(`DELETE /api/tasks/${row.id} failed: HTTP ${res.status}`);
    }
  }
  return rows.length;
}
