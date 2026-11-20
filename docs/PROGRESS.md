# NEXORA — Progress & Quality State

Living status record: what is verified, what the quality state is, what remains. Verification classes per AGENTS.md. Deep scenario detail is in git history (deleted POC/QA session logs) — this file keeps the durable verdicts.

## Current verified state (2026-11-19)

- **Static gates**: `bunx tsc --noEmit` 0 errors repo-wide; `bun run lint` clean.
- **Runtime**: `/api/health` 200 (db connected); dev script auto-provisions + seeds (`bun prisma/provision.ts && next dev`); dev-only self-heal (`src/lib/bootstrap.ts ensureSeeded()`) restores an empty DB on first session call.
- **Sign-in**: partner roster + access code (`nexora` in dev); wrong code → inline error; 429 after 10 attempts/5 min; header-token transport works cookie-less.
- **Core loop verified end-to-end**: Quick Capture → Inbox → auto-process → AI structured draft (confidence displayed) → Verify/Dispute inline → **Create opportunity from draft** → live engine matches appear (recompute on POST/PATCH) → accept/dismiss (persisted, never overwritten) → deal settlement math exact (integer halalas).
- **Nav IA (DOM-verified)**: Workspace (Command Center, Inbox, Opportunities, Deals, Follow-ups) · Network (People, Channels) · Assistant (Nexora AI) · System (Settings). Evidence view removed (verification lives in the Inbox draft panel).
- **Width system (DOM-measured)**: single tier — `PageContainer` `max-w-[1440px]` + `p-4 md:p-6` on all 9 views (0px variance at 1440, uniform cap at 1920); inner reading columns: Settings body `max-w-3xl`, AI chat `max-w-3xl`. ⚠️ Correction: an earlier session log claimed a "2-tier 1600px/5xl" system and "inbox items-start + 36px name row" — both FALSE (actual: items-center, 34px ChannelTile, p-3.5). Trust this file.
- **AI**: token streaming (`stream:true` → text/plain deltas, TTFB ~0.9s), inline markdown rendering, error turns styled destructive + Retry and excluded from model context; AR answers use Arabic-Indic numerals (prompt-enforced rule in `/api/ai`; live-verified 2026-11-20: “لديك ٥ فرص… ١٥٬٥٠٠٬٠٠٠ ريال”).
- **Responsive/RTL/dark**: 390/768/1024/1280/1440/1920 × EN/AR × light/dark sweeps — zero horizontal overflow; native RTL mirror; dark parity.
- **Backup/restore**: DONE + scheduled (daily 03:00 Asia/Riyadh) — see SECURITY.md §10. Sign-in rate limiting DONE (endpoint-wide limiting absent — honest).
- **Landing**: 9 sections (PrinciplesStrip/Operators/CapabilityStats removed from render; files retained as dead-code candidates).
- **Visual consistency batch (2026-11-19, browser-verified, independently reviewed)**: Arabic-Indic digits unified in AR mode (`localDigits` helper — tab counts, ScoreRing, result/legend counts, match badges, bell badge, follow-ups ring/ratio/rhythm-legend/completed counts, deals agreement/ledger/percent chips, KPI hints incl. review fixes); inner eyebrow tier standardized (11px/500/0.14em across content-area eyebrows incl. form dialogs; sidebar nav group labels deliberately 10px/600 — different pattern); Follow-ups zero-count legend muted + duplicate section counts removed; money renders immediately (no count-up, no phantom fractions — counts keep animation); relative timestamps on opportunity + deal cards; dark-mode contrast AA (visibility labels 16.74:1, footer tagline 4.99:1, avatar initials ≥4.68:1); KPI tile hints filled; landing hero badge single-line at 390; search placeholder covers people/opportunities/deals (fits, no double ellipsis); mobile nav edge fades (RTL-safe symmetric mask); static AR labels use Arabic-Indic digits (٢٤ ساعة، آخر ٥٠ إجراءً).
- **Security hardening (2026-11-19)**: production fails closed without `NEXORA_SESSION_SECRET`, `NEXORA_ACCESS_CODE`, `NEXT_INTERNAL_SERVICE_TOKEN` (dev keeps defaults); connector auth constant-time; connectionId traversal guards at all 9 boundaries; webhook token via Bearer (query kept for compat); connector CORS allowlist (`CONNECTOR_ALLOWED_ORIGINS`).
- **Dependencies**: next 16.1.7 (RSC deserialization DoS fixed), zod 4.6.7, next-auth removed (unused, 2 critical advisories); package renamed `nexora@1.0.0`.
- **i18n remediation batch (2026-11-20, browser-verified AR+EN)**: matching engine now emits stable keys+params (`matching.ts`) rendered bilingually at display time (`matching-i18n.ts`) — AR Command Center match chips/details/missing-info/next-action fully Arabic with Arabic-Indic digits and ر.س (legacy pre-rendered English rows degrade gracefully; recompute refreshes them; seed emits structured shape); deal-sheet numerals (percents, ledger line numbers, split totals) localized + basis labels (محصّلة/مكتسبة) + natural Arabic plural counts (اتفاقيتان، ٤ قيود); dialog placeholders localized (budget ٠, الرياض, tags, SAR→ر.س selects); sr-only Close (dialog/sheet) + Main-navigation aria localized; known server errors localized client-side (`serverMessage` in api-client/AI/sign-in — 429 toast verified live in AR); landing ↔ app language unified on one `nexora-lang` key (verified both directions); 49 dead global dict keys + 3 dead local strings removed.

## QA verdict

**No known P0/P1 defects remain open.** Independent audits (2026-11-16→19) found and browser-verified fixes for: broken sign-in (500), stale seed identities, mobile/tablet overflow, matching-engine dead path + fabricated seed scores, match queue cap, Inbox NEW count mismatch, Evidence IDOR, matches ownership, session fallback secret, audit meta leakage, impersonation switcher, ~40 i18n leaks, token drift, marketing CTA dead-ends, deal-split stranding, AI raw markdown + error handling, nav a11y (icon rail had no accessible names at 768–1023px), task edit/delete, and more (full registers in git history). VLM design rating after fixes: 7.5/10.

**P2 polish backlog (open)**: opportunity `timeline` seed values mixed ("2027"/"Immediate"/"الربع الأول 2027"/"H1 2027"/"Rolling"); People/Channels cards lack last-activity timestamps (needs semantic data — deferred); connector socket.io lacks per-connection ticket auth (CORS allowlist + fail-closed token shipped; ticket = defense in depth). (Resolved 2026-11-20: match-reason chips/details/next-action now render Arabic in AR via the matching-i18n renderer.)

## Scenario verification summary (12 mandate scenarios)

9 PASS · 2 PARTIAL · 1 now resolved: privacy boundaries both directions; share-retaining-ownership; collaboration + audit; document→traceable evidence; matching with explanations; relationship paths; exact commission math; history preservation; webhook idempotency. PARTIAL: real WhatsApp Cloud API webhook (needs Meta credentials); live Arabic ASR is wired (`/api/inbox/voice`) but external service credentials are a human decision. Backups/restore drill: executed + scheduled (was NOT EXECUTED pre-2026-11-15).

## Mission Control (latest verified run)

14 probes → **12 PASS / 2 FAIL** (no test suite, no CI — the two honest gaps). Status honestly **"Not production ready"** with visible blockers. Detail: MISSION_CONTROL.md.

## Known limitations

1. No automated test suite / CI (largest blocker, impact 95) — environment-blocked.
2. No production build proof in-sandbox (build chain itself verified by fresh-clone simulation).
3. Sign-in rate limiting is per-process in-memory (resets on restart); no endpoint-wide rate limiting. Session cookie is `SameSite=None; Partitioned` (sandbox preview requirement) with no CSRF token — Origin-check/CSRF hardening required before multi-user.
4. No revocable sessions (token valid until expiry).
5. Error tracking / uptime monitoring not wired (health endpoint shipped).
6. Off-site backup storage not configured (snapshots on same host).
7. External credentials pending human decisions: WhatsApp Cloud API, Arabic ASR service.
8. MC panel is English-only (dev tool — acceptable, documented).

## Deferred by design

- **UX-015**: footer tagline + v1.0 chip on every screen — kept deliberately (deployment identity, required sticky footer).
- **UX-016**: AI context budget — client sends last 4 turns (server caps at 6); disclosed via composer tooltip rather than re-architected.
- **M4 pagination**: lists capped by scroll containers — fine at SQLite two-partner volumes; cursor pagination before data grows.
- **M5 polling shell**: 30s dashboard/tasks, 20s connections, 3s inbox sweep — accepted at single-instance scale; SSE orchestrator is the recorded next step.
- **Dead deps/components (M10)**: removal risks import churn for zero user-visible gain; documented, swept later.
