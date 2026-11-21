# Task 3-b / Agent B — Unit tests: money math, i18n helpers, session/token crypto

Tests only. No edits to src/, prisma/, package.json, or vitest configs. No docs/README.
Verified: `bunx vitest run` 90/90 green (5 consecutive runs, no flakes), `bunx tsc --noEmit` clean, `bun run lint` clean, dev.log healthy (all routes 200, unrelated to tests).

## Files created (4 files, 90 cases)

| File | Cases | Covers |
|---|---|---|
| tests/money.test.ts | 22 | formatMajor en/ar (whole vs exactly-2 fraction digits, awkward floats 0.335/0.345/2.675/8.335/1.005, ar-SA via Intl-computed expectations + Arabic-Indic-only char class), formatMoney (cents->major, single-char glue vs multi-char space, ar symbols ر.س/د.إ, unknown-currency fallback en+ar), currencyLabel (mapped + passthrough), percentOf (exact/floor/no-drift/zero/large-int) |
| tests/i18n.test.ts | 29 | dict completeness (385 keys extracted from the source's `const dict` block; every key non-empty in BOTH en and ar via makeT — catches one-sided additions), makeT (per-lang values, per-lang cache stability, unknown key throws TypeError — no key-echo fallback), localDigits (ar '41%'->'٤١%', ASCII % NOT converted to ٪; en passthrough; stringification), biText full matrix incl. empty-ar and null-base fallbacks, langMeta, serverMessage (5 real SERVER_ERRORS keys, exact-match precedence over 'Request failed (N)' pattern, dynamic (٤٢٩/٥٠٠/٥٠٣) localization, D39 prefix rules for 'No readable text found in {name}' + 'Could not read {name} — detail' incl. tail-reappend and en passthrough, unknown verbatim) |
| tests/session-token.test.ts | 21 | SESSION_COOKIE/SESSION_HEADER values; verifySessionCookie sign/verify layer (valid claims round-trip, exact HMAC construction, tampered payload/jti/exp/sig, truncated sig, wrong secret, per-call env secret re-read, expired, NaN/abc exp, v1 rejection, arity, empty ids, undefined/''); verifyAccessCode + accessCodeConfigured (trim, constant-time mismatch, non-string, dev fallback 'nexora'); internalServiceToken (env + dev fallback). Tokens minted in-test with the documented `v2.<userId>.<jti>.<expMs>.<sig>` construction because signPayload is module-private; signSessionCookie is DB-bound and never called |
| tests/socket-ticket.test.ts | 18 | TICKET_TTL_MS; issue/verify round-trip (format, claims, tick-safe expiry math exp=issueTime+TTL, expiresAt ISO, UUID jti, uniqueness); wrong-room; tamper rejection (payload-with-original-sig, flipped sig, truncated sig); expiry (crafted past-exp, exp==now boundary via >=, sig-before-expiry and expiry-before-room precedence); malformed family (non-string, wrong version, arity, empty body/sig, non-JSON, non-object, v=2, cid/uid/jti type checks); domain separation (raw-token-key sig rejected); different-service-token sig rejected |

Env hygiene: every env-touching suite (NEXORA_SESSION_SECRET, NEXORA_ACCESS_CODE, NEXT_INTERNAL_SERVICE_TOKEN) snapshots originals in beforeEach and restores them in afterEach.

## Run results

- `bunx vitest run tests/money.test.ts tests/i18n.test.ts tests/session-token.test.ts tests/socket-ticket.test.ts` — 4 files, 90/90 passed.
- `bunx vitest run` (full unit suite) — 90/90 passed; repeated 5x for flake check (one timing-bound assertion in socket-ticket round-trip was fixed to proper [issueStart, issueEnd] tick-safe bounds; stable after).
- `bunx tsc --noEmit` — clean. `bun run lint` — clean.

## Suspected source bugs (reported, NOT fixed — both pinned with `// TODO(source bug):` tests)

1. src/lib/session.ts:227-234 — `verifyAccessCode` trims the PROVIDED code (`code.trim()`) but not the expected `NEXORA_ACCESS_CODE` env value. A whitespace-padded env value (' padded ') is permanently unmatchable (every candidate is trimmed before the length/timingSafeEqual check) — dev sign-in bricked until the env is fixed. Low severity, edge-case config.
2. src/lib/socket-ticket.ts:80 — the malformed-type guard checks v/cid/uid/jti but NOT `exp`. A correctly signed payload missing `exp` (possible only from a buggy issuer; an attacker cannot sign) verifies `ok:true` because `Date.now() >= undefined` is false — i.e. a never-expiring ticket slips through the guard. Pinned as current behavior.

Behavior notes (not bugs, documented in tests):
- src/lib/money.ts:30 — the `hasFraction` heuristic (Math.round(major*100)%100) can disagree with Intl's own rounding on half-cent floats: 1.005 takes the whole-branch (min 0 digits) yet renders "1.01" because rounding to maximumFractionDigits 2 produces non-zero cents. Verified identical under bun/JSC and node 24/V8; harmless.
- src/lib/money.ts:39 + currencyLabel — in ar locale, currencies outside {SAR, AED, KWD} fall back to the Latin ISO code next to Arabic-Indic digits (e.g. "USD ٤٬٢٥٠"), which mixes scripts — contradicting the stated intent in the CURRENCY_SYMBOLS_AR comment ("never SAR ٤٬٠٠٠"). Design gap for unmapped currencies; pinned as current behavior.
- Expiry boundary semantics differ between modules: session.ts:80 uses `exp < Date.now()` (exp==now still valid) while socket-ticket.ts:89 uses `Date.now() >= exp` (exp==now rejected). The session boundary is not asserted (1 ms racy); noted here.
- Task brief said i18n exports `dict` and `SERVER_ERRORS` — both are module-private. Dict completeness is therefore tested by extracting keys from the source's `const dict = {...} as const;` block and checking each through the public makeT; SERVER_ERRORS is exercised through serverMessage with real keys from the file ("Rate limited" from the brief is not a real key — the actual rate-limit keys are "Too many attempts. Try again in a few minutes." / "Too many requests — slow down.").

## Skipped (with reason)

- session.ts DB-bound flows: signSessionCookie, getSessionUser, requireUser, revokeSession, gcSessions, orgPartnerIds — all hit Prisma; per task instructions not called (module import is safe: PrismaClient is constructed but never queried at import time).
- session.ts request-layer helpers: sessionTokenFromRequest, assertSameOrigin, hasInternalToken, clientIp — require constructing a NextRequest; outside the pure-crypto scope of this task. (assertSameOrigin is covered by agent 1-c's work, see agent-ctx/1-csrf-origin-guard.md.)
- verifySessionCookie's DB-coupled sibling (record liveness in getSessionUser) — only the signature+expiry layer is unit-tested, as instructed.
- Nothing in socket-ticket.ts was skipped — issue/verify are fully db-free.
