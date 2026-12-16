# NEXORA — Database Schema Reference

Source of truth: `prisma/schema.prisma` (SQLite via Prisma 6). Database file: `db/custom.db`. **32 models**: 17 core product + 2 auth/ops (SessionRecord, RateLimitBucket) + 2 connector (IntegrationConnection, WatchedSource) + 11 Mission Control (`Mc*` — condensed below).

Global conventions:

- IDs are Prisma `cuid()` strings; timestamps `DateTime` (`createdAt` default now; `updatedAt` auto-touch where present).
- **Money is integer minor units** (halalas for SAR, cents otherwise): `budgetCents`, `valueCents`, `amountCents`. Never floats.
- Enum-like values are plain `String` columns with documented allowed values (SQLite has no native enums).
- JSON stored in `String` columns (`tags`, `reasons`, `missing`, `meta`, `triage`, `scopeKeys`, …) and parsed at the application boundary.
- `LedgerEntry` and `AuditLog` are **append-only** — enforced at the API layer (AGENTS.md R3).

## Entity overview

```
User 1─* Company, Contact, Opportunity, InboxItem, Deal, Task, IntegrationConnection
Contact *─1 Company          Contact *─* Contact (via Relationship)
Opportunity *─1 Contact      Opportunity *─* User (via OpportunityCollaborator)
Deal *─? Opportunity         Deal 1─* DealParticipant / CommissionAgreement / LedgerEntry
IntegrationConnection 1─* WatchedSource
InboxItem *─? Contact        Evidence ──(subjectType+subjectId)──▶ any subject
Introduction ──▶ target Contact + via Contact          AuditLog *─1 User
Match (opportunityAId, opportunityBId unique)
```

## Product models

**User** — `id`, `email` (unique), `name`, `title` (default "Partner"), `hue` (avatar hue), `webhookToken?` (unique — personal ingestion token `nxt_…`, lazily provisioned), timestamps. Relations to all owned entities.

**UserPrefs** (D19) — `userId` (unique), `autoSyncSources` (default true — background source re-discovery on link + stale lists), `defaultWatchMode` (default ALL — applied to newly discovered chats), `autoCreateContacts` (default true — channel senders reconciled into People), `defaultCaptureChannel` (default MANUAL — Quick Capture preselect), `notifyOverdueTasks` / `notifyNewCaptures` (default true — bell-menu notification kinds), timestamps. **Lazy-provisioned on first read with schema defaults** — no setup screens; auto-saved from Settings (optimistic UI, no save button).

**SessionRecord** (D20) — `id` (jti embedded in the v2 session token), `userId`, `createdAt`, `expiresAt`, `revokedAt?`, `lastSeenAt?` (throttled 5-min liveness signal), `ip?`. Index `(userId, expiresAt)`. Makes sessions revocable: verification requires the record to be live, so sign-out / revoke kill a token before its 30-day expiry. GC: probabilistic cleanup of records dead > 7 days on sign-in.

**RateLimitBucket** (D20) — `key` (id — `signin:<ip>` / `api:<userId>` / `webhook:<ip>` / …), `count`, `resetAt`, `updatedAt`. Persistent fixed-window rate-limit counters; consumed by one atomic `INSERT … ON CONFLICT DO UPDATE … RETURNING` upsert (`src/lib/rate-limit.ts`); survives restarts; fails open on DB error; stale buckets (>24 h) swept opportunistically (~1% of calls).

**Company** — `name`, `industry?`, `location?`, `website?`, `ownerId`, `visibility` default SHARED (PRIVATE | SHARED), timestamps.

**Contact** — `name`, `title?`, `email?/phone?/city?`, `tags` (JSON array), `notes?` (**owner-only**, masked for non-owners), `companyId?`, `language` (EN | AR), `source?` (WHATSAPP | TELEGRAM — channel attribution, D19; null = manually created), `externalRef?` (`wa:<jid>` | `tg:<id>` — stable channel id), `ownerId`, `visibility` default PRIVATE, timestamps. Indexes `ownerId`, `companyId`; unique `(ownerId, externalRef)` (channel-sourced identities dedupe per owner). Human-entered names/phones are never overwritten by channel data; channel display names win only for channel-sourced contacts.

**Relationship** — `fromContactId`, `toContactId`, `kind` (colleague|client|supplier|investor|friend|partner|other), `strength` (1..5), `ownerUserId`, `note?`. Edges are only traversed by path/introduction endpoints when BOTH endpoint contacts are visible to the requester.

**Opportunity** — `title`, `category` (BUYER|SELLER|INVESTOR|PARTNERSHIP|INTERMEDIARY|OTHER), `description?`, `requirements?/offer?` (matching-engine inputs), `budgetCents?`, `currency` (SAR), `location?/timeline?/source?`, `status` (OPEN|MATCHED|NEGOTIATION|WON|LOST|ARCHIVED), `priority` (LOW|MEDIUM|HIGH|URGENT), `ownerId`, `visibility`, `contactId?`, timestamps. Indexes `ownerId`, `status`. `source` is free text: a capture channel key (`whatsapp`, `email`…), a user's own wording, or — for an ad stored by the Haraj collector (D67/D68: a for-sale ad as SELLER, a wanted ad as BUYER) — the listing URL `https://haraj.com.sa/<id>/[<slug>/]`, which is also its de-duplication key.

**OpportunityCollaborator** — `opportunityId`, `userId`, `role` (COLLABORATOR | OBSERVER); unique `(opportunityId, userId)`; maintained by the share endpoint.

**InboxItem** — `channel` (MANUAL|WHATSAPP|TELEGRAM|VOICE|EMAIL|DOCUMENT), `senderName` ("Unknown sender"), `senderInfo?`, `subject?`, `content` (original preserved verbatim), `originalRef?` (**dedup + idempotency key**), `status` (NEW|**PROCESSING**|PROCESSED|ARCHIVED), `triage?` (JSON from the AI layer — never a human verdict: `{ kind, urgency, summary, entities[], suggestedActions[] }`), `contactId?`, `ownerId` (owner-scoped, never shared), `receivedAt`, `createdAt`. Indexes `ownerId`, `status`.

**IntegrationConnection** (connector) — `ownerId`, `provider` (WHATSAPP | TELEGRAM_BOT), `status` (DISCONNECTED|LINKING|CONNECTED|ERROR), `phone?` (WhatsApp number or Telegram bot username), `accountName?`, `lastError?`, `connectedAt?`, `lastSyncAt?`, timestamps. Index `ownerId`.

**WatchedSource** (connector) — `connectionId`, `externalId` (WhatsApp JID / Telegram chat id), `name`, `type` (GROUP | DM), `mode` (ALL | MENTIONS | SUMMARY), `enabled`, `lastMessageAt?`, timestamps. Unique `(connectionId, externalId)`.

**Evidence** — `subjectType` (CONTACT|COMPANY|OPPORTUNITY|DEAL|INBOX), `subjectId`, `kind` (note|document|message|transcription|web), `content`, `sourceRef?`, `origin` (AI_EXTRACTED | USER_PROVIDED), `status` (UNVERIFIED|VERIFIED|DISPUTED|OUTDATED) — **AI confidence is NOT verification**, `confidence?` (0..100, informational), `reviewerId?`, `verifiedAt?`, `createdBy`, `createdAt`. Indexes `(subjectType, subjectId)`, `status`.

**Task** — `title`, `notes?`, `dueAt?`, `status` (OPEN | DONE), `priority`, `assigneeId`, `createdById`, `relatedType?/relatedId?` (OPPORTUNITY|CONTACT|DEAL|INBOX), `createdAt`, `completedAt?`. Index `(assigneeId, status)`. Assignee-only completion; creator-or-assignee edit/delete.

**Match** — `opportunityAId/opportunityBId` (sorted before storage), `score` (0..100), `reasons` (JSON per-criterion `{name, weight, matched, detail}`), `missing` (JSON list), `status` (SUGGESTED|ACCEPTED|DISMISSED), `computedAt`, `outreach?` (SENT|INTERESTED|NOT_INTERESTED — what a partner recorded about telling the linked contact, D72; set only by PATCH `/api/matches`, never by the engine, carried over when a recompute re-inserts the suggestion), `outreachAt?` (when `outreach` was last set). Unique `(opportunityAId, opportunityBId)`. Recomputation upserts **only while SUGGESTED** — human decisions never overwritten; ACCEPTED flips both opportunities to MATCHED.

**Deal** — `title`, `opportunityId?`, `ownerId`, `counterparty?`, `valueCents`, `currency`, `status` (ACTIVE|WON|SETTLED|LOST), `createdAt`, `closedAt?` (set when leaving ACTIVE). Creation adds the owner as LEAD participant (100%) + an EXPECTED ledger entry when value > 0; DELETE → 409 when the ledger holds > 1 entry.

**DealParticipant** — `dealId`, `userId`, `role` (LEAD|INTRODUCER|CONTRIBUTOR), `sharePercent`. Unique `(dealId, userId)`.

**CommissionAgreement** — `dealId`, `userId`, `percent` (0..100), `basis` (collected | earned), `status` (DRAFT|ACTIVE|SETTLED). Unique `(dealId, userId)`; set by the deal owner; each change appends an AGREEMENT ledger row.

**LedgerEntry — append-only** — `dealId`, `type` (EXPECTED|EARNED|PAYMENT|PAYOUT|ADJUSTMENT|NOTE|AGREEMENT), `amountCents` (0 for NOTE/AGREEMENT), `currency`, `note?`, `actorId`, `createdAt`. No update/delete endpoints exist; commission state is recomputed from ledger sums at read time; EARNED requires an existing agreement (409). Settlement math: COLLECTED = Σ PAYMENT, EARNED = Σ EARNED, PAID OUT = Σ PAYOUT (money disbursed to partners — distinct from collection), OUTSTANDING PAYOUT = EARNED − PAID OUT; a deal is "Settled" only when EARNED > 0 and PAID OUT ≥ EARNED.

**Introduction** — `fromUserId` (requester-scoped), `targetContactId`, `viaContactId`, `opportunityId?`, `message?`, `status` (REQUESTED|MADE|ACCEPTED|DECLINED). Creation validates both contacts visible + a real Relationship edge (422) — no indirect discovery.

**AuditLog — append-only** — `userId`, `action` (e.g. contact.create, opportunity.share, ledger.append, ai.query, connections.link, integrations.token.rotate), `entity`, `entityId?`, `meta` (JSON, **redacted server-side** — private record names never cross the API), `createdAt`. Index `(entity, entityId)`.

## Mission Control models (condensed)

Ten `Mc*` tables persist delivery/readiness state in the same SQLite DB (source of truth; survives restarts; never conversation memory):

- **McProduct** — singleton (`key` unique): name, tagline, `currentActivity`, `codeVersion` (fingerprint at last reconcile), `lastReconciledAt`, `lastAuditWatermark`.
- **McArea** — lifecycle domain (`key`, `name`, `sortOrder`); unique `(productId, key)`.
- **McMilestone** — `status` (COMPLETE_VERIFIED|IMPLEMENTED_UNVERIFIED|IN_PROGRESS|BLOCKED|NOT_STARTED|UNKNOWN|NOT_APPLICABLE), `weight`, `ownerType` (AGENT|HUMAN|JOINT), `acceptanceCriteria`/`dependencies`/`scopeKeys` (JSON — scopeKeys drive evidence staleness + regression scope).
- **McTask** — milestone task list (`status` DONE|IN_PROGRESS|NOT_STARTED|BLOCKED|NOT_APPLICABLE).
- **McEvidence** — justification artifact: `kind` (POC_RUN|CODE_INSPECTION|DOC|SCREENSHOT|TEST_RUN|PROBE), `result` (PASS|PARTIAL|FAIL|UNKNOWN), `environment`, `reference?`, `scopeKeys`, `status` (CURRENT | OUTDATED).
- **McVerification** — independent machine-run probe record (never the building agent vouching for itself): `probeKey`, `result` (PASS|FAIL|SKIP|ERROR), optional `milestoneId`/`gateId`.
- **McBlocker** — `impactScore` 0..100, `criticality`, `blocksProduction`, `externalDependency`, `status` (OPEN|IN_PROGRESS|RESOLVED|WAIVED).
- **McReleaseGate** — mandatory release gates; `status` (PASS|FAIL|PARTIAL|UNVERIFIED|NOT_APPLICABLE), `requiresHumanApproval`, immutable `approvedBy/approvedAt`.
- **McStatusChange** (append-only history) and **McActivity** (feed: VERIFICATION|STATUS_CHANGE|RECONCILIATION|BLOCKER|GATE|NOTE|AUDIT_DETECTED).
- **McErrorEvent** (D30) — lightweight error-tracking ring buffer: `kind` (API|CLIENT), `method?`, `path`, `status?`, `message`, `userAgent?`, `createdAt`. Cap 200 rows / 7-day retention, pruned in-band on insert. API rows come only from server capture (instrumentation `onRequestError` + `handleError`); CLIENT rows only from the signed-in browser reporter — the feed cannot be forged.

Mission Control behavior: [ARCHITECTURE.md](ARCHITECTURE.md) §12 — Mission Control (opt-in dev tooling).

## Seed data

`prisma/seed.ts` (wipes all tables, pinned principal ids so sessions survive reseeds) inserts a realistic Gulf business dataset: **2 partners** (Ibrahem Darmosh, Basem Sufan), **14 companies**, **29 contacts** (mixed PRIVATE/SHARED, EN/AR), **45 relationships**, **12 opportunities** (all categories, deterministic-matchable pairs), **14 inbox items** (WhatsApp/Telegram/voice/email/document refs), evidence across all lifecycle states, **10 tasks**, **2 deals** (participants, 40%/20% commission agreements, full ledger history), 2 introductions, audit entries, and **3 curated matches** (1 ACCEPTED + 2 SUGGESTED, structured criterion keys). The seed then runs the write path's `recomputeMatchesForPartners` once (D60), so the stored SUGGESTED rows are the engine's full set (7 on the current dataset since the D72 suggestion rule; 27 before it) and the ACCEPTED decision is left as seeded. `prisma/seed-mission-control.ts` rebuilds the MC baseline (11 areas, 43+ milestones, 11 gates) — touches only `Mc*` tables.

Rebuild: `bun run db:seed`.
