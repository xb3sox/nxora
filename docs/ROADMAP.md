# NEXORA — Roadmap

Phased delivery with honest statuses, plus ONE prioritized register of everything open. Task lifecycle: BACKLOG → READY → IN_PROGRESS → IN_REVIEW → VERIFIED → DONE (+ BLOCKED). Companion status: [PROGRESS.md](PROGRESS.md).

## Phases

**Phase 0 — Discovery & due diligence — DONE.** Repo audit, stack assessment, CRM comparison (D1: keep Next.js), brand strategy, UX research, data model/security assessment, engineering constitution.

**Phase 1 — Foundation — DONE.** Brand + design system (IBM Plex Sans + IBM Plex Sans Arabic + Geist Mono — no Inter), auth session, navigation (4 groups, 9 views), EN/AR i18n with native RTL, database foundation, permission-aware API contracts.

**Phase 2 — Core CRM & network — DONE.** Contacts/companies, relationships with privacy-filtered edges, audited share/unshare, opportunities (categories, structured requirements/offer, integer minor-unit budgets), tasks, permission-aware global search.

**Phase 3 — Capture & Inbox — DONE.** Quick Capture, unified Inbox (MANUAL/WHATSAPP/TELEGRAM/VOICE/EMAIL/DOCUMENT), idempotent `originalRef` capture, source preservation. Connector bridge shipped (WhatsApp QR/pairing + Telegram via connector service :3031); the official WhatsApp Business Cloud API webhook remains BLOCKED on Meta credentials (human decision).

**Phase 4 — Intelligence — DONE.** AI extraction (strict JSON, UNVERIFIED evidence), deterministic matching engine with live recompute on opportunity POST/PATCH, relationship paths, permission-aware streaming AI assistant. Voice-note ASR **is wired** (`/api/inbox/voice` + `/api/inbox/image` vision) — correcting the old "not wired" note; external ASR/Arabic capability depends on the provider credentials decision.

**Phase 5 — Commercial operations — DONE.** Deal Room, participants, commission agreements, append-only ledger, exact integer commission math, 409 delete guard. External payment integrations out of scope by mandate.

**Phase 6 — Production readiness — PARTIAL.**

| Item | Status |
|---|---|
| Security controls (SECURITY.md) | DONE — server-side authz, HMAC session + access code, audit, idempotency, immutable ledger, AI controls; production fails closed without required env secrets; connector hardening (constant-time auth, traversal guards, CORS allowlist) |
| Sign-in rate limiting | DONE (10/5 min → 429) |
| Automated backup + restore drill | DONE + scheduled daily (03:00 Asia/Riyadh) |
| Self-provisioning deploy | DONE — verified by fresh-clone simulation (D15) |
| Platform publish re-run | PENDING (user action — fixes shipped) |
| Monitoring / alerting / SLOs | PARTIAL — `/api/health` shipped; error tracking/uptime not wired |
| Test suite + CI | BLOCKED (environment; largest MC blocker) |
| Endpoint-wide rate limiting, CSRF token, revocable sessions | OPEN (P1/P2 below) |

## Next-steps register (single, prioritized)

### P0 — production blockers
| # | Item | Type |
|---|---|---|
| 1 | Automated test suite (unit: matching engine, money math; E2E: privacy boundaries, deal flows) + CI (lint + tsc + smoke probes) | Environment-blocked; retires MC's top blocker (impact 95) |
| 2 | Re-run platform Publish; confirm production 200s (build chain verified locally) | User action |

### P1 — high value
| # | Item | Notes |
|---|---|---|
| 3 | Row-level delete/archive affordances using existing DELETE endpoints | M3 (audit) — routes exist, UI absent |
| 4 | Persistent rate limiting (DB/file-backed, survives restarts) + endpoint-wide limiter | Sign-in limiter is in-memory only |
| 5 | Revocable sessions (invalidate before token expiry) | Currently valid until exp |
| 6 | WhatsApp Business Cloud API credentials | Human decision (Meta app + phone + verify token) |
| 7 | Arabic-capable ASR service credentials/confirmation | Human decision; code path verified |
| 8 | Merge landing Showcase + Integrations sections | Both pitch channels — one section is enough |
| 9 | Normalize opportunity `timeline` values | Seed mixes "2027"/"Immediate"/"الربع الأول 2027"/"H1 2027"/"Rolling"; needs an enum + migration |
| 10 | Connector socket.io per-connection ticket auth | QR credential flows over socket; CORS allowlist + fail-closed token shipped; ticket binds room join to an authenticated API call |

### P2 — polish & hygiene
| # | Item | Notes |
|---|---|---|
| 11 | Cursor pagination before data growth | M4 |
| 12 | SSE single refresh orchestrator (replace polling shell: 30s dashboard/tasks, 20s connections, 3s inbox) | M5 — accepted at current scale |
| 13 | Dead-code sweep: marketing PrinciplesStrip/Operators/CapabilityStats (unrendered) + ~30 scaffold packages + 27 unused ui components | M10 — coupled: unused ui comps import the packages; scaffold policy keeps them until decision |
| 14 | People/Channels cards: last-activity timestamps | Needs semantic data (deferred) |
| 15 | Match-reason chips bilingual label map (English labels render in AR) | QA 2026-11-19 |
| 16 | Human sign-off on passwordless access-code sign-in for production | MC gate g-release-approval dependency |
| 17 | Error tracking / uptime monitoring decision | Lightweight in-MC counter vs third-party |
| 18 | Brand validation: domain availability + trademark search | Human action (BRAND validation pending) |
| 19 | OG/Twitter image + `metadataBase` for marketing | Needs founder-supplied domain/asset |
| 20 | Off-site backup storage | Snapshots currently same-host |

### P3 — nice to have
| # | Item | Notes |
|---|---|---|
| 21 | MC panel i18n (currently English-only dev tool) | Documented trade-off |
| 22 | Legacy `#386BFF` splash inside `/app` palette migration | Cosmetic |
| 23 | Native AR review of public marketing strings | Currently dictionary-sourced |
| 24 | WhatsApp ToS risk: monitor Baileys breakage, plan Cloud API cutover | Ongoing watch (T1/T5) |

### Deferred by design (not defects)
UX-015 footer chrome · UX-016 AI 4-turn context budget (disclosed) · M4/M5 scale decisions · M10 churn-vs-gain trade-off. See PROGRESS.md.
