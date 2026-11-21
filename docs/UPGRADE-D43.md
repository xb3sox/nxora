# UPGRADE-D43 — next 16.1.7 → 16.2.5, sharp 0.34.5 → 0.35.x (LEAD-executed)

Runbook for the upgrade deferred in SECURITY.md §13. **Execute only after both D43
agents finish** and the dev server is yours to restart. Agent B verified all gates pass
on the current tree (tsc 0 / lint clean / unit 236/236); nothing below ran live.

Baseline (installed 2026-11-21): `next@16.1.7`, `eslint-config-next@16.1.7`,
`sharp@0.34.5`. Prod audit pre-upgrade: **54 (4 critical — all `next`)**; full: 90.
The upgrade clears 37 `next` advisories (4 critical) + 3-4 `sharp`.

## 0. Pre-flight

```bash
git status --short                  # only intended changes; commit them first
bun run db:backup                   # snapshot before touching anything
curl -s localhost:3000/api/health   # note current state
```

Stop the dev server (lead-owned); confirm port 3000 free.

## 1. next 16.1.7 → 16.2.5

```bash
bun add next@16.2.5
bun add -d eslint-config-next@16.2.5   # keep eslint plugin aligned
bunx tsc --noEmit                      # expect 0 errors
bun run lint                           # expect clean
bun run test                           # expect 236/236 unit
bun run dev                            # lead restarts; wait for "✓ Ready"
curl -s localhost:3000/api/health      # expect {"status":"ok","db":{"connected":true}}
bun run test:e2e                       # expect 36/36 API E2E
bun run test:browser                   # expect 8/8 browser
```

Browser smoke (CSP + runtime): `agent-browser open http://localhost:3000/app`, sign in
(partner + code `nexora`), visit Command Center / Channels / Nexora AI, then
`agent-browser console` — expect **zero CSP violations/errors** (D43 baseline: zero) —
and `tail -50 dev.log` for new error/warn patterns. Rate-limit note: E2E runs consume
the 10 attempts/5 min/IP sign-in budget; if smoke hits 429, wait 5 min, re-test.

### What to watch (pre-verified facts, re-verify cheaply)

- **Middleware/proxy**: none in repo (`ls src/middleware.ts middleware.ts` — both absent
  today) → the bypass advisories were N/A; re-confirm none was added.
- **Route signatures**: `params: Promise<...>` + `await ctx.params` everywhere already
  (`rg -n "params: Promise" src/app | wc -l`) — 16.2-compatible.
- **`next/image`**: single QR usage, `unoptimized` (views/connections.tsx) — the
  Image-Optimization RCEs stay unexercised; no `/_next/image` calls in dev.log.
- **SSE/streams**: verify one `/api/events` connect (200, stays open) + one AI query
  during the smoke.
- **Turbopack HMR**: CSP already allows dev-only `'unsafe-eval'` (NODE_ENV-gated in
  next.config.ts) — don't loosen the CSP if HMR internals change.
- **Tailwind 4 / postcss**: independent of next (`@tailwindcss/postcss`) — no interplay
  expected; lint + visual check covers it.
- **Standalone output**: optionally `bun run build` in a calm window (not a dev gate).

### Rollback

```bash
bun add next@16.1.7 && bun add -d eslint-config-next@16.1.7 && bun run dev
# then re-run tsc/lint/unit + health + one browser view
```

## 2. sharp 0.34.5 → 0.35.5 (after step 1 is green)

Only next's image-optimization pipeline consumes sharp, and the app runs `unoptimized`
(QR only) — effectively dormant. Native module, so verify the binary loads:

```bash
bun add sharp@^0.35.5
node -e "require('sharp'); console.log('sharp ok')"
bun run test:e2e                     # expect 36/36
```

Rollback: `bun add sharp@0.34.5`.

## 3. Post-upgrade — audit + docs + CI gate

```bash
bun run audit:deps                   # expect prod criticals = 0
bun audit                            # informational; dev-tooling advisories remain
```

- Update **SECURITY.md §13** with the new counts (keep the 2026-11-21 baseline paragraph
  as history) and strike the resolved next/sharp triage rows.
- **Promote the CI lane**: in `.github/workflows/ci.yml` `deps-audit` job, delete
  `continue-on-error: true` from the `bun audit --prod` step only (keep the full audit
  informational). Decision rule: **remove continue-on-error iff prod criticals = 0** —
  never gate on a red baseline; triage first.
- Commit as one unit: bumps + lockfile + SECURITY.md §13 + ci.yml —
  `deps: next 16.2.5 + sharp 0.35.5 (clears 4 prod criticals, D43)`.
