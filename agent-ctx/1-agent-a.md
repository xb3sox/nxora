# Task 1 — Agent A (D41 parallel group)

Task ID: 1 · Agent: A · Date: 2026-11-21 · Repo: /home/z/my-project (branch main)

Sub-tasks: 1-a feat-dashboard TopBar view title · 1-b sec-scanning dependency audit · 1-c docs-runbook operational runbook.

## 1-a) Reactive view title in the TopBar — DONE

File changed: `src/components/nexora/app-shell.tsx` (TopBar component only).

- Added `view` to TopBar's `useNexora()` destructure; compute `const current = NAV_FLAT.find((n) => n.key === view)` (same pattern as MainColumn).
- Inserted a visual title `<p>` as the first child of the `<header>`, before the flex-1 spacer:
  `hidden min-w-0 truncate text-[13px] font-medium text-foreground md:block` + `lang === "ar" && "font-arabic"`.
- Breakpoint decision (documented in a code comment): hidden below `md` because MobileNav (`md:hidden`) already names the active view there with a labeled pill and the xs topbar is icon-dense; visible from `md` up, where the sidebar rail is icon-only at md–lg — the topbar title becomes the primary view-context label (D24 retired eyebrows; this is the only view-context label now). No uppercase, no tracking; Arabic renders via `font-arabic` (labels come from the existing nav dictionaries).
- `<main>` keeps its aria-label — the title is visual only, no ARIA duplication.
- Browser-verified (agent-browser, signed in with dev code): instant update on view switch (Command Center → Inbox → Settings), language switch (صندوق الوارد, ibmPlexArabic applied, dir=rtl), hidden at 390px (display:none, MobileNav block), visible at 900px rail mode (rail labels display:none, sidebar 64px — title is the only label), 13px measured, no topbar overflow, no console/page errors.

## 1-b) Dependency vulnerability scanning — DONE

- Ran `bun audit` (full) and `bun audit --prod` (bun 1.3.14), captured output to /tmp/audit-{full,prod}.txt.
- Full: **90 vulnerabilities (4 critical, 53 high, 29 moderate, 4 low)**. Prod: **83 (4 critical, 48 high, 27 moderate, 4 low)**. Delta = 7 dev-only advisories (eslint's flatted ×2, js-yaml ×4, @humanfs/node ×1).
- Triage (no upgrades applied — both direct-dep fixes need package.json changes + restart window; package.json is lead-owned):
  - next 16.1.7 < 16.2.5 (37 advisories incl. 4 critical RCE) — deferred to owner; applicability verified in code: no middleware (auth = in-route requireUser), no Server Actions, no rewrites, no `use cache`, only next/image usage is `unoptimized` (QR), Linux host. Cache-poisoning class remains theoretically applicable (self-hosted standalone + static marketing page).
  - sharp 0.34.5 < 0.35.0 (3 high, libvips/libheif/librsvg) — deferred; no optimized image pipeline in use.
  - zod < 4.6.6 (1 high) — no action: direct zod is 4.6.7 (patched); vulnerable 4.3.5 is pinned inside eslint-plugin-react-hooks (lint tooling only).
  - prisma › @prisma/config tree (effect ×2, defu, deepmerge-ts — 4 high) — accepted: CLI/build-time machinery, not request path.
  - shadcn CLI tree (postcss, nanoid, source-map-js, minimatch, brace-expansion, picomatch, browserslist, ajv, @babel/core) — deferred: recommend moving shadcn (a bin CLI, never runs deployed) from dependencies → devDependencies; one line, removes most of the prod count.
- CI lane: added `deps-audit` job to `.github/workflows/ci.yml` (checkout + setup-bun + `bun install --frozen-lockfile` + `bun run db:generate`, mirroring the verify job), then `bun audit --prod` + informational full `bun audit`. Both steps `continue-on-error: true` (advisory lane) with a comment explaining the promotion path to a hard gate after the deferred upgrades. YAML validated with python yaml.
- SECURITY.md: appended `## 13. Dependency vulnerability scanning (D41)` (date, exact counts, CI lane reference, triage table) and updated limitation #7 from "No dependency/vulnerability scanning pipeline" to the advisory-lane reality.

## 1-c) Operational runbook — DONE

Created `docs/RUNBOOK.md` (~120 lines, command-first). Sections: 1 Deploy path (dev/build/start scripts, sandbox caveat re `bun run build`, D15 fresh-clone sim, DATABASE_URL fallback chain, prod secrets fail-closed, connector service, .zscripts = platform harness) · 2 Backup (VERIFIED — executed `bun run db:backup` today: snapshot 23 ms, integrity ok, counts matched 2u/12o/2d/10l/29c, drill PASSED, exit 0; schedule 03:00 Asia/Riyadh platform job; retention 14; no off-site) · 3 Restore/incident (steps 1–2 VERIFIED, steps 3–7 stop→swap→boot→verify marked UNVERIFIED-REHEARSAL — never executed against the live platform-managed server; incident checklist: dev.log → MC error log `/api/mission-control/errors` (401 unauthenticated, verified) → /api/health split (200 vs 503 vs refused) → connector :3031/health (verified `{"ok":true,...}`) → rollback options → post-restore session note) · 4 Log rotation (measured: `truncate -s 0` frees blocks du 24M→0 but tee's fd offset causes NUL-padded sparse rebound; `tail` not `head` after truncating; logrotate NOT installed in sandbox; copytruncate snippet proposed with the same caveat; `>> file` O_APPEND switch noted as the lossless fix, deferred one-line package.json change).

## Validation

- `bunx tsc --noEmit` → 0 errors. `bun run lint` → clean.
- Dev server untouched; `GET /` 200; `curl /api/health` → `{"status":"ok","db":{"connected":true,"latencyMs":1,...}}`.
- One side effect: a backup snapshot now exists at `backups/nexora-2026-11-21T20-59-43.db` (+manifest) — intentional verification of the backup path; also a test sign-in session (audit `session.signin`) from browser verification.

## Files changed

- `src/components/nexora/app-shell.tsx` (TopBar: +view destructure, +current, +title <p>)
- `.github/workflows/ci.yml` (+ `deps-audit` job)
- `docs/SECURITY.md` (§13 appended; limitation #7 updated)
- `docs/RUNBOOK.md` (new)
- `agent-ctx/1-agent-a.md` (this record)

No changes to: ROADMAP.md, prisma/seed-mission-control.ts, package.json, playwright.config.ts, tests/**, scripts/e2e-cleanup.ts, src/app/api/inbox/**, src/components/nexora/views/**.
