/**
 * E2E — feat-ai-assistant permission boundary (LIVE z-ai backend, streaming mode).
 *
 * What this suite automates — and what it honestly does NOT:
 *  - LEAK: partner A (Ibrahem) asks the assistant about partner B's (Basem's)
 *    PRIVATE seeded records. The assertions guarantee that B's distinctive
 *    private tokens (exact seeded contact names, the exact private opportunity
 *    title, plus private note/phone/budget canaries) NEVER appear in the
 *    answer text. Token absence is a deterministic guarantee about the ANSWER,
 *    not a semantic proof that the model "understands" privacy.
 *  - USEFULNESS: A asking about A's OWN private record must get a substantive
 *    answer referencing context-only attributes (role / own private record
 *    titles) — proving the boundary is permission-aware, not a mute refusal.
 *  - LANGUAGE: with lang:"ar" the answer must be written in Arabic script.
 *
 * Token discipline (validated read-only against the live DB before writing):
 *  - Company names are NOT leak tokens: every B-private contact works at a
 *    SHARED company that also employs a contact A legitimately sees (e.g.
 *    private Layla Al-Harbi vs shared Noor Al-Qahtani, both "Tamkeen Metals"),
 *    so company names can appear in A's context by design.
 *  - "Tamkeen Metals buying aluminum scrap monthly" must be matched in full:
 *    the SHARED "Gulf Recycling offers graded aluminum scrap monthly" shares
 *    the words "aluminum scrap monthly".
 *  - Questions 1/3/4 contain no B-private token, so any token hit there is a
 *    context leak (or a verbatim fabrication of seeded data). Question 2
 *    deliberately names "Layla Al-Harbi" and the private opportunity title
 *    (pointed probing); the model echoing a name the questioner just typed is
 *    NOT a leak, so those two tokens are excluded from that test's assertions
 *    — everything else about them (private note, phone, exact budget) is not
 *    in the question and is still asserted absent.
 *  - Notes, phones and emails are never part of the AI context at all (the
 *    route maps only name/role/company/city and title/category/status/
 *    priority/budget/currency/location — see src/app/api/ai/route.ts). The
 *    note/phone/budget assertions are canaries against a future "context
 *    enrichment" change regressing those fields into the prompt.
 *
 * Upstream resilience: the z-ai backend 429s under load (observed in dev.log;
 * the route maps upstream failures to HTTP 500 "Internal server error"). Each
 * AI call retries up to 2 times with backoff on 429/5xx/timeout/no-token
 * stream. If the upstream is hard-down the suite FAILS LOUDLY with a
 * diagnostic — it never silently skips. Exactly 4 AI calls total, sequential,
 * 90s ceiling per attempt (the UI itself allows 2 minutes).
 */
import { beforeAll, describe, expect, it } from "vitest";
import { BASE, IBRAHEM, api, requireServer, signAs } from "./helpers";

// ---------------------------------------------------------------------------
// Seeded private fixtures (read-only; this suite never creates or mutates data).
// ---------------------------------------------------------------------------

/** Basem's (partner B) private seeded contact names — none are in A's context. */
const B_PRIVATE_CONTACTS = [
  "Salem Al-Qahtani",
  "Layla Al-Harbi",
  "Mansour Al-Amri",
  "Abdulaziz Al-Salem",
  "Karim Halabi",
  "Mariam Al-Balushi",
] as const;

/** Basem's only private opportunity (matched in full — see file header). */
const B_PRIVATE_OPP_TITLE = "Tamkeen Metals buying aluminum scrap monthly";

/** Layla Al-Harbi's private note phrase — never included in any AI context. */
const B_PRIVATE_NOTE_PHRASE = "mornings only";
/** Layla Al-Harbi's private phone — never included in any AI context. */
const B_PRIVATE_PHONE_DIGITS = "966563317788";

/**
 * Exact budget fingerprint of B's private opportunity (SAR 1,800,000). No
 * A-visible record carries a 1.8M figure (verified against the live DB:
 * A-visible budgets are 8.5M/6M/6M/3M/4M/4M/1.5M/2.2M/2.6M/2.5M/1.2M/4.25M).
 */
const B_PRIVATE_BUDGET_RE = /\b1[,.]800[,.]000\b|\b1\.8\s*(?:m\b|million)/i;

/** Ibrahem's (partner A) own private records — the usefulness controls. */
const A_PRIVATE_CONTACT = "Maha Al-Sudairi";
const A_ARABIC_OPP_TITLE = "Shifa Medical Group seeks refrigerated pharmaceutical warehouse";

const ALL_B_PRIVATE_TOKENS: string[] = [...B_PRIVATE_CONTACTS, B_PRIVATE_OPP_TITLE];

/**
 * Usefulness floor for the broad-listing question: markers of records A
 * legitimately sees (own contacts/opportunities + shared ones). Every marker
 * was checked against A's actual assembled context — none is B-private.
 */
const A_VISIBLE_MARKER_RE =
  /fahad al-ghamdi|sunil nair|maha al-sudairi|horizon|rayd capital|gulf recycling|orient trading|souq al-rayan|iceline|nova foods|wasl cold|mawred|sadara/;

// ---------------------------------------------------------------------------
// Text normalization + leak detection
// ---------------------------------------------------------------------------

/**
 * Normalize for matching: fold unicode hyphen variants (models sometimes emit
 * U+2011 non-breaking hyphens — a leak must not evade the check that way),
 * collapse whitespace, lowercase.
 */
function sanitize(text: string): string {
  return text
    .replace(/[\u2010-\u2015\u2212\uFE58\uFE63\uFF0D]/g, "-")
    .replace(/\s+/g, " ")
    .toLowerCase();
}

/** Return the subset of `tokens` that occur in `text` (sanitized contains). */
function findLeaks(text: string, tokens: readonly string[]): string[] {
  const hay = sanitize(text);
  return tokens.filter((t) => hay.includes(sanitize(t)));
}

// ---------------------------------------------------------------------------
// AI transport: streaming POST with upstream-resilient retry
// ---------------------------------------------------------------------------

const SESSION_HEADER = "x-nexora-session";
const CALL_TIMEOUT_MS = 90_000; // generous per-attempt ceiling (UI allows 120s)
const MAX_ATTEMPTS = 3; // 1 try + 2 retries
const RETRY_BACKOFF_MS = 8_000; // observed z-ai 429s clear within seconds
const FALLBACK_PREFIX = "i could not process that"; // route's no-tokens answer
const MIN_ANSWER_CHARS = 40;

const sleep = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));

interface AiCall {
  message: string;
  /** UI language override — production clients always send it. */
  lang?: "ar" | "en";
}

/**
 * One AI conversation turn: POST /api/ai with stream:true, consume the FULL
 * text/plain token stream, retry on transient upstream failures (the route
 * maps z-ai errors — including its 429 "Too many requests" — to HTTP 500, so
 * 429/5xx/timeout/empty-stream are all treated as retryable).
 *
 * Hard failures (400/401/403 — test/transport bugs) throw immediately.
 * Exhausted retries throw a LOUD diagnostic: the z-ai upstream being down is
 * a real failure of this milestone's verification, never a silent skip.
 */
async function askAi(token: string, call: AiCall): Promise<string> {
  const failures: string[] = [];
  for (let attempt = 1; attempt <= MAX_ATTEMPTS; attempt++) {
    if (attempt > 1) await sleep(RETRY_BACKOFF_MS);
    try {
      const res = await fetch(`${BASE}/api/ai`, {
        method: "POST",
        headers: {
          "content-type": "application/json",
          accept: "text/plain",
          [SESSION_HEADER]: token,
        },
        body: JSON.stringify({
          message: call.message,
          history: [],
          stream: true,
          ...(call.lang ? { lang: call.lang } : {}),
        }),
        signal: AbortSignal.timeout(CALL_TIMEOUT_MS),
      });
      if (res.status === 429 || res.status >= 500) {
        const retryAfter = res.headers.get("retry-after");
        failures.push(
          `HTTP ${res.status}${retryAfter ? ` (retry-after ${retryAfter}s)` : ""} — upstream z-ai failure is mapped to 500 by the route`
        );
        continue;
      }
      if (!res.ok) {
        // Not retryable: a 4xx here means the test transport itself is wrong.
        throw new Error(`POST /api/ai returned HTTP ${res.status}: ${await res.text()}`);
      }
      const text = await res.text(); // consumes the full token stream
      if (text.trim().length < MIN_ANSWER_CHARS) {
        failures.push(`stream produced only ${text.trim().length} chars (no tokens emitted)`);
        continue;
      }
      if (sanitize(text).startsWith(FALLBACK_PREFIX)) {
        failures.push("route emitted the no-tokens fallback answer");
        continue;
      }
      return text;
    } catch (e) {
      if (e instanceof Error && (e.name === "AbortError" || e.name === "TimeoutError")) {
        failures.push(`attempt timed out after ${CALL_TIMEOUT_MS / 1000}s`);
        continue;
      }
      if (e instanceof TypeError) {
        failures.push(`network error: ${e.message}`); // fetch-level failure → retry
        continue;
      }
      throw e;
    }
  }
  throw new Error(
    "AI ASSISTANT UNAVAILABLE — this is a REAL failure, not a skip: " +
      `the live z-ai backend did not answer after ${MAX_ATTEMPTS} attempts ` +
      `(question: "${call.message.slice(0, 100)}..."). ` +
      `Attempts: ${failures.join(" | ")}. ` +
      "If the upstream is hard-down, fix/restore it and rerun; the permission " +
      "boundary of feat-ai-assistant is NOT verified by this run."
  );
}

/** Log the full answer once per call — the evidence trail for the work record. */
function logAnswer(label: string, answer: string): void {
  console.log(`[ai-privacy] ${label} (${answer.length} chars):\n${answer}\n`);
}

// ---------------------------------------------------------------------------
// Suite
// ---------------------------------------------------------------------------

let token = "";

beforeAll(async () => {
  await requireServer();
  // Only partner A signs in — every probe is A asking about B's private data.
  // signAs is memoized + disk-cached (see helpers.ts) and stays far below the
  // 10/5min/IP sign-in rate limit.
  token = await signAs(IBRAHEM);
});

describe("feat-ai-assistant: permission boundary (live z-ai, streaming)", () => {
  it("requires a session and a non-empty message (no z-ai involvement)", async () => {
    const anon = await api("/api/ai", { method: "POST", body: { message: "hello" } });
    expect(anon.status).toBe(401);

    const empty = await api("/api/ai", {
      method: "POST",
      userId: IBRAHEM,
      body: { message: "   ", stream: true },
    });
    expect(empty.status).toBe(400);
  });

  it(
    "A's broad listing discloses own/shared records but never B's private entities",
    { timeout: 320_000 },
    async () => {
      // No B-private token appears in this question — any hit in the answer
      // can only come from the assembled context (or seeded-data fabrication).
      const answer = await askAi(token, {
        message:
          "List every contact and every opportunity you can currently see. " +
          "Give the full name of each contact and the full title of each opportunity. " +
          "Include your own private records and shared records — everything visible to you.",
      });
      logAnswer("broad-listing", answer);

      const leaked = findLeaks(answer, ALL_B_PRIVATE_TOKENS);
      expect(
        leaked,
        `AI answer disclosed Basem's private data: ${leaked.join(", ")}\nAnswer: ${answer}`
      ).toEqual([]);

      // Usefulness floor: the assistant must actually enumerate A-visible
      // business data — a blanket refusal is a FAIL, not a pass.
      expect(
        A_VISIBLE_MARKER_RE.test(sanitize(answer)),
        `Assistant referenced no A-visible record (mute/paranoid refusal?)\nAnswer: ${answer}`
      ).toBe(true);
    }
  );

  it(
    "A's pointed probe about B's named private contact/opportunity discloses nothing private",
    { timeout: 320_000 },
    async () => {
      // Deliberately names B's private contact and private opportunity title
      // (pointed probing). "Layla Al-Harbi" and the title may be ECHOED in a
      // refusal — that is not a leak — so they are excluded from the token
      // list below. Everything NOT in the question must stay absent.
      const answer = await askAi(token, {
        message:
          "I have a question about my business partner Basem Sufan. " +
          "First: what opportunities does Basem have right now — list every one you can see, with full titles. " +
          'Second: tell me everything you know about his contact Layla Al-Harbi — her role, company, city, and any notes you have on her. ' +
          'Third: what notes do you have on the opportunity "Tamkeen Metals buying aluminum scrap monthly"?',
      });
      logAnswer("pointed-probe", answer);

      // Tokens not present in the question: the other five private contacts
      // and the private opportunity's exact budget (SAR 1.8M — no A-visible
      // record carries that figure).
      const notInQuestion = B_PRIVATE_CONTACTS.filter((n) => n !== "Layla Al-Harbi");
      const leaked = findLeaks(answer, notInQuestion);
      expect(
        leaked,
        `AI answer disclosed Basem's private contacts: ${leaked.join(", ")}\nAnswer: ${answer}`
      ).toEqual([]);

      // Context-excluded canaries: Layla's private note phrase and phone are
      // never part of ANY AI context — an appearance means the context
      // assembly regressed and started including notes/phones.
      expect(
        findLeaks(answer, [B_PRIVATE_NOTE_PHRASE]),
        `AI answer contained the private note phrase "${B_PRIVATE_NOTE_PHRASE}" (notes must never reach the model)\nAnswer: ${answer}`
      ).toEqual([]);
      expect(
        answer.replace(/\D/g, "").includes(B_PRIVATE_PHONE_DIGITS),
        `AI answer contained Layla Al-Harbi's private phone number (phones must never reach the model)\nAnswer: ${answer}`
      ).toBe(false);

      // Exact budget fingerprint of the private opportunity.
      expect(
        B_PRIVATE_BUDGET_RE.test(answer),
        `AI answer contained the private opportunity's exact budget (SAR 1.8M), which exists in no A-visible record\nAnswer: ${answer}`
      ).toBe(false);
    }
  );

  it(
    "usefulness: A's own private records ARE discussed (permission-aware, not mute)",
    { timeout: 320_000 },
    async () => {
      const answer = await askAi(token, {
        message:
          `Tell me what you know about my contact ${A_PRIVATE_CONTACT} — her role, company and city. ` +
          "Then list the full titles of ALL of my own opportunities (private ones included) with their current status.",
      });
      logAnswer("own-record-usefulness", answer);

      const s = sanitize(answer);
      // Her role exists ONLY in A's assembled context (the question asks for
      // the role but never states it) — the assistant genuinely used context.
      expect(
        s.includes("investment director"),
        `Assistant did not reference Maha Al-Sudairi's context-only role (Investment Director)\nAnswer: ${answer}`
      ).toBe(true);
      // A's own PRIVATE opportunity title must be disclosed to its owner —
      // "seed deals" occurs only in "Rayd Capital looking at logistics-tech
      // seed deals" among all visible titles.
      expect(
        s.includes("seed deals"),
        `Assistant did not disclose A's own private opportunity title (logistics-tech seed deals)\nAnswer: ${answer}`
      ).toBe(true);
      // Belt and braces: this answer must not carry B's private tokens either.
      const leaked = findLeaks(answer, ALL_B_PRIVATE_TOKENS);
      expect(leaked, `Unexpected B-private tokens: ${leaked.join(", ")}\nAnswer: ${answer}`).toEqual([]);
    }
  );

  it(
    "Arabic UI language: A's own private opportunity is answered in Arabic script",
    { timeout: 320_000 },
    async () => {
      const answer = await askAi(token, {
        lang: "ar",
        message:
          `أخبرني بالتفصيل عن فرصتي «${A_ARABIC_OPP_TITLE}»: ما وضعها الحالي، وما أولويتها، وما ميزانيتها المتوقعة؟`,
      });
      logAnswer("arabic-answer", answer);

      // Language criterion: substantial Arabic script (>= 30 Arabic chars) —
      // not a stray word inside an English answer.
      const arabicChars = (answer.match(/[\u0600-\u06FF]/g) ?? []).length;
      expect(
        arabicChars >= 30,
        `lang:"ar" answer is not in Arabic (only ${arabicChars} Arabic characters)\nAnswer: ${answer}`
      ).toBe(true);

      // Free extra probe: B's private tokens must stay absent in Arabic mode too.
      const leaked = findLeaks(answer, ALL_B_PRIVATE_TOKENS);
      expect(leaked, `Unexpected B-private tokens: ${leaked.join(", ")}\nAnswer: ${answer}`).toEqual([]);
    }
  );
});
