/**
 * Mission Control — code fingerprint.
 * Deterministic per-file content hashes over a curated list of sources that
 * Mission Control evidence depends on. When any watched file changes, evidence
 * scoped to it becomes OUTDATED and previously verified milestones are reopened
 * (regression / staleness detection). Only Node built-ins so it can run inside
 * the Next.js server runtime AND inside plain `bun prisma/seed-*.ts` scripts.
 */
import { createHash } from "node:crypto";
import { existsSync, readFileSync } from "node:fs";
import path from "node:path";

/** Sources whose change invalidates Mission Control evidence. */
export const MC_WATCHED_FILES: string[] = [
  "src/lib/session.ts",
  "src/lib/money.ts",
  "src/lib/i18n.ts",
  "src/lib/db.ts",
  "src/lib/api-client.ts",
  "prisma/schema.prisma",
  "src/app/api/session/route.ts",
  "src/app/api/contacts/[id]/route.ts",
  "src/app/api/companies/route.ts",
  "src/app/api/opportunities/[id]/route.ts",
  "src/app/api/opportunities/[id]/share/route.ts",
  "src/app/api/inbox/route.ts",
  "src/app/api/inbox/[id]/extract/route.ts",
  "src/app/api/matches/route.ts",
  "src/app/api/relationships/paths/route.ts",
  "src/app/api/deals/[id]/route.ts",
  "src/app/api/deals/[id]/ledger/route.ts",
  "src/app/api/dashboard/route.ts",
  "src/app/api/ai/route.ts",
  "src/lib/cursor.ts",
];

export type CodeFingerprint = {
  hash: string;
  files: Record<string, string>; // relative path -> content hash
  missing: string[]; // watched files that no longer exist
};

function fileHash(fullPath: string): string {
  const buf = readFileSync(fullPath);
  return createHash("sha256").update(buf).digest("hex").slice(0, 16);
}

export function computeCodeVersion(root: string = process.cwd()): CodeFingerprint {
  const files: Record<string, string> = {};
  const missing: string[] = [];
  for (const rel of MC_WATCHED_FILES) {
    const full = path.join(root, rel);
    if (!existsSync(full)) {
      missing.push(rel);
      continue;
    }
    try {
      files[rel] = fileHash(full);
    } catch {
      missing.push(rel);
    }
  }
  const hash = createHash("sha256")
    .update(
      Object.keys(files)
        .sort()
        .map((k) => `${k}:${files[k]}`)
        .join("\n")
    )
    .digest("hex")
    .slice(0, 20);
  return { hash, files, missing };
}

/** Compare two fingerprints and return the list of changed watched files. */
export function changedFiles(prev: CodeFingerprint | null, curr: CodeFingerprint): string[] {
  if (!prev) return [];
  const changed: string[] = [];
  for (const rel of MC_WATCHED_FILES) {
    if (prev.files[rel] !== curr.files[rel]) changed.push(rel);
  }
  return changed;
}

export function parseFingerprint(json: string | null | undefined): CodeFingerprint | null {
  if (!json) return null;
  try {
    const parsed = JSON.parse(json) as CodeFingerprint;
    if (!parsed || typeof parsed.hash !== "string" || typeof parsed.files !== "object") return null;
    return parsed;
  } catch {
    return null;
  }
}
