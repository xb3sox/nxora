/**
 * NEXORA preview stability watchdog (D46).
 *
 * ROOT CAUSE this guards: the Next.js 16 dev server monotonically grows in
 * dev mode (module graph + HMR state; observed ~1GB in 90min, OOM-killed at
 * ~2GB RSS — dmesg "Out of memory: Killed process … next-server"). When the
 * OOM killer strikes, the preview dies and used to stay dead until the old
 * 12h keeper cron noticed. This watchdog runs every 5 minutes and:
 *
 *   1. Port 3000 down            → start the dev server (heap-capped).
 *   2. next-server RSS > limit   → PLANNED graceful restart BEFORE the OOM
 *                                  killer (restart ≈ 20s, vs random death).
 *   3. dev.log > 25MB at restart → rotate (mv → dev.log.N, keep 2).
 *   4. Connector (port 3031) down → restart `bun --hot index.ts`.
 *   5. Stale duplicate `bun --hot` processes (not holding 3031) → kill
 *      (an orphaned duplicate wasted 114MB for days).
 *
 * Run modes:
 *   bun scripts/watchdog.ts            — one act cycle (prints one line)
 *   bun scripts/watchdog.ts --check    — report only, NO restarts/kills
 *   bun scripts/watchdog.ts --daemon   — self-managed background loop:
 *                                         one act cycle every 60s, forever
 *                                         (pidfile-guarded against duplicates).
 *                                         Started detached via setsid; the
 *                                         cron job "nexora-watchdog-daemon-keeper"
 *                                         (every 8h — the IM cron service caps
 *                                         at 3 executions/day) only re-launches
 *                                         the daemon if it died.
 */
import { execSync } from "node:child_process";
import { existsSync, mkdirSync, readFileSync, statSync, unlinkSync, writeFileSync, appendFileSync, renameSync } from "node:fs";
import { join } from "node:path";

// Project root — scripts here always run from the repo root (cron prompts
// cd first; same convention as scripts/backup.ts).
const ROOT = process.cwd();
const CHECK_ONLY = process.argv.includes("--check");
const DAEMON = process.argv.includes("--daemon");
const RSS_LIMIT_MB = Number(process.env.NEXORA_WATCHDOG_RSS_MB ?? 1536);
const LOG_DIR = join(ROOT, "logs");
const WLOG = join(LOG_DIR, "watchdog.log");
const LOCK = join(LOG_DIR, "watchdog.lock");
const PIDFILE = join(LOG_DIR, "watchdog-daemon.pid");
const DAEMON_INTERVAL_S = 60;
const DEV_LOG = join(ROOT, "dev.log");
const CONNECTOR_DIR = join(ROOT, "mini-services", "connector-service");
const CONNECTOR_LOG = join(CONNECTOR_DIR, "connector.log");

const ts = () => new Date().toISOString();
const sh = (cmd: string): string => {
  try { return execSync(cmd, { cwd: ROOT, timeout: 15_000, encoding: "utf8" }).trim(); }
  catch { return ""; }
};

function wlog(line: string) {
  try {
    mkdirSync(LOG_DIR, { recursive: true });
    appendFileSync(WLOG, `${ts()} ${line}\n`);
    // self-trim (keep watchdog.log tiny)
    if (existsSync(WLOG) && statSync(WLOG).size > 2 * 1024 * 1024) {
      const keep = readFileSync(WLOG, "utf8").split("\n").slice(-500).join("\n");
      writeFileSync(WLOG, keep);
    }
  } catch { /* logging must never crash the watchdog */ }
}

/** Single-instance guard for one-shot act mode: exit if another ran < 4 min ago. */
function acquireLock(): boolean {
  try {
    mkdirSync(LOG_DIR, { recursive: true });
    if (existsSync(LOCK)) {
      const ageMs = Date.now() - statSync(LOCK).mtimeMs;
      if (ageMs < 4 * 60_000) return false; // fresh lock → another instance active
      unlinkSync(LOCK); // stale lock → self-heal
    }
    writeFileSync(LOCK, String(process.pid));
    return true;
  } catch { return false; }
}

/** Daemon duplicate guard: true if a live daemon pidfile exists. */
function daemonAlreadyRunning(): boolean {
  try {
    if (!existsSync(PIDFILE)) return false;
    const pid = readFileSync(PIDFILE, "utf8").trim();
    if (!pid || sh(`kill -0 ${pid} 2>/dev/null && echo alive`) !== "alive") { unlinkSync(PIDFILE); return false; }
    // live — but confirm it is actually OUR daemon, not a recycled pid
    const cmd = sh(`ps -o args= -p ${pid} 2>/dev/null`);
    return cmd.includes("watchdog.ts");
  } catch { return false; }
}

const portUp = (p: number) => !!sh(`ss -tln | grep ':${p} '`);
const httpOk = () => sh(`curl -s -o /dev/null -w '%{http_code}' --max-time 10 http://localhost:3000/api/health`) === "200";

/** RSS (MB) of the heaviest next-server process; 0 if none. */
function nextServerRss(): { pid: string; rss: number } | null {
  const out = sh("pgrep -f 'next-server' | head -5");
  if (!out) return null;
  let worst: { pid: string; rss: number } | null = null;
  for (const pid of out.split("\n").filter(Boolean)) {
    const rss = Number(sh(`ps -o rss= -p ${pid} 2>/dev/null`)) / 1024;
    if (rss > 0 && (!worst || rss > worst.rss)) worst = { pid, rss };
  }
  return worst;
}

function startServer() {
  wlog("action=start-server");
  sh(
    "setsid -f env NODE_OPTIONS=--max-old-space-size=1400 " +
    "node node_modules/next/dist/bin/next dev -p 3000 >> dev.log 2>&1 < /dev/null"
  );
}

function rotateDevLogIfNeeded() {
  try {
    if (existsSync(DEV_LOG) && statSync(DEV_LOG).size > 25 * 1024 * 1024) {
      const old = DEV_LOG + ".1";
      if (existsSync(DEV_LOG + ".2")) unlinkSync(DEV_LOG + ".2");
      if (existsSync(old)) renameSync(old, DEV_LOG + ".2");
      renameSync(DEV_LOG, old); // append-mode fd: next write recreates cleanly
      wlog("action=rotate-dev-log");
    }
  } catch (e) { wlog(`warn=rotate-failed ${e}`); }
}

function stopServer(): boolean {
  sh("pkill -TERM -f 'next dev -p 3000' 2>/dev/null");
  sh("pkill -TERM -f 'next-server' 2>/dev/null");
  for (let i = 0; i < 10 && portUp(3000); i++) sh("sleep 1");
  if (portUp(3000)) {
    sh("pkill -KILL -f 'next dev -p 3000' 2>/dev/null");
    sh("pkill -KILL -f 'next-server' 2>/dev/null");
    for (let i = 0; i < 5 && portUp(3000); i++) sh("sleep 1");
  }
  return !portUp(3000);
}

function waitHealthy(seconds = 30): boolean {
  for (let i = 0; i < seconds; i += 3) {
    sh("sleep 3");
    if (httpOk()) return true;
  }
  return false;
}

function ensureConnector() {
  if (portUp(3031)) return "up";
  wlog("action=start-connector");
  sh(`setsid -f sh -c 'cd ${CONNECTOR_DIR} && bun --hot index.ts >> connector.log 2>&1 < /dev/null'`);
  for (let i = 0; i < 5 && !portUp(3031); i++) sh("sleep 2");
  return portUp(3031) ? "restarted" : "FAILED";
}

/** Kill `bun --hot index.ts` processes that are NOT holding port 3031. */
function killStaleConnectors() {
  const pids = sh("pgrep -f 'bun --hot index.ts'").split("\n").filter(Boolean);
  const holder = sh("ss -tlnp | grep ':3031 '").match(/pid=(\d+)/)?.[1];
  let killed = 0;
  for (const pid of pids) {
    if (pid && pid !== holder) {
      // only kill processes whose cwd is the connector service
      const cwd = sh(`readlink /proc/${pid}/cwd 2>/dev/null`);
      if (cwd.includes("connector-service")) {
        wlog(`action=kill-stale-connector pid=${pid}`);
        sh(`kill -TERM ${pid} 2>/dev/null`);
        killed++;
      }
    }
  }
  return killed;
}

// ─── one watchdog cycle ────────────────────────────────────────────────────
function cycle(): { summary: string; healthy: boolean } {
const actions: string[] = [];

// 1-2. Dev server (port 3000 / RSS)
if (!portUp(3000)) {
  if (CHECK_ONLY) {
    actions.push("SERVER DOWN (check-mode: no action)");
  } else {
    startServer();
    actions.push(waitHealthy() ? "server RESTARTED (was down)" : "server START FAILED — INVESTIGATE");
  }
} else {
  const rss = nextServerRss();
  if (!rss) {
    actions.push("port 3000 up but no next-server process found (odd — leaving alone)");
  } else if (rss.rss > RSS_LIMIT_MB) {
    if (CHECK_ONLY) {
      actions.push(`RSS ${Math.round(rss.rss)}MB > ${RSS_LIMIT_MB}MB limit (check-mode: no action)`);
    } else {
      const okStop = stopServer();
      rotateDevLogIfNeeded();
      startServer();
      const ok = okStop && waitHealthy();
      actions.push(ok ? `planned restart: RSS ${Math.round(rss.rss)}MB → fresh server healthy` : "planned restart FAILED — INVESTIGATE");
      wlog(`action=planned-restart rss=${Math.round(rss.rss)}MB ok=${ok}`);
    }
  } else {
    actions.push(`server ok (rss ${Math.round(rss.rss)}MB, limit ${RSS_LIMIT_MB})`);
  }
}

// 5. Stale connector duplicates (even in check-mode we only report)
if (!CHECK_ONLY) {
  const killed = killStaleConnectors();
  if (killed) actions.push(`killed ${killed} stale connector proc(s)`);
}

// 4. Connector health
const conn = CHECK_ONLY ? (portUp(3031) ? "up" : "DOWN (check-mode: no action)") : ensureConnector();
if (conn !== "up") actions.push(`connector ${conn}`);

// Health verdict
const healthy = httpOk();
const summary = `watchdog: ${actions.join("; ")}; health=${healthy ? "ok" : "FAIL"}`;
if (!healthy && !CHECK_ONLY) wlog("warn=health-fail " + summary);
return { summary, healthy };
}

// ─── main ───────────────────────────────────────────────────────────────────
if (DAEMON) {
  if (daemonAlreadyRunning()) {
    console.log("watchdog-daemon: already running — exiting");
    process.exit(0);
  }
  mkdirSync(LOG_DIR, { recursive: true });
  writeFileSync(PIDFILE, String(process.pid));
  wlog("daemon=start");
  // never crash: wrap every cycle
  let beats = 0;
  for (;;) {
    try {
      // yield to a concurrent one-shot act run (fresh lock file) to avoid
      // double-restart races — e.g. an operator forcing a low-threshold run
      if (existsSync(LOCK) && Date.now() - statSync(LOCK).mtimeMs < 4 * 60_000) {
        sh(`sleep ${DAEMON_INTERVAL_S}`);
        continue;
      }
      const r = cycle();
      if (!r.healthy) wlog("daemon cycle unhealthy: " + r.summary);
      if (++beats % 60 === 0) wlog(`daemon heartbeat #${beats}: ${r.summary}`); // hourly
    } catch (e) {
      wlog(`daemon cycle error: ${e}`);
    }
    sh(`sleep ${DAEMON_INTERVAL_S}`);
  }
}

if (!CHECK_ONLY && !acquireLock()) {
  console.log("watchdog: another instance is active — skipping");
  process.exit(0);
}
const result = cycle();
console.log(result.summary);
try { if (!CHECK_ONLY && existsSync(LOCK)) unlinkSync(LOCK); } catch { /* best effort */ }
process.exit(0);
