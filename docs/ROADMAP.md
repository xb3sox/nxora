# NEXORA — Roadmap

Phased delivery from the product mandate, with honest status per phase. Verification evidence: [POC_TEST_RESULTS.md](POC_TEST_RESULTS.md) and [PROGRESS.md](PROGRESS.md). Task lifecycle: BACKLOG → READY → IN_PROGRESS → IN_REVIEW → VERIFIED → DONE (plus BLOCKED).

## Phase 0 — Discovery and Due Diligence — DONE

Repository audit and baseline; stack/architecture assessment and CRM comparison (Frappe/EspoCRM/Twenty evaluated; decision D1 to keep Next.js); brand and product strategy; UX direction; data model and security assessment; engineering constitution (AGENTS.md); documentation and roadmap consolidation.

## Phase 1 — Foundation — DONE

Brand implementation and design system (palette, Inter + IBM Plex Sans Arabic, logo mark, light/dark); auth session (cookie `nexora_uid`, partner switch, sign out); navigation (10 modules, sidebar + mobile pills + Cmd/Ctrl+K); Arabic/English i18n with RTL; database foundation (16 models, SQLite via Prisma); API contracts (permission-aware routes); ownership and permissions (PRIVATE/SHARED, owner-only mutations, masked private notes).

## Phase 2 — Core CRM and Network — DONE

Contacts and companies (create/edit/delete, tags, EN/AR contacts); relationships (kind, strength, notes) with privacy-filtered edges; sharing and permissions (audited share/unshare); opportunities (categories, structured requirements/offer, budget in minor units, status/priority); activities (tasks) and global permission-aware search.

## Phase 3 — Capture and Inbox — DONE, with documented integration gap

Quick Capture; Unified Inbox (channels MANUAL | WHATSAPP | VOICE | EMAIL | DOCUMENT); idempotent capture on `originalRef`; capture status lifecycle; source preservation (sender, senderInfo, content, originalRef).

**Limitation**: WhatsApp Business Cloud API real webhook integration is NOT connected — requires Meta app credentials and webhook verification. Capture from WhatsApp is represented via simulated capture with preserved `wa:msg:*` refs. Document/file capture is represented as content + metadata (no binary file upload storage implemented). Voice capture is represented as an item with transcription evidence (live speech-to-text not wired; see Phase 4 note).

## Phase 4 — Intelligence — DONE, with documented integration gap

AI extraction (strict JSON from inbox content; confidence informational); Evidence management and verification workflow (UNVERIFIED → VERIFIED/DISPUTED/OUTDATED with reviewer + date); deterministic matching engine (7 weighted criteria, threshold 40, explainable reasons/missing/next action, decision persistence that never overwrites human decisions); relationship paths (BFS depth ≤ 2 over visible edges); Nexora AI assistant (permission-aware context, fact/assumption discipline, no autonomous approvals).

**Limitation**: live speech-to-text (ASR) for voice recordings is not wired in this build; the Arabic voice scenario is represented with seeded transcription evidence (POC #5 PARTIAL).

## Phase 5 — Commercial Operations — DONE, external payments out of scope

Deal Room (deals, participants LEAD/INTRODUCER/CONTRIBUTOR); commission agreements (integer percent, collected/earned basis, owner-only, ≤ 100% validation); append-only transaction ledger (EXPECTED/AGREEMENT/EARNED/PAYMENT/ADJUSTMENT/NOTE); commission math from ledger sums with `percentOf`; deal deletion blocked when history exists (409); Command Center commission summary.

**Out of scope (by mandate)**: external payment integrations (payment gateways/bank feeds) — not implemented.

## Phase 6 — Production Readiness — PARTIAL

| Item | Status |
|---|---|
| Security review | DONE as documented controls (docs/SECURITY.md): server-side authz, validation, audit, idempotency, immutable ledger, AI controls |
| RTL/LTR validation, light/dark, responsive (1280px, 390px) | VERIFIED (browser; docs/PROGRESS.md) |
| Production deployment | PENDING — `bun run build` not runnable in this sandbox; deployment docs not written |
| Monitoring / alerting / SLOs | PENDING |
| Automated backup + restore execution | PENDING (procedure documented in SECURITY.md; scenario #12 NOT EXECUTED) |
| Performance testing, E2E test suite | PENDING (manual scenario verification only) |
| Rate limiting, CSRF token, password auth | PENDING decisions (docs/SECURITY.md §12) |

## Next Steps (prioritized)

1. Connect WhatsApp Business Cloud API webhook (BLOCKED on Meta credentials) and wire capture idempotency end-to-end with the real service.
2. Wire live speech-to-text for voice notes (ASR service decision + Arabic support check).
3. Execute backup/restore drill in a non-production environment; add automated backup schedule.
4. Decide and implement authentication hardening if scope grows beyond two partners (password/OAuth + rate limiting + CSRF token).
5. Complete brand validation: domain availability and trademark search for NEXORA (human action).
6. Add automated test suite (unit for matching engine + money math; E2E for privacy boundaries and deal flows) and a CI pipeline running lint + `bunx tsc --noEmit` + tests.
7. Production deployment path: standalone build outside the sandbox, environment config, monitoring.
