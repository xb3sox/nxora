/**
 * E2E API test helpers — shared by privacy.test.ts, deal-flow.test.ts and
 * friends.
 *
 * Targets the LIVE dev server (E2E_BASE env, default http://localhost:3000).
 * Session transport: the token returned by POST /api/session, sent via the
 * `x-nexora-session` header (the API resolves cookie OR header).
 *
 * D45: mutating calls also echo the session-bound CSRF token (`x-csrf-token`,
 * learned from GET /api/session) — the same contract as the browser client
 * (src/lib/api-client.ts). The server exempts header-bearer transport, so
 * this is contract exercise, not a hard requirement for these suites.
 *
 * Sign-in is rate limited (10 attempts / 5 min / IP), so each partner signs in
 * ONCE per run and the token is cached on disk (tests/e2e/.session-cache.json)
 * for reuse across runs. A cached token is cheaply revalidated via
 * GET /api/session (that route never consumes the authenticated-request
 * budget); only a dead cache forces a fresh sign-in.
 *
 * Every record created by these suites is prefixed "E2E-" (see unique()) so it
 * is identifiable and distinguishable from seed data, and is removed in
 * afterAll through the public DELETE routes (dependency order:
 * deals -> opportunities -> contacts).
 */
import { readFileSync, renameSync, writeFileSync } from "node:fs";
import path from "node:path";

export const BASE = process.env.E2E_BASE ?? "http://localhost:3000";

/** Seeded partners (read-only fixtures — never modified by these suites). */
export const IBRAHEM = "cmwicuxgy0000smf997595q6l";
export const BASEM = "cmwicuxh00001smf9elrgbblr";

/** Dev access code for POST /api/session. */
const ACCESS_CODE = "nexora";
const SESSION_HEADER = "x-nexora-session";
const CSRF_HEADER = "x-csrf-token";
/** Session cookie name (src/lib/session.ts SESSION_COOKIE) for cookie-transport tests. */
export const SESSION_COOKIE_NAME = "nexora_uid";
const CACHE_FILE = path.join(__dirname, ".session-cache.json");

const tokens = new Map<string, string>();
/** D45 CSRF token per session token (in-memory, fetched once per token). */
const csrfs = new Map<string, string>();

/** Fail fast with a clear message when the dev server is not reachable. */
export async function requireServer(): Promise<void> {
  try {
    const res = await fetch(`${BASE}/api/health`);
    if (!res.ok) throw new Error(`health check returned HTTP ${res.status}`);
  } catch (e) {
    throw new Error(
      `E2E target not reachable at ${BASE} (set E2E_BASE to override). ` +
        `Cause: ${e instanceof Error ? e.message : String(e)}`
    );
  }
}

function readCache(): Record<string, string> {
  try {
    return JSON.parse(readFileSync(CACHE_FILE, "utf8")) as Record<string, string>;
  } catch {
    return {};
  }
}

function writeCache(map: Record<string, string>): void {
  try {
    // Atomic write (tmp + rename) — test files run in parallel workers.
    const tmp = `${CACHE_FILE}.${process.pid}.tmp`;
    writeFileSync(tmp, JSON.stringify(map));
    renameSync(tmp, CACHE_FILE);
  } catch {
    // Best-effort cache only; a failed write costs one extra sign-in next run.
  }
}

/** GET /api/session as this token — resolves the user id and adopts the D45
 * csrfToken the response body carries. Null when the call fails. */
async function probeSession(
  token: string
): Promise<{ userId?: string; csrf?: string } | null> {
  try {
    const res = await fetch(`${BASE}/api/session`, { headers: { [SESSION_HEADER]: token } });
    if (!res.ok) return null;
    const data = (await res.json()) as {
      user?: { id?: string } | null;
      csrfToken?: string | null;
    };
    if (data.csrfToken) csrfs.set(token, data.csrfToken);
    return { userId: data.user?.id, csrf: data.csrfToken ?? undefined };
  } catch {
    return null;
  }
}

/** A cached token is valid only if GET /api/session still resolves this user. */
async function tokenWorks(token: string, userId: string): Promise<boolean> {
  const probe = await probeSession(token);
  return probe?.userId === userId;
}

/**
 * Sign in as a partner and return the session token. Signs in at most once per
 * partner per process (memoized); prefers a validated disk-cached token to
 * stay far below the 10/5min/IP sign-in rate limit.
 */
export async function signAs(userId: string): Promise<string> {
  const memo = tokens.get(userId);
  if (memo) return memo;
  const cached = readCache()[userId];
  if (cached && (await tokenWorks(cached, userId))) {
    tokens.set(userId, cached);
    return cached;
  }
  const res = await fetch(`${BASE}/api/session`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ userId, code: ACCESS_CODE }),
  });
  if (!res.ok) {
    throw new Error(
      `POST /api/session failed for ${userId}: HTTP ${res.status} ${await res.text()}`
    );
  }
  const data = (await res.json()) as { token?: string; csrfToken?: string };
  if (!data.token) throw new Error("POST /api/session response is missing a token");
  tokens.set(userId, data.token);
  if (data.csrfToken) csrfs.set(data.token, data.csrfToken);
  writeCache({ ...readCache(), [userId]: data.token });
  return data.token;
}

export interface ApiOptions {
  method?: string;
  /** JSON request body (sent as application/json). */
  body?: unknown;
  /** Partner user id — signs in (cached) and sends the session header. */
  userId?: string;
  /** Raw token override — used for forged/anonymous transport tests. */
  token?: string;
}

/**
 * API request wrapper. Uses global fetch WITHOUT Origin/Referer/Sec-Fetch-Site
 * headers, so the API's CSRF origin-guard classifies it as a non-browser
 * caller (documented behavior in src/lib/session.ts assertSameOrigin).
 */
export async function api(pathname: string, opts: ApiOptions = {}): Promise<Response> {
  const headers: Record<string, string> = { accept: "application/json" };
  const token = opts.token ?? (opts.userId ? await signAs(opts.userId) : undefined);
  if (token) headers[SESSION_HEADER] = token;
  // D45: mutations echo the session-bound CSRF token when one is known —
  // mirrors the browser client. Raw-token transport tests (forged tokens)
  // have none, which is fine: header-bearer calls are server-side exempt.
  const method = (opts.method ?? "GET").toUpperCase();
  if (token && ["POST", "PUT", "PATCH", "DELETE"].includes(method)) {
    const csrf = csrfs.get(token);
    if (csrf) headers[CSRF_HEADER] = csrf;
  }
  const hasBody = opts.body !== undefined;
  if (hasBody) headers["content-type"] = "application/json";
  return fetch(`${BASE}${pathname}`, {
    method: opts.method ?? "GET",
    headers,
    body: hasBody ? JSON.stringify(opts.body) : undefined,
  });
}

/** The D45 CSRF token bound to a session token (memoized; one GET per token). */
export async function csrfFor(token: string): Promise<string | undefined> {
  const memo = csrfs.get(token);
  if (memo) return memo;
  const probe = await probeSession(token);
  return probe?.csrf;
}

/** Parse a JSON response body. */
export async function body<T = Record<string, unknown>>(res: Response): Promise<T> {
  return (await res.json()) as T;
}

/**
 * Unique record name generator. Everything the suites create is prefixed
 * "E2E-" so it can be identified and never collides with seed data.
 */
let seq = 0;
export function unique(prefix: string): string {
  const stamp = Date.now().toString(36);
  const rand = Math.random().toString(36).slice(2, 8);
  return `E2E-${prefix}-${stamp}${(++seq).toString(36)}-${rand}`;
}

// ---------------------------------------------------------------------------
// Response shapes (only the fields the suites assert on — see the routes).
// ---------------------------------------------------------------------------

export interface ContactRecord {
  id: string;
  name: string;
  ownerId: string;
  visibility: "PRIVATE" | "SHARED" | string;
  notes?: string | null;
  [k: string]: unknown;
}

export interface OpportunityRecord {
  id: string;
  title: string;
  category: string;
  ownerId: string;
  visibility: "PRIVATE" | "SHARED" | string;
  status: string;
  budgetCents: number | null;
  currency: string;
  [k: string]: unknown;
}

export interface LedgerEntryRecord {
  id: string;
  dealId: string;
  type: string;
  amountCents: number;
  currency: string;
  note: string | null;
  actorId: string;
  [k: string]: unknown;
}

export interface DealParticipantRecord {
  id: string;
  dealId: string;
  userId: string;
  role: string;
  sharePercent: number;
  [k: string]: unknown;
}

export interface CommissionAgreementRecord {
  id: string;
  dealId: string;
  userId: string;
  percent: number;
  basis: string;
  status: string;
  [k: string]: unknown;
}

export interface DealRecord {
  id: string;
  title: string;
  ownerId: string;
  status: string;
  valueCents: number;
  currency: string;
  opportunityId: string | null;
  closedAt: string | null;
  participants: DealParticipantRecord[];
  agreements: CommissionAgreementRecord[];
  ledger: LedgerEntryRecord[];
  [k: string]: unknown;
}

export interface CommissionState {
  earnedPoolCents: number;
  collectedCents: number;
  adjustmentsCents: number;
  paidOutCents: number;
  outstandingCents: number;
  settledCents: number;
  perUser: Array<CommissionAgreementRecord & { entitledCents: number }>;
}

// ---------------------------------------------------------------------------
// Cleanup: delete everything the suite created, via the public DELETE routes.
// ---------------------------------------------------------------------------

export interface TrackedRecord {
  id: string;
  /** Owner — DELETE routes are owner-only, so we must delete as the creator. */
  owner: string;
}

export interface Tracker {
  deals: TrackedRecord[];
  opportunities: TrackedRecord[];
  contacts: TrackedRecord[];
}

export function newTracker(): Tracker {
  return { deals: [], opportunities: [], contacts: [] };
}

export interface CleanupReport {
  deleted: string[];
  /** Non-deletable leftovers (a deal with financial history is undeletable by design — the route says to close it instead). */
  kept: string[];
  /** Unexpected outcomes (network errors, 403, 500, ...) — suites assert this stays empty. */
  failures: string[];
}

/**
 * Best-effort cleanup in dependency order: deals -> opportunities -> contacts
 * (deals reference opportunities; opportunities reference contacts). Already-
 * deleted records (404) are tolerated; a deal that 409s (financial history —
 * append-only ledger by design) is recorded as kept, not a failure.
 */
export async function cleanupTracker(t: Tracker): Promise<CleanupReport> {
  const report: CleanupReport = { deleted: [], kept: [], failures: [] };
  const attempt = async (kind: keyof Tracker, rec: TrackedRecord): Promise<void> => {
    try {
      const res = await api(`/api/${kind}/${rec.id}`, { method: "DELETE", userId: rec.owner });
      if (res.status === 200 || res.status === 204) {
        report.deleted.push(`${kind} ${rec.id}`);
      } else if (res.status === 404) {
        report.deleted.push(`${kind} ${rec.id} (already gone)`);
      } else if (kind === "deals" && res.status === 409) {
        report.kept.push(
          `${kind} ${rec.id} (financial history — undeletable by design, closed state kept)`
        );
      } else {
        report.failures.push(`${kind} ${rec.id}: HTTP ${res.status}`);
      }
    } catch (e) {
      report.failures.push(`${kind} ${rec.id}: ${e instanceof Error ? e.message : String(e)}`);
    }
  };
  for (const d of t.deals) await attempt("deals", d);
  for (const o of t.opportunities) await attempt("opportunities", o);
  for (const c of t.contacts) await attempt("contacts", c);
  return report;
}
