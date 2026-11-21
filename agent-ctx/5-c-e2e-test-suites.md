# Task 5 — Agent C: E2E API test suites (privacy boundaries + deal flow)

## Files created (tests only; no src/prisma/package.json/vitest-config changes)

- `tests/e2e/helpers.ts` — shared utilities (NOT a test file):
  - `api(path, {method, body, userId, token})` — global fetch wrapper; session via
    `x-nexora-session` header; sends no Origin/Referer/Sec-Fetch-Site so the CSRF
    origin-guard classifies it as a non-browser caller (per `assertSameOrigin`).
  - `signAs(userId)` — signs in once per partner per process, memoized + disk-cached
    (`tests/e2e/.session-cache.json`) and revalidated via GET /api/session (which never
    consumes the authenticated-request budget). Keeps runs far below the 10/5min/IP
    sign-in limit across repeated runs.
  - `unique(prefix)` — `E2E-<prefix>-<stamp><seq>-<rand>`; every created record is
    E2E-prefixed and identifiable.
  - `requireServer()` — fail-fast health check with a clear message.
  - Typed response-shape interfaces + `cleanupTracker()` — best-effort DELETE of
    everything created, dependency order deals -> opportunities -> contacts, via the
    public DELETE routes; tolerates 404 (already gone) and deal 409 (financial
    history — undeletable by design); reports deleted/kept/failures.
- `tests/e2e/privacy.test.ts` — 10 cases (both directions A<->B):
  private contact invisible to partner (list absent / detail 404 / search absent);
  shared contact visible with notes masked + owner-only PATCH 403; opportunity
  share/unshare route lifecycle incl. B PATCH/DELETE 403 while shared; B cannot
  PATCH/DELETE A's private opportunity (404, no existence disclosure) + record
  survives; mirrored B-private contact/opportunity invisibility to A; global search
  negative (private) + positive (shared) + owner self-hit control; 401s (no session,
  forged well-formed token); wrong access code 401.
- `tests/e2e/deal-flow.test.ts` — 13 cases (commercial loop, exact integer math):
  created deal GET (ACTIVE, valueCents 1_000_000, owner LEAD 100%, EXPECTED ledger
  entry, commission zeroed); BUYER/SELLER pair surfaces in GET /api/matches
  (engine deterministic-rules-v2, score >= 40); EARNED before agreement 409; invalid
  ledger type 400; 60/40 split via PUT /api/deals/[id]/ledger -> EARNED + PAYMENT
  -> perUser entitlements 600_000/400_000 = Math.floor, settledCents === collected
  EXACTLY; PAYOUTs zero outstanding; odd collection 123_457 -> collected 1_123_457,
  entitlements 674_074/449_382 (floor rule, settled 1_123_456 = sum of floors, no
  float drift); status ACTIVE->WON->SETTLED stamps closedAt; DELETE settled deal
  with history 409 + still present; ledger append-only (DELETE/PATCH ledger route
  405, /ledger/[entryId] 404, entries intact); boundary deal with exactly 1 ledger
  entry IS deletable (200 -> then 404); nonexistent deal 404; 401 no session/forged.

## Run results

- `E2E_BASE=http://localhost:3000 bunx vitest run --config vitest.e2e.config.ts`
  - privacy 10/10, deal-flow 13/13 -> 23/23 passed, ~4.1-4.5s total per run.
  - Ran 4 times (incl. one fix iteration); deterministic; suite well under 60s.
- `bunx tsc --noEmit` — clean. `bun run lint` — 0 errors, 0 warnings.
- Sign-in budget: 4 fresh sign-ins + 4 wrong-code attempts total across all runs
  (cache made later runs free); never hit the 10/5min/IP limit.

## Cleanup confirmation

- Privacy suite: deletes all 4 created contacts + 3 opportunities each run
  (deleted=6 entries incl. B-owned; kept=0, failures=0 every run).
- Deal-flow suite: opportunities + contacts fully deleted; boundary deal fully
  deleted; the commission deal is KEPT with 409 (financial history — the DELETE
  route's own guard; API offers no way to empty an append-only ledger). Residue:
  one SETTLED E2E-prefixed deal per run (4 accumulated during dev runs), each with
  7 ledger entries. No seed data touched (contact count back to 23; no E2E
  contacts/opportunities remain — verified via live API after final run).

## Suspected source bugs (reported, not fixed)

1. A partner added to a commission split cannot see the deal at all.
   `src/app/api/deals/[id]/route.ts:20-21` (and `src/app/api/deals/route.ts:14-19`)
   gate visibility on owner OR DealParticipant, but the only split mechanism —
   PUT /api/deals/[id]/ledger (used by the deal-room split dialog,
   `src/components/nexora/views/deal-room.tsx` "PUT /api/deals/${deal.id}/ledger")
   — creates only CommissionAgreement rows, never DealParticipant rows. Result:
   the non-owner split partner gets 404 on GET /api/deals/[id], never sees the
   deal in GET /api/deals, and cannot append ledger entries — while the split
   dialog and perUser entitlement payload clearly intend them to participate.
   Likely fix: PUT splits should also upsert a DealParticipant (CONTRIBUTOR), or
   visibility should include agreements.
2. Minor/by-design notes (asserted as-is, not bugs):
   - Deal DELETE guard is purely `ledger.length > 1` regardless of status
     (`deals/[id]/route.ts:92`) — a SETTLED deal with history is permanently
     non-deletable via API (route says "close it instead").
   - POST ledger has no deal-status guard — entries can be appended to
     LOST/SETTLED deals.
   - `percentOf` floors per partner (`src/lib/money.ts:55-57`), so entitlements on
     a non-divisible basis sum to basis - 1 (documented floor; asserted literally).

## Notes for other agents

- E2E sign-in tokens are disk-cached at `tests/e2e/.session-cache.json` — reruns of
  the suites consume ~0 sign-in budget (1 wrong-code attempt per run).
- The deal-flow suite intentionally leaves ONE SETTLED `E2E-dealflow-deal-*` deal
  per run (undeletable by design). If a scrub is ever needed it must be a DB-level
  maintenance op, not an API one.
