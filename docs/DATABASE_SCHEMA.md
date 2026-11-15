# NEXORA — Database Schema Reference

Source of truth: `prisma/schema.prisma` (SQLite via Prisma 6). Database file: `db/custom.db` (`DATABASE_URL=file:/home/z/my-project/db/custom.db`).

Global conventions:

- IDs are Prisma `cuid()` strings. Timestamps are `DateTime` (`createdAt` default now; `updatedAt` auto-touch where present).
- **Money is integer minor units** (halalas for SAR, cents otherwise): `budgetCents`, `valueCents`, `amountCents`. Never floats.
- Enum-like values are plain `String` columns with documented allowed values (SQLite has no native enums).
- JSON is stored in `String` columns (`tags`, `reasons`, `missing`, `meta`) and parsed at the application boundary.
- `LedgerEntry` and `AuditLog` are **append-only** — enforced at the API layer (no update/delete endpoints; see AGENTS.md R3).

## Entity Overview

```
User 1─* Company, Contact, Opportunity, InboxItem, Deal, Task(assignee)
Contact *─1 Company          Contact *─* Contact (via Relationship)
Opportunity *─1 Contact      Opportunity *─* User (via OpportunityCollaborator)
Deal *─? Opportunity         Deal 1─* DealParticipant / CommissionAgreement / LedgerEntry
InboxItem *─? Contact        Evidence ──(subjectType+subjectId)──▶ any subject
Introduction ──▶ target Contact + via Contact          AuditLog *─1 User
```

## User

Authenticatable partner. Two seeded users (see docs/PROJECT.md).

| Field | Type | Notes |
|---|---|---|
| id | String @id | cuid |
| email | String @unique | e.g. khalid@nexora.sa |
| name | String | |
| title | String, default "Partner" | e.g. Managing Partner |
| hue | Int, default 220 | avatar hue (HSL) |
| createdAt / updatedAt | DateTime | |

Relations: owned companies/contacts/opportunities/inbox/deals; assigned tasks; deal participations, commission agreements, ledger actor entries, opportunity collaborations, audit entries.

## Company

| Field | Type | Notes |
|---|---|---|
| id | String @id | |
| name | String | required |
| industry / location / website | String? | |
| ownerId | String → User | |
| visibility | String, default "SHARED" | PRIVATE \| SHARED |
| createdAt / updatedAt | DateTime | |

Relations: `contacts` (Contact[]).

## Contact

| Field | Type | Notes |
|---|---|---|
| id | String @id | |
| name | String | required |
| title | String? | professional role |
| email / phone / city | String? | |
| tags | String, default "[]" | JSON array of strings |
| notes | String? | **private notes — owner only**, masked for non-owners in API responses |
| companyId | String? → Company | |
| language | String, default "EN" | EN \| AR |
| ownerId | String → User | |
| visibility | String, default "PRIVATE" | PRIVATE (owner only) \| SHARED (both partners) |
| createdAt / updatedAt | DateTime | |

Indexes: `ownerId`, `companyId`.
Lifecycle: owner-only PATCH/DELETE; deleting a contact cascades application-side deletion of its Relationship edges.

## Relationship

Who-knows-who edges owned by a user. Not tenant-visible records themselves — path/introduction endpoints only traverse edges whose endpoint contacts the requester can see.

| Field | Type | Notes |
|---|---|---|
| id | String @id | |
| fromContactId / toContactId | String → Contact | |
| kind | String, default "colleague" | colleague \| client \| supplier \| investor \| friend \| partner \| other |
| strength | Int, default 3 | 1..5 |
| ownerUserId | String → User | |
| note | String? | |
| createdAt | DateTime | |

Indexes: `fromContactId`, `toContactId`.

## Opportunity

| Field | Type | Notes |
|---|---|---|
| id | String @id | |
| title | String | required |
| category | String, default "OTHER" | BUYER \| SELLER \| INVESTOR \| PARTNERSHIP \| INTERMEDIARY \| OTHER |
| description | String? | |
| requirements / offer | String? | structured fields used by the matching engine |
| budgetCents | Int? | integer minor units; decimal-safe |
| currency | String, default "SAR" | |
| location / timeline / source | String? | |
| status | String, default "OPEN" | OPEN \| MATCHED \| NEGOTIATION \| WON \| LOST \| ARCHIVED |
| priority | String, default "MEDIUM" | LOW \| MEDIUM \| HIGH \| URGENT |
| ownerId | String → User | |
| visibility | String, default "PRIVATE" | PRIVATE \| SHARED |
| contactId | String? → Contact | |
| createdAt / updatedAt | DateTime | |

Indexes: `ownerId`, `status`.
Lifecycle: owner-only edit/delete/share; sharing creates OpportunityCollaborator rows for the other partner(s) and is audited (`opportunity.share` / `opportunity.unshare`); deletion removes collaborators and Match rows referencing it.

## OpportunityCollaborator

| Field | Type | Notes |
|---|---|---|
| id | String @id | |
| opportunityId | String → Opportunity | |
| userId | String → User | |
| role | String, default "COLLABORATOR" | COLLABORATOR \| OBSERVER |
| createdAt | DateTime | |

Unique: `(opportunityId, userId)`. Maintained by the share endpoint.

## InboxItem

Captured incoming information. Original content is preserved verbatim.

| Field | Type | Notes |
|---|---|---|
| id | String @id | |
| channel | String, default "MANUAL" | MANUAL \| WHATSAPP \| VOICE \| EMAIL \| DOCUMENT |
| senderName | String | defaults "Unknown sender" |
| senderInfo | String? | phone / email / file name / account |
| subject | String? | |
| content | String | original message/content — required |
| originalRef | String? | webhook/message id or file name; **dedup + idempotency key** |
| status | String, default "NEW" | NEW \| PROCESSED \| ARCHIVED |
| contactId | String? → Contact | |
| ownerId | String → User | inbox items are owner-scoped, never shared |
| receivedAt / createdAt | DateTime | |

Indexes: `ownerId`, `status`.
Lifecycle: POST is idempotent per `(ownerId, originalRef)` — replays return the original row with `deduplicated: true`. AI extraction sets status to PROCESSED and creates Evidence.

## Evidence

Provenance record attached to any subject. **AI confidence is not verification.**

| Field | Type | Notes |
|---|---|---|
| id | String @id | |
| subjectType | String | CONTACT \| COMPANY \| OPPORTUNITY \| DEAL \| INBOX |
| subjectId | String | id of the subject |
| kind | String, default "note" | note \| document \| message \| transcription \| web |
| content | String | extracted/entered information |
| sourceRef | String? | pointer back to original message/doc/recording |
| origin | String, default "USER_PROVIDED" | AI_EXTRACTED \| USER_PROVIDED |
| status | String, default "UNVERIFIED" | UNVERIFIED \| VERIFIED \| DISPUTED \| OUTDATED |
| confidence | Int? | AI confidence 0..100 — informational only |
| reviewerId | String? | human who verified |
| verifiedAt | DateTime? | |
| createdBy | String | user id |
| createdAt | DateTime | |

Indexes: `(subjectType, subjectId)`, `status`.
Lifecycle: AI extraction always creates `UNVERIFIED` rows; PATCH records status + reviewerId + verifiedAt; DELETE restricted to the author.

## Task

| Field | Type | Notes |
|---|---|---|
| id | String @id | |
| title | String | required |
| notes | String? | |
| dueAt | DateTime? | |
| status | String, default "OPEN" | OPEN \| DONE |
| priority | String, default "MEDIUM" | LOW \| MEDIUM \| HIGH \| URGENT |
| assigneeId | String → User | |
| createdById | String → User | |
| relatedType / relatedId | String? | OPPORTUNITY \| CONTACT \| DEAL \| INBOX + id |
| createdAt / completedAt | DateTime | completedAt set/cleared by status change |

Index: `(assigneeId, status)`.
Lifecycle: only the assignee can complete/reopen; creator or assignee can edit/delete.

## Match

Deterministic matching results, persisted as suggestions.

| Field | Type | Notes |
|---|---|---|
| id | String @id | |
| opportunityAId / opportunityBId | String | ids sorted before storage |
| score | Int | 0..100 deterministic score |
| reasons | String, default "[]" | JSON: per-criterion {name, weight, matched, detail} |
| missing | String, default "[]" | JSON: missing information list |
| status | String, default "SUGGESTED" | SUGGESTED \| ACCEPTED \| DISMISSED |
| computedAt | DateTime | |

Unique: `(opportunityAId, opportunityBId)`.
Lifecycle: `GET /api/matches` upserts refreshed suggestions **only while status = SUGGESTED** — ACCEPTED/DISMISSED human decisions are never overwritten by recomputation. POST records a decision; ACCEPTED also flips both opportunities to status MATCHED.

## Deal

| Field | Type | Notes |
|---|---|---|
| id | String @id | |
| title | String | required |
| opportunityId | String? → Opportunity | |
| ownerId | String → User | |
| counterparty | String? | |
| valueCents | Int, default 0 | integer minor units |
| currency | String, default "SAR" | |
| status | String, default "ACTIVE" | ACTIVE \| WON \| SETTLED \| LOST |
| createdAt / closedAt | DateTime | closedAt set when status leaves ACTIVE |

Lifecycle: creation adds the owner as LEAD participant (sharePercent 100) and an EXPECTED ledger entry when value > 0. Owner-only PATCH. DELETE returns 409 when the ledger holds more than one entry (financial history) — otherwise removes ledger/participants/agreements with the deal.

## DealParticipant

| Field | Type | Notes |
|---|---|---|
| id | String @id | |
| dealId | String → Deal | |
| userId | String → User | |
| role | String, default "CONTRIBUTOR" | LEAD \| INTRODUCER \| CONTRIBUTOR |
| sharePercent | Int, default 0 | integer percent |
| createdAt | DateTime | |

Unique: `(dealId, userId)`.

## CommissionAgreement

| Field | Type | Notes |
|---|---|---|
| id | String @id | |
| dealId | String → Deal | |
| userId | String → User | |
| percent | Int | integer percent 0..100 |
| basis | String, default "collected" | collected \| earned |
| status | String, default "ACTIVE" | DRAFT \| ACTIVE \| SETTLED |
| createdAt | DateTime | |

Unique: `(dealId, userId)`. Set by the deal owner via `PUT /api/deals/[id]/ledger`; sums above 100 are rejected; each change appends an AGREEMENT ledger row.

## LedgerEntry — append-only

| Field | Type | Notes |
|---|---|---|
| id | String @id | |
| dealId | String → Deal | index |
| type | String | EXPECTED \| EARNED \| PAYMENT \| ADJUSTMENT \| NOTE \| AGREEMENT |
| amountCents | Int | integer minor units; 0 for NOTE/AGREEMENT |
| currency | String | |
| note | String? | |
| actorId | String → User | who appended it |
| createdAt | DateTime | |

Index: `dealId`.
Lifecycle: **append-only**. Created by `POST /api/deals/[id]/ledger` (EARNED requires an existing agreement, 409 otherwise) and by the agreement PUT. Never updated or deleted through the API; commission state is always recomputed from ledger sums at read time.

## Introduction

| Field | Type | Notes |
|---|---|---|
| id | String @id | |
| fromUserId | String → User | requester; rows are requester-scoped |
| targetContactId | String → Contact | person we want to reach |
| viaContactId | String → Contact | person who can introduce us |
| opportunityId | String? | |
| message | String? | |
| status | String, default "REQUESTED" | REQUESTED \| MADE \| ACCEPTED \| DECLINED |
| createdAt | DateTime | |

Creation validates that both contacts are visible to the requester and a real Relationship edge exists between via and target (422 otherwise) — no indirect discovery of private contacts.

## AuditLog — append-only

| Field | Type | Notes |
|---|---|---|
| id | String @id | |
| userId | String → User | actor |
| action | String | e.g. contact.create, opportunity.share, ledger.append, ai.query |
| entity | String | entity type name |
| entityId | String? | |
| meta | String, default "{}" | JSON payload |
| createdAt | DateTime | |

Index: `(entity, entityId)`.
Lifecycle: append-only; written by `audit()` in `src/lib/audit.ts` (failures log but never break the primary operation). Read via `GET /api/audit` (last 50, shared trail).

## Seed Data

`prisma/seed.ts` wipes all tables and inserts the two partners plus a realistic Gulf business dataset: 5 companies, 8 contacts (mixed PRIVATE/SHARED, EN/AR incl. Arabic names), 6 relationship edges, 5 opportunities (buyers/seller/investor/partnership, budgets in cents), 4 inbox items (WhatsApp ref `wa:msg:ABCD-9931`, voice note, manual note, document), 4 evidence rows (all lifecycle states exercised), 5 tasks, 2 deals (one WON with participants, 40%/20% agreements, EXPECTED/AGREEMENT/EARNED/PAYMENT ledger), 1 introduction, 3 audit entries. See docs/API.md for the commission math this produces.
