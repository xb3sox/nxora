/**
 * NEXORA — dev-time database self-heal.
 *
 * Root-cause guard for the "restored environment" failure mode: the SQLite
 * database and .env are git-ignored, so a snapshot/clone restore can leave a
 * schema-only, zero-row database where no partner can sign in and every view
 * is empty. This module turns that recurring failure into an enforced
 * constraint: the first session request in a dev server with an empty or
 * unreadable database provisions it via the project's own idempotent
 * provisioner (`bun prisma/provision.ts` — db push + deterministic seeds).
 *
 * Single-flight: concurrent callers await the same in-flight recovery.
 * Healthy databases cost one COUNT (~1ms) and nothing else.
 *
 * Production is deliberately NOT covered: `bun run build` already runs the
 * provisioner at build time, and runtime auto-seeding in production could
 * mask real data loss behind a fresh demo dataset.
 */
import { execSync } from "node:child_process";
import { db } from "@/lib/db";

let inFlight: Promise<void> | null = null;

async function needsProvisioning(): Promise<boolean> {
  try {
    const users = await db.user.count();
    return users === 0;
  } catch {
    // Table missing / file unreadable — the provisioner's `db push` handles
    // schema creation, so treat any read failure as "needs provisioning".
    return true;
  }
}

async function recover(): Promise<void> {
  if (!(await needsProvisioning())) return;

  console.warn(
    "[bootstrap] database missing or empty — provisioning (schema + deterministic seeds)",
  );
  execSync("bun prisma/provision.ts", { stdio: "inherit", cwd: process.cwd() });
  console.warn("[bootstrap] database provisioned — partners restored");
}

/**
 * Await this before serving data that requires seeded state (dev only).
 * Never throws: a failed self-heal degrades to the visible empty state.
 */
export async function ensureSeeded(): Promise<void> {
  if (process.env.NODE_ENV !== "development") return;
  inFlight ??= recover().catch((error: unknown) => {
    console.warn("[bootstrap] database self-heal skipped:", error);
  });
  await inFlight;
}
