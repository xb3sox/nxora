/**
 * NEXORA — Connector service keep-alive for `bun run dev`.
 *
 * The connector (mini-services/connector-service, port 3031) is a separate
 * long-lived process. Historically it was started by hand, so any dev-server
 * restart left Channels dead until someone noticed ("Connector service is
 * offline"). This script makes the dev pipeline self-healing:
 *
 *   - health-check http://localhost:3031/health (sub-second)
 *   - not listening → spawn `bun run dev` in the connector directory,
 *     detached, output to connector.log, and wait (≤30s) for it to answer
 *   - already up → exit 0 immediately, no duplicate instances
 *
 * Never throws: a connector that cannot start must not block the web app
 * from booting (the app degrades honestly to "service offline").
 */
import { spawn, spawnSync } from "node:child_process";
import { existsSync } from "node:fs";
import path from "node:path";

const PORT = 3031;
const DIR = path.join(process.cwd(), "mini-services", "connector-service");
const LOG = path.join(DIR, "connector.log");
// The connector is its own Bun project, so a cold clone has no node_modules there.
const hasDeps = (): boolean => existsSync(path.join(DIR, "node_modules", "socket.io"));

async function healthy(): Promise<boolean> {
  try {
    const res = await fetch(`http://localhost:${PORT}/health`, {
      signal: AbortSignal.timeout(1200),
    });
    return res.ok;
  } catch {
    return false;
  }
}

async function main(): Promise<void> {
  if (await healthy()) {
    console.log("[connector] already running on :" + PORT);
    return;
  }
  if (!existsSync(path.join(DIR, "package.json"))) {
    console.log("[connector] service directory not found — skipping");
    return;
  }
  if (!hasDeps()) {
    console.log("[connector] dependencies missing — installing…");
    spawnSync("bun", ["install", "--frozen-lockfile"], { cwd: DIR, stdio: "inherit" });
  }

  console.log("[connector] offline — starting mini-service…");
  const log = (await import("node:fs")).openSync(LOG, "a");
  const child = spawn("bun", ["run", "dev"], {
    cwd: DIR,
    detached: true,
    stdio: ["ignore", log, log],
    env: { ...process.env },
  });
  child.unref();

  // Wait for first healthy response (≤30s). Baileys sessions can take a few
  // seconds to rehydrate; the web app tolerates a late connector.
  const deadline = Date.now() + 30_000;
  while (Date.now() < deadline) {
    await new Promise((r) => setTimeout(r, 1000));
    if (await healthy()) {
      console.log("[connector] up on :" + PORT);
      return;
    }
  }
  console.log("[connector] did not answer within 30s — the app will show it as offline");
}

main().catch((e: unknown) => {
  console.log("[connector] keep-alive failed:", e instanceof Error ? e.message : String(e));
});
