# NEXORA — API Reference

REST route handlers under `/api/*` (Next.js App Router). All routes require the session cookie `nexora_uid` unless noted. Errors are JSON `{ "error": string }` with appropriate status codes: 400 validation, 401 unauthenticated, 403 forbidden, 404 not found (also used for invisible records — no existence disclosure), 409 conflict, 422 semantic violation, 500 internal.

Common conventions:

- **Auth**: `requireUser()` resolves the partner from the httpOnly cookie; every route enforces permissions server-side (`canSee`: PRIVATE = owner only, SHARED = both partners).
- **Money**: request bodies take major-unit decimals (`budget`, `value`, `amount`); the API converts with `Math.round(v × 100)` and stores integer minor units (`*Cents`). Responses return `*Cents`.
- **Audit**: every mutating route writes an append-only `AuditLog` entry (listed per endpoint).
- Sweep endpoint `GET /api` (scaffold leftover) returns `{ "message": "Hello, world!" }` — not part of the product contract.

## Session

| Method & Path | Auth | Visibility | Body | Response / Behavior |
|---|---|---|---|---|
| GET `/api/session` | none required | Returns all partners (roster is public within deployment) | — | `{ user: User\|null, partners: User[] }` — `user` resolved from cookie, else null |
| POST `/api/session` | none (this is the sign-in) | — | `{ userId }` | 200 `{ user }`; sets httpOnly cookie `nexora_uid` (SameSite=Lax, 30 days); audits `session.signin`. 404 unknown user |
| DELETE `/api/session` | none | — | — | `{ ok: true }`; clears the cookie |

## Contacts

| Method & Path | Auth | Visibility | Body / Query | Response / Behavior |
|---|---|---|---|---|
| GET `/api/contacts?q=&tag=` | required | owner's + SHARED; `notes` masked for non-owners | q (name/title/email/phone/city/company), tag | `{ contacts: Person[] }` ordered by updatedAt desc |
| POST `/api/contacts` | required | new record owned by caller | `{ name (required), title?, email?, phone?, city?, companyId?, tags?, notes?, language?: EN\|AR, visibility?: PRIVATE\|SHARED }` | 201 `{ contact }`; audits `contact.create` |
| GET `/api/contacts/[id]` | required | `canSee`; 404 otherwise | — | `{ contact, relationships: edges (hidden endpoints filtered out), opportunities: linked visible opps }` |
| PATCH `/api/contacts/[id]` | required | visible; **owner-only** (403) | any of name, title, email, phone, city, notes, companyId, tags, language, visibility (validated) | `{ contact }`; audits `contact.update` with changed keys |
| DELETE `/api/contacts/[id]` | required | owner-only | — | `{ ok: true }`; removes the contact and its Relationship edges; audits `contact.delete` |

## Companies

| Method & Path | Auth | Visibility | Body / Query | Response / Behavior |
|---|---|---|---|---|
| GET `/api/companies` | required | owner's + SHARED; embedded contact list filtered per `canSee` | — | `{ companies }` ordered by name |
| POST `/api/companies` | required | new record owned by caller | `{ name (required), industry?, location?, website?, visibility?: PRIVATE\|SHARED (default SHARED) }` | 201 `{ company }`; audits `company.create` |

## Opportunities

| Method & Path | Auth | Visibility | Body / Query | Response / Behavior |
|---|---|---|---|---|
| GET `/api/opportunities?q=&status=&category=` | required | owner's + SHARED | q (title/description/location); status, category filters (ALL = no filter) | `{ opportunities }` incl. contact, owner, collaborators |
| POST `/api/opportunities` | required | new record owned by caller | `{ title (required), category?, description?, requirements?, offer?, budget? (major units), currency?, location?, timeline?, priority?, source?, contactId?, visibility?: PRIVATE\|SHARED }`; status always starts OPEN | 201 `{ opportunity }`; audits `opportunity.create` |
| GET `/api/opportunities/[id]` | required | `canSee`; 404 otherwise | — | `{ opportunity, evidence (for subject OPPORTUNITY), tasks (assigned to or created by caller) }` |
| PATCH `/api/opportunities/[id]` | required | visible; **owner-only** | any of title, description, requirements, offer, location, timeline, source, category, status, priority, currency, contactId, visibility (validated), budget | `{ opportunity }`; audits `opportunity.update` |
| DELETE `/api/opportunities/[id]` | required | owner-only | — | `{ ok: true }`; removes collaborators and Match rows for the pair; audits `opportunity.delete` |
| POST `/api/opportunities/[id]/share` | required | visible; **owner-only** | `{ visibility: "SHARED"\|"PRIVATE", role?: "COLLABORATOR"\|"OBSERVER" }` | Updates visibility; SHARED upserts collaborator rows for other partners; PRIVATE removes them; audits `opportunity.share` / `opportunity.unshare`. Owner attribution is retained (ownerId unchanged) |

## Inbox (Capture)

| Method & Path | Auth | Visibility | Body / Query | Response / Behavior |
|---|---|---|---|---|
| GET `/api/inbox?status=` | required | **owner-scoped only** (never shared) | status filter NEW \| PROCESSED \| ARCHIVED \| ALL | `{ items }` ordered by receivedAt desc, incl. contact |
| POST `/api/inbox` | required | new item owned by caller | `{ content (required), channel?: MANUAL\|WHATSAPP\|VOICE\|EMAIL\|DOCUMENT, senderName?, senderInfo?, subject?, originalRef?, contactId?, receivedAt? }` | 201 `{ item }`. **Idempotent**: if `originalRef` already exists for this owner → 200 `{ item, deduplicated: true }`, nothing created. Audits `inbox.capture` |
| PATCH `/api/inbox/[id]` | required | owner-only | `{ status: NEW\|PROCESSED\|ARCHIVED }` | `{ item }`; audits `inbox.status` |
| DELETE `/api/inbox/[id]` | required | owner-only | — | `{ ok: true }`; audits `inbox.delete` |
| POST `/api/inbox/[id]/extract` | required | owner-only | — | AI extraction via z-ai-web-dev-sdk (strict JSON: summary, person, opportunity, tasks, confidence). Creates `Evidence` (subjectType INBOX, origin AI_EXTRACTED, **status UNVERIFIED**, confidence informational); sets item status PROCESSED. 200 `{ evidence, parsed }`; audits `inbox.extract` |

## Tasks

| Method & Path | Auth | Visibility | Body / Query | Response / Behavior |
|---|---|---|---|---|
| GET `/api/tasks?status=` | required | assignee-or-creator | status filter OPEN \| DONE \| ALL | `{ tasks }` ordered by status, dueAt |
| POST `/api/tasks` | required | caller is creator | `{ title (required), notes?, dueAt?, priority?, assigneeId? (default self), relatedType?, relatedId? }` | 201 `{ task }`; audits `task.create` |
| PATCH `/api/tasks/[id]` | required | assignee-or-creator; **status change assignee-only** (403) | `{ status?: OPEN\|DONE, title?, priority?, dueAt? }` (DONE sets completedAt; at least one field required) | `{ task }`; audits `task.update` |
| DELETE `/api/tasks/[id]` | required | creator or assignee | — | `{ ok: true }`; audits `task.delete` |

## Matches (Connections)

| Method & Path | Auth | Visibility | Body / Query | Response / Behavior |
|---|---|---|---|---|
| GET `/api/matches` | required | computes pairwise over **visible** opportunities | — | `{ matches: [{ a, b, score, reasons[], missing[], action }], engine: "deterministic-rules-v1" }`. Scoring: 7 weighted criteria (category 25, budget 15, currency 10, location 15, timeline 10, both-active 15, requirements↔offer fit 10); pairs ≥ 40 returned, top 12 upserted. Upsert never overwrites ACCEPTED/DISMISSED decisions |
| POST `/api/matches` | required | any visible pair | `{ opportunityAId, opportunityBId, status: ACCEPTED\|DISMISSED\|SUGGESTED }` | Upserts the Match (ids sorted); ACCEPTED sets both opportunities to MATCHED; audits `match.accepted` / `match.dismissed` |

## Deals

| Method & Path | Auth | Visibility | Body / Query | Response / Behavior |
|---|---|---|---|---|
| GET `/api/deals` | required | owner or participant | — | `{ deals }` incl. participants, agreements, opportunity, owner, ledger (asc) |
| POST `/api/deals` | required | caller becomes owner + LEAD participant (sharePercent 100) | `{ title (required), opportunityId?, counterparty?, value? (major units), currency? }` | 201 `{ deal }`; appends EXPECTED ledger entry when value > 0; audits `deal.create` |
| GET `/api/deals/[id]` | required | owner or participant; 404 otherwise | — | `{ deal, commission: { earnedPoolCents, collectedCents, adjustmentsCents, outstandingCents, perUser[] (entitledCents via percentOf), settledCents } }` — integer math from ledger sums |
| PATCH `/api/deals/[id]` | required | **owner-only** | `{ title?, counterparty?, status?: ACTIVE\|WON\|SETTLED\|LOST }` (closedAt set on leaving ACTIVE) | `{ deal }`; audits `deal.update`. Never mutates ledger entries |
| DELETE `/api/deals/[id]` | required | owner-only | — | **409** when ledger has >1 entry ("Deal has financial history…"). Otherwise removes ledger/participants/agreements + deal; audits `deal.delete` |
| POST `/api/deals/[id]/ledger` | required | owner or participant | `{ type: EXPECTED\|EARNED\|PAYMENT\|ADJUSTMENT\|NOTE, amount? (required unless NOTE), currency?, note? }` | 201 `{ entry }` — **append-only**; EARNED requires an existing agreement (409); audits `ledger.append` |
| PUT `/api/deals/[id]/ledger` | required | **owner-only** | `{ splits: [{ userId, percent (0..100), basis?: collected\|earned }] }` (total ≤ 100) | Upserts CommissionAgreement rows (ACTIVE), deletes DRAFT rows, appends an AGREEMENT ledger entry (amount 0) recording the split; audits `agreement.set` |

## Evidence

| Method & Path | Auth | Visibility | Body / Query | Response / Behavior |
|---|---|---|---|---|
| GET `/api/evidence?subjectType=&subjectId=` | required | Two-partner simplification: rows returned for the given subject (or all, unfiltered, up to 200) — see docs/SECURITY.md §12.6 | subjectType + subjectId (optional pair) | `{ evidence }` ordered by createdAt desc |
| POST `/api/evidence` | required | attaches to any subject | `{ content (required), subjectType: CONTACT\|COMPANY\|OPPORTUNITY\|DEAL\|INBOX, subjectId, kind?, sourceRef? }` — origin USER_PROVIDED, status UNVERIFIED | 201 `{ evidence }`; audits `evidence.create` |
| PATCH `/api/evidence/[id]` | required | any authenticated partner (verification is a human decision) | `{ status: UNVERIFIED\|VERIFIED\|DISPUTED\|OUTDATED }` | Sets status + reviewerId + verifiedAt; audits `evidence.verify` with prior status |
| DELETE `/api/evidence/[id]` | required | **author-only** (403) | — | `{ ok: true }`; audits `evidence.delete` |

## Introductions

| Method & Path | Auth | Visibility | Body / Query | Response / Behavior |
|---|---|---|---|---|
| GET `/api/introductions` | required | requester-scoped (`fromUserId`) | — | `{ introductions }` incl. target and via contact summaries |
| POST `/api/introductions` | required | both contacts must be visible; a real Relationship edge between via and target is required (422 otherwise) | `{ targetContactId, viaContactId (required), opportunityId?, message? }` | 201 `{ introduction }` (status REQUESTED); audits `introduction.request` |
| PATCH `/api/introductions` | required | requester-only (404 otherwise) | `{ id, status: REQUESTED\|MADE\|ACCEPTED\|DECLINED }` | `{ introduction }`; audits `introduction.update` |

## Relationship Paths

| Method & Path | Auth | Visibility | Body / Query | Response / Behavior |
|---|---|---|---|---|
| GET `/api/relationships/paths?targetContactId=` | required | target must be visible; BFS depth ≤ 2 over edges whose BOTH endpoint contacts are visible | targetContactId (empty → `{ paths: [] }`) | `{ paths: [{ via, via2?, hops (1\|2), strength, note? }] }` sorted by hops then strength (depth-2 strength = min of both edges), deduplicated, max 10 |

## Search

| Method & Path | Auth | Visibility | Body / Query | Response / Behavior |
|---|---|---|---|---|
| GET `/api/search?q=` | required | identical visibility per entity: contacts/opportunities via `canSee`; companies owner/SHARED; deals owner/participant; tasks assignee/creator; inbox owner | q (empty → all arrays empty) | `{ contacts[≤8], companies[≤5], opportunities[≤8], deals[≤5], tasks[≤5], inbox[≤5] }` with substring matching per entity |

## Dashboard

| Method & Path | Auth | Visibility | Body | Response / Behavior |
|---|---|---|---|---|
| GET `/api/dashboard` | required | personalized: opportunities via `canSee`, tasks by assignee, inbox by owner, deals owner/participant | — | `{ counts: { openOpportunities, pendingFollowUps, newInbox, activeDeals, suggestedMatches }, priorityOpportunities (top 5 by priority), tasks: { overdue, dueSoon, upcoming }, recentCaptures[≤5], activeDeals, commissionSummary: { items (myEarnedCents per deal), totalCents, currency }, suggestedMatches[≤3] }` |

## Audit

| Method & Path | Auth | Visibility | Body | Response / Behavior |
|---|---|---|---|---|
| GET `/api/audit` | required | shared trail (both partners) | — | `{ entries }` last 50, newest first, incl. user |

## Nexora AI

| Method & Path | Auth | Visibility | Body | Response / Behavior |
|---|---|---|---|---|
| POST `/api/ai` | required | **context built ONLY from accessible records** (contacts/opportunities via `canSee`, deals owner/participant, open tasks by assignee) | `{ message (required), history?: [{ role: user\|assistant, content }] }` (last 6 turns kept) | `{ answer }` — model prompt enforces: use only provided data; facts vs assumptions; never invent; declare restricted access for invisible data; no autonomous financial approvals; reply in the user's language (EN/AR). Audits `ai.query` |

### Errors

| Status | Meaning |
|---|---|
| 400 | Missing/invalid fields, invalid enum values, invalid money |
| 401 | No/unknown session cookie |
| 403 | Authenticated but not allowed (owner-only or assignee-only violations) |
| 404 | Record absent OR invisible to the caller (no existence disclosure) |
| 409 | Conflict: deal has financial history; EARNED without agreement |
| 422 | Semantically impossible: no relationship edge for introduction |
| 500 | Unhandled server error (details logged, not leaked) |
