# D46 — Preview-stability watchdog (OOM root cause) + session-route hardening

Lead found + fixed the root cause; Agent A ran the full post-restart regression.

## Root cause (finally)
The recurring "preview not working" = the Next 16 **dev server grows monotonically** in dev mode (observed ~1GB in 90min, **OOM-killed at ~2GB** — dmesg proof). Nothing self-healed between 12h keeper runs → hours-dead preview.

## Shipped
- **scripts/watchdog.ts** — 60s-cycle daemon (pidfile + lock guarded): port-down restart (heap-capped `--max-old-space-size=1400`), **planned restart at RSS>1536MB** (live-verified: 972MB → fresh healthy in 6.4s), dev.log rotation >25MB, connector 3031 restart, stale-duplicate connector kill (reclaimed 114MB). Modes: one-shot / `--check` / `--daemon`. RUNBOOK §5.
- **Cron redesign** — IM cron caps at 3 executions/day (a 5-min cron was silently capped): daemon makes cadence moot; cron `nexora-watchdog-daemon-keeper` every 8h only re-launches a dead daemon. Daily 03:00 backup job unchanged.
- **Session-route hardening** — `POST /api/session` without userId was a Prisma 500 (probe tell) → clean 400, E2E-pinned (regression agent's find).

## Verification
Post-restart full regression on the fresh server: unit **253/253** · API E2E **50/50** (incl. new 400 test) · browser **8/8** · MC probes **17/17** · zero residue · tsc 0 · lint 0/0 · watchdog daemon cycling clean (hourly heartbeats, no warns) · server steady at ~700MB (2.2× headroom).

## Ops notes
- Daemon pid: `logs/watchdog-daemon.pid`; actions: `logs/watchdog.log`.
- One daemon restart during bring-up (pid-lock bug fixed: `kill -0` checks exit code via `&& echo alive`, not stdout).
