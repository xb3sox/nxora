/**
 * NEXORA — Deploy-time database provisioning.
 *
 * Runs as part of `bun run build` (after `prisma generate`, before `next build`),
 * so a freshly cloned deployment — where `.env` and `db/*.db` are both
 * git-ignored — still boots with a complete, seeded database.
 *
 * Idempotent and safe to run on any machine:
 * - Healthy existing DB (users table populated) → left untouched, exit 0.
 * - Existing non-empty DB file whose users cannot be read → refused, exit 1
 *   (it may be a live database; provisioning would wipe it — D73).
 * - Missing or empty DB → `prisma db push` + the deterministic
 *   seeds (prisma/seed.ts, prisma/seed-mission-control.ts) against the
 *   resolved database URL.
 *
 * The URL resolution mirrors src/lib/db.ts: honor DATABASE_URL when set;
 * otherwise default to an absolute path under the current working directory.
 * Absolute is deliberate — Prisma resolves relative `file:` URLs against the
 * schema directory, which differs between local dev and the build step.
 */
import { execSync } from "node:child_process";
import { existsSync, mkdirSync, statSync } from "node:fs";
import path from "node:path";

const cwd = process.cwd();
const dbDir = path.join(cwd, "db");
const dbFile = path.join(dbDir, "custom.db");
const url = process.env.DATABASE_URL ?? `file:${dbFile}`;

type ClientModule = typeof import("@prisma/client");

/**
 * `prisma generate` writes the schema next to the client it emits; the
 * placeholder that ships with @prisma/client has none. That placeholder still
 * imports cleanly (only its constructor throws), so import success alone does
 * not prove the client is usable.
 */
const generatedMarker = path.join(cwd, "node_modules", ".prisma", "client", "schema.prisma");

/** The generated client, or null while it has not been generated yet. */
async function loadClient(): Promise<ClientModule | null> {
  if (!existsSync(generatedMarker)) return null;
  try {
    return await import("@prisma/client");
  } catch {
    return null;
  }
}

/** Count users; null = DB missing or structurally unreadable. */
async function userCount(mod: ClientModule): Promise<number | null> {
  try {
    const prisma = new mod.PrismaClient({ datasourceUrl: url, log: [] });
    try {
      return await prisma.user.count();
    } finally {
      await prisma.$disconnect().catch(() => undefined);
    }
  } catch {
    return null;
  }
}

async function main(): Promise<void> {
  if (!existsSync(dbDir)) mkdirSync(dbDir, { recursive: true });

  let mod = await loadClient();
  const count = mod ? await userCount(mod) : null;
  if (count !== null && count > 0) {
    console.log(`[provision] database healthy (${count} users) — nothing to do`);
    return;
  }

  // Provisioning pushes the schema with --accept-data-loss and runs the seed,
  // which wipes every product table, ledger and audit rows included. A database
  // file that exists with content but could not be read (Prisma client not
  // generated, file locked, wrong permissions) may be a live one: refuse (D73).
  const target = url.startsWith("file:") ? url.slice("file:".length).split("?")[0] : null;
  if (count === null && target && path.isAbsolute(target) && existsSync(target) && statSync(target).size > 0) {
    console.error(
      `[provision] REFUSED — ${target} exists and holds data, but its users could not be read. ` +
        "Provisioning would wipe it. Run `bun run db:generate` and try again; if the file is damaged, restore a backup.",
    );
    process.exit(1);
  }

  console.log(
    `[provision] database missing or empty (users=${count ?? "unreadable"}) — provisioning`,
  );
  // The DB was just found empty above, so the destructive-seed guard is satisfied.
  const env = { ...process.env, DATABASE_URL: url, NEXORA_SEED_FORCE: "1" };
  // Generate only while nothing has loaded the client: Windows locks a loaded
  // query-engine DLL, and `prisma generate` cannot swap it (EPERM on rename).
  if (!mod) {
    execSync("bunx prisma generate", { stdio: "inherit", env });
    mod = await loadClient();
    if (!mod) throw new Error("Prisma client did not load after generate");
  }
  execSync("bunx prisma db push --skip-generate --accept-data-loss", { stdio: "inherit", env });
  execSync("bun prisma/seed.ts", { stdio: "inherit", env });
  execSync("bun prisma/seed-mission-control.ts", { stdio: "inherit", env });

  const after = await userCount(mod);
  if (after === null || after === 0) {
    console.error("[provision] FAILED — database still empty after provisioning");
    process.exit(1);
  }
  console.log(`[provision] done — ${after} users seeded at ${url}`);
}

main().catch((error: unknown) => {
  console.error("[provision]", error);
  process.exit(1);
});
