# NEXORA — Decision Log

Numbered, ADR-style. Statuses: ACCEPTED (in force), SUPERSEDED (replaced), PROPOSED (awaiting approval). Consequential changes to these decisions require human approval (AGENTS.md Section 6).

---

## D1 — Keep the Next.js stack; reject Frappe CRM adoption

- **Status**: ACCEPTED
- **Context**: The mandate asked to evaluate Frappe CRM, EspoCRM and Twenty against NEXORA requirements (record-level permissions, WhatsApp integration, flexibility, operations). The repository already provided a Next.js 16 + TypeScript + Prisma/SQLite + Tailwind/shadcn stack, and the sandbox runs this stack (single Node service, SQLite, port 3000 behind a gateway).
- **Decision**: Preserve and extend the existing Next.js application. Do not adopt Frappe/Python as a second runtime.
- **Rationale**: A two-partner deployment does not justify operating a separate Python/Frappe stack and its maintenance surface; record-level PRIVATE/SHARED permission enforcement is fully controllable in the existing API layer; the sandbox environment supports the existing stack natively. The mandate itself instructed: "If the existing repository already provides a suitable architecture, preserve it unless evidence justifies a change."
- **Consequences**: Custom implementation of CRM features (permissions, matching, ledger) remains NEXORA's responsibility; no Frappe ecosystem plugins. Multi-org growth will raise the bar on auth/permissions (see D3 revisit condition).
- **When to revisit**: If operational capacity for self-built CRM features becomes a bottleneck, or multi-org/multi-user scale demands battle-tested auth and workflow tooling.

## D2 — Single-page client-side navigation under '/'

- **Status**: ACCEPTED
- **Context**: The sandbox exposes exactly one page route; the gateway serves the app on '/'.
- **Decision**: The entire UI is one client-rendered app at `/` (`src/app/page.tsx`, client-only dynamic import). Module navigation is Zustand state (`setView`), not URL routes; API endpoints live under `/api/*`.
- **Rationale**: Environment constraint (only '/' page route allowed); also removes hydration mismatch issues for session/dir/theme by rendering client-side.
- **Consequences**: No deep links or URL sharing per module; browser back button does not drive module navigation; view state persists via `nexora-prefs`. If the environment constraint lifts, URL-based routing should be reconsidered.

## D3 — Cookie session instead of NextAuth/password auth

- **Status**: ACCEPTED
- **Context**: Two named partners in one trusted organization; sign-in UX requires simply choosing a partner.
- **Decision**: `POST /api/session` sets an httpOnly `nexora_uid` cookie (SameSite=Lax, 30 days) with the user id. No passwords, no OAuth, no third-party auth library (next-auth is installed but unused).
- **Rationale**: Minimal surface for a two-partner trusted deployment; all authorization still enforced server-side per request.
- **Consequences**: No protection against anyone with network access choosing a partner id; acceptable only while deployment is private and trusted. Documented in docs/SECURITY.md as a limitation.
- **Revisit**: Multi-org, external users, or public exposure → password/OAuth, rate limiting, CSRF tokens.

## D4 — Integer minor units for money

- **Status**: ACCEPTED
- **Context**: Commission math must be decimal-safe; mandate requires decimal-safe calculations and explicit currencies.
- **Decision**: All monetary values stored as integer minor units (halalas for SAR, cents otherwise): `budgetCents`, `valueCents`, `amountCents`. Percentage entitlement computed with `percentOf(amountCents, percent) = floor(amountCents × percent / 100)`. API boundaries convert major-unit inputs with `Math.round(v × 100)`.
- **Rationale**: Eliminates float drift; percentages remain exact integers; SAR halala precision matches regional conventions.
- **Consequences**: Display always divides by 100 (`formatMoney`); any new money field must be `Int` cents (AGENTS.md R2).

## D5 — Append-only financial ledger

- **Status**: ACCEPTED
- **Context**: Mandate: immutable historical financial transactions; never silently overwrite financial history.
- **Decision**: `LedgerEntry` rows are created only (POST on `/api/deals/[id]/ledger`); no update/delete endpoints; agreement changes append AGREEMENT rows; commission state is recomputed from ledger sums at read time; deal DELETE is blocked with 409 while ledger history exists (>1 entry).
- **Rationale**: Financial integrity and auditability; disputes and corrections become new ADJUSTMENT entries, preserving the full story.
- **Consequences**: Corrections require appending offsetting entries; no destructive edits possible; deletion of a deal with history is impossible by design.

## D6 — Deterministic matching before semantic/AI matching

- **Status**: ACCEPTED
- **Context**: Mandate: start with deterministic rules on structured data; introduce semantic/AI matching only when measurable value justifies it.
- **Decision**: The Connections engine is rule-based: 7 weighted criteria (category 25, budget 15, currency 10, location 15, timeline 10, both-active 15, requirements↔offer fit 10), threshold ≥ 40, explainable reasons/missing/next action. No embeddings or LLM scoring in the match path.
- **Rationale**: Measurable value first; every match auditable and reproducible; avoids presenting AI guesses as business facts.
- **Consequences**: Matching quality depends on structured field completeness (missing data is explicitly reported back to encourage enrichment); semantic matching remains a future enhancement gated on demonstrated need.

## D7 — AI evidence starts UNVERIFIED

- **Status**: ACCEPTED
- **Context**: Mandate: "AI confidence is not verification."
- **Decision**: All AI-extracted information is stored as Evidence with `origin: AI_EXTRACTED`, `status: UNVERIFIED`; the assistant never marks anything verified; verification (VERIFIED/DISPUTED/OUTDATED) is a human action recorded with reviewer and date; AI confidence is stored but informational only.
- **Consequences**: Users must review AI output before treating it as fact; UI communicates this in copy ("AI confidence is not verification. A human must confirm.").

## D8 — Zustand persist for preferences

- **Status**: ACCEPTED
- **Context**: Need to remember language, theme and last view without a server round-trip.
- **Decision**: Zustand store with `persist` middleware under key `nexora-prefs`, `partialize` limited to `lang`, `theme`, `view`. Session user is never persisted — it is re-fetched from `/api/session`.
- **Rationale**: Small dependency already in stack; avoids cookies/localStorage plumbing for session truth (server remains authoritative).
- **Consequences**: Stale view keys are tolerated (default 'command'); clearing browser storage resets preferences only.

## D9 — Consolidate PRODUCT_SPEC into PROJECT.md

- **Status**: ACCEPTED
- **Context**: Mandate asked for docs/PROJECT.md as the authoritative product record and allowed consolidation of overlapping documents ("consolidate rather than duplicate").
- **Decision**: Product vision, users, terminology map, module list and requirements summary live in `docs/PROJECT.md`. No separate docs/PRODUCT_SPEC.md is maintained.
- **Consequences**: One product source of truth; links from other docs point to PROJECT.md sections instead of duplicating them.

## D10 — Seed-based demo data instead of test fixtures

- **Status**: ACCEPTED
- **Context**: No automated test runner configured in this environment; verification is browser/API-based; realistic Gulf business data improves evaluation quality.
- **Decision**: `prisma/seed.ts` wipes all tables and inserts a coherent two-partner dataset (companies, contacts EN/AR private/shared, relationships, opportunities, inbox items with `originalRef` refs, evidence in all lifecycle states, tasks, a settled deal with 40%/20% agreements and full ledger history, an introduction, audit entries). Scenario verification (docs/POC_TEST_RESULTS.md) runs against this dataset.
- **Consequences**: Reproducible demos and POC runs (`bun prisma/seed.ts`); not a substitute for an automated test suite — POC scenarios are manual/procedural; seed is destructive to existing data by design.
