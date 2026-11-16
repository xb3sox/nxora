# NEXORA — Proof of Concept Test Results

The 12 mandatory critical scenarios from the product mandate, with honest results. Statuses: PASS / PARTIAL / NOT EXECUTED. Evidence: browser verification sessions (screenshots in `tool-results/shot-*.png`), API request/response checks against the seeded dataset (`bun prisma/seed.ts`), and re-run static checks. Companion record: [PROGRESS.md](PROGRESS.md).

## Summary

| # | Scenario | Result |
|---|---|---|
| 1 | Private contact inaccessible via UI/API/search/AI | PASS |
| 2 | Share opportunity retaining ownership | PASS |
| 3 | Collaboration with permissions + audit | PASS |
| 4 | WhatsApp message enters Inbox with source preserved | PARTIAL |
| 5 | Shared Arabic voice recording transcribed and structured | PARTIAL |
| 6 | Document produces traceable extracted information | PASS |
| 7 | Matching engine identifies buyer+seller and explains why | PASS |
| 8 | Relationship path identifies introducer | PASS |
| 9 | Shared commissions calculate correctly | PASS |
| 10 | Financial changes preserve history | PASS |
| 11 | Duplicate webhooks/retries do not duplicate | PASS |
| 12 | Backups restore successfully | NOT EXECUTED |

## Scenario Detail

**1. Private contact inaccessible to the other partner via UI, APIs, search or AI — PASS**
- Layla (Sarah's PRIVATE contact) hidden from Khalid; Maha (Khalid's PRIVATE contact) hidden from Sarah. Verified both directions through: Network UI, direct API calls to `/api/contacts` and `/api/contacts/[id]` (404, no existence disclosure), global search (`/api/search` returns nothing for the hidden name), and Nexora AI (context built only from visible records; the assistant states access is restricted when asked about the other partner's private data).
- Private notes (`notes` field) are stripped for non-owners on every contact response.

**2. Share an opportunity with the partner while retaining ownership — PASS**
- Rayd Capital investor opportunity started PRIVATE (invisible to Sarah); sharing via the UI (POST `/api/opportunities/[id]/share`) set visibility SHARED and created the collaborator row — Sarah then saw it with owner attribution shown (Khalid listed as owner). Unshare reverted visibility PRIVATE and removed collaborators; actions audited (`opportunity.share` / `opportunity.unshare`). Evidence: `tool-results/shot-command2.png`.

**3. Both partners collaborate with correct permissions and auditable changes — PASS**
- Owner-only rules exercised: non-owner edit attempts rejected 403; assignee-only task completion enforced; share/unshare, capture, ledger append and AI queries recorded in the audit trail — observed entries include `opportunity.share`, `opportunity.unshare`, `inbox.capture`, `ledger.append`, `ai.query`, `session.signin` (Settings → Audit trail; `/api/audit`).

**4. A WhatsApp Business message enters the Inbox with its original source preserved — PARTIAL**
- Implemented and verified: simulated capture of a WhatsApp-channel item preserved sender, sender info, original content and source ref `wa:msg:ABCD-9931`, displayed in the Inbox with channel badge.
- Limitation: the real WhatsApp Business Cloud API webhook is NOT connected — requires Meta app credentials and webhook verification (blocker recorded in docs/PROGRESS.md). Implemented functionality is distinguished from verified integration behavior per the mandate.

**5. A shared Arabic voice recording is transcribed and structured — PARTIAL**
- Implemented and verified: a VOICE-channel item tied to an Arabic contact renders in the Inbox with Arabic content; Arabic transcription evidence seeded (orig AI_EXTRACTED, VERIFIED by Sarah) and displayed in Evidence view.
- Limitation: live speech-to-text (ASR) is not wired in this build — transcription representation is seeded, not produced live from audio. Documented as a Phase 4 gap.

**6. An image or document produces traceable extracted information — PASS**
- AI extraction on an inbox item (document channel, `doc:nova-deck-v3`) returns strict JSON (summary, person, opportunity fields, tasks, confidence) with confidence stored; the created Evidence carries `sourceRef` pointing back to the inbox item/original ref, and the Evidence view shows the traceability chain (orig = AI_EXTRACTED, status UNVERIFIED until human verification). Evidence: `tool-results/shot-extract.png`, `shot-extract2.png`, `shot-evidence.png`.

**7. Matching engine identifies a suitable buyer and seller and explains why — PASS**
- Horizon BUYER ↔ Nova SELLER produced score 65% with per-criterion matched/failed reasons (category, budget, currency, location, timeline, activity, requirements↔offer fit), explicit missing information, and a rule-based recommended next action. Accepting the match set both opportunities to MATCHED and persisted the decision (recomputation does not overwrite ACCEPTED). Evidence: `tool-results/shot-connections.png`, `shot-accept.png`.

**8. Relationship path identifies who can introduce relevant parties — PASS**
- For target Maha, the path engine surfaced the direct edge Maha ← Fahad (1 hop) with strength and the relationship note ("Rayd Capital co-invested with Horizon") in the Network UI. BFS traverses only edges whose endpoints are visible to the requester (privacy holds). Evidence: `tool-results/shot-network.png`.

**9. Shared commissions calculate correctly — PASS**
- Seeded settled deal: commission pool EARNED SAR 60,000; client PAYMENT (collected) SAR 30,000. Commission agreements: Khalid 20%, Sarah 40% (basis: collected). Computed entitlements: Khalid = SAR 6,000; Sarah = SAR 12,000 — exact integer math via `percentOf` (floor on minor units), no float drift. Outstanding = max(earned pool − paid) = SAR 30,000. Evidence: `tool-results/shot-deal.png`.

**10. Financial changes preserve transaction history — PASS**
- Ledger is append-only: `POST /api/deals/[id]/ledger` creates entries; deal PATCH updates only metadata and never mutates ledger rows; no update/delete endpoints exist for ledger entries; agreement changes append AGREEMENT entries. Deleting a deal with ledger history returns 409 ("Deal has financial history…") — verified.

**11. Duplicate webhooks and retries do not duplicate records or payments — PASS**
- Replaying capture with the same `originalRef` (`wa:msg:ABCD-9931`) for the same owner returns the original record with `deduplicated: true`, creates nothing, and the item count is unchanged. Verified via repeated `POST /api/inbox`.

**12. Backups restore successfully — NOT EXECUTED**
- A destructive restore was not performed in the sandbox. Procedure documented in docs/SECURITY.md §10 (SQLite single-file backup: checkpoint then copy `db/custom.db`; restore = stop server, replace file, restart). Pending execution in a non-production environment.

## Additional Validations

| Check | Result | How |
|---|---|---|
| Typecheck | CLEAN for `src/` (3 pre-existing errors in scaffold `examples/`/`skills/` folders, not NEXORA code) | `bunx tsc --noEmit` re-run |
| ESLint | CLEAN — exit 0, no warnings | `bun run lint` re-run |
| AI answers in Arabic + refuses private-data disclosure | PASS | Asked in Arabic → Arabic answer; asked about other partner's private contact → states access restricted, does not reveal; audited as `ai.query` (`tool-results/shot-ai.png`, `shot-ai2.png`) |
| Authentication | PASS | Session cookie flow: sign in as partner, session persists, sign out clears (`tool-results/shot-signin.png`) |
| Authorization | PASS | Covered by scenarios 1–3; owner-only and assignee-only rules exercised |
| Migrations / API contracts | DOCUMENTED | `bunx prisma db push` applies schema; contracts fixed in docs/API.md; no migration rollback drill performed |
| Financial calculations | PASS | Scenario 9 exactness; integer minor units throughout |
| File permissions | DOCUMENTED | SQLite file relies on host filesystem permissions; no binary upload storage implemented — see docs/SECURITY.md |
| Accessibility | PARTIAL (manual) | aria-labels on icon buttons, keyboard palette, reduced-motion honored; no automated a11y audit run |
| Arabic RTL | PASS | `dir=rtl` flip, IBM Plex Sans Arabic rendering, mirrored layout (`tool-results/shot-rtl.png`) |
| English LTR | PASS | Default direction verified across views |
| Responsive layouts | PASS | 1280px desktop and 390px mobile verified (`tool-results/shot-mobile.png`) |
| Dark mode | PASS | Navy dark palette across views (`tool-results/shot-dark.png`, `shot-dark2.png`) |

## Verification Constraints

- No automated test runner is configured; scenarios were verified manually against the seeded dataset (Decision D10).
- External integrations (WhatsApp Cloud API, live ASR) and backup/restore remain unverified by design constraints — never presented as working.
