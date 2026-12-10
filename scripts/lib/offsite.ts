/**
 * NEXORA — off-site backup: pure, runtime-agnostic parts (D64).
 *
 * No Bun / Prisma imports here so the unit suite (vitest, node) can cover
 * config validation, key naming, snapshot selection, count comparison and the
 * upload/verify logic against an in-memory store.
 */
import { readFileSync, statSync } from "node:fs";
import path from "node:path";

export interface OffsiteConfig {
  endpoint: string;
  bucket: string;
  region: string;
  accessKeyId: string;
  secretAccessKey: string;
  /** Normalised: no leading slash, exactly one trailing slash, or "". */
  prefix: string;
}

export type ConfigResult =
  | { ok: true; config: OffsiteConfig }
  | { ok: false; errors: string[] };

const REQUIRED = [
  "BACKUP_S3_ENDPOINT",
  "BACKUP_S3_BUCKET",
  "BACKUP_S3_ACCESS_KEY_ID",
  "BACKUP_S3_SECRET_ACCESS_KEY",
] as const;

/** Validate env into a config. Error messages name variables, never values. */
export function loadOffsiteConfig(env: Record<string, string | undefined>): ConfigResult {
  const errors: string[] = [];
  for (const name of REQUIRED) {
    if (!env[name]?.trim()) errors.push(`${name} is not set`);
  }
  const endpointRaw = env.BACKUP_S3_ENDPOINT?.trim();
  if (endpointRaw) {
    let url: URL | null = null;
    try {
      url = new URL(endpointRaw);
    } catch {
      errors.push("BACKUP_S3_ENDPOINT is not a valid URL");
    }
    if (url && url.protocol !== "https:") {
      errors.push("BACKUP_S3_ENDPOINT must be an https:// URL (plain http is refused)");
    }
  }
  if (errors.length) return { ok: false, errors };

  const prefixRaw = (env.BACKUP_S3_PREFIX ?? "").trim().replace(/^\/+/, "").replace(/\/+$/, "");
  return {
    ok: true,
    config: {
      endpoint: endpointRaw!.replace(/\/+$/, ""),
      bucket: env.BACKUP_S3_BUCKET!.trim(),
      region: env.BACKUP_S3_REGION?.trim() || "auto",
      accessKeyId: env.BACKUP_S3_ACCESS_KEY_ID!.trim(),
      secretAccessKey: env.BACKUP_S3_SECRET_ACCESS_KEY!.trim(),
      prefix: prefixRaw ? `${prefixRaw}/` : "",
    },
  };
}

/** Object key for a local backup file name (`nexora-<stamp>.db` / `.manifest.json`). */
export function objectKey(prefix: string, fileName: string): string {
  return `${prefix}${path.basename(fileName)}`;
}

const SNAPSHOT_RE = /^nexora-\d{4}-\d{2}-\d{2}T\d{2}-\d{2}-\d{2}\.db$/;

/** Newest snapshot key among `keys` (stamps are ISO-ordered, so lexical order is time order). */
export function pickNewestSnapshot(keys: string[], prefix: string): string | null {
  const dbs = keys
    .filter((k) => k.startsWith(prefix) && SNAPSHOT_RE.test(k.slice(prefix.length)))
    .sort();
  return dbs.length ? dbs[dbs.length - 1] : null;
}

export function manifestKeyFor(snapshotKey: string): string {
  return snapshotKey.replace(/\.db$/, ".manifest.json");
}

export type Counts = Record<string, number>;

/** Compare per-table counts; returns the mismatches (empty = identical). */
export function compareCounts(expected: Counts, actual: Counts): string[] {
  const diffs: string[] = [];
  for (const key of Object.keys(expected)) {
    if (actual[key] !== expected[key]) {
      diffs.push(`${key}: manifest=${expected[key]} restored=${actual[key] ?? "missing"}`);
    }
  }
  return diffs;
}

/** Minimal object-store surface; the real one wraps Bun.S3Client, tests use a Map. */
export interface ObjectStore {
  put(key: string, data: Uint8Array): Promise<void>;
  /** Size in bytes, or null when the object does not exist. */
  size(key: string): Promise<number | null>;
  list(prefix: string): Promise<string[]>;
  get(key: string): Promise<Uint8Array>;
}

export interface UploadReport {
  snapshotKey: string;
  manifestKey: string;
  snapshotBytes: number;
  manifestBytes: number;
}

/**
 * Upload snapshot then manifest (manifest last, so a manifest in the bucket
 * implies a complete snapshot) and verify each object exists with the same size.
 */
export async function uploadSnapshot(
  store: ObjectStore,
  prefix: string,
  snapshotPath: string,
  manifestPath: string
): Promise<UploadReport> {
  const items = [snapshotPath, manifestPath].map((p) => ({
    key: objectKey(prefix, p),
    data: new Uint8Array(readFileSync(p)),
    expected: statSync(p).size,
  }));
  for (const it of items) {
    await store.put(it.key, it.data);
    const remote = await store.size(it.key);
    if (remote === null) throw new Error(`verification failed: ${it.key} not found after upload`);
    if (remote !== it.expected) {
      throw new Error(`verification failed: ${it.key} is ${remote} bytes remote, ${it.expected} local`);
    }
  }
  return {
    snapshotKey: items[0].key,
    manifestKey: items[1].key,
    snapshotBytes: items[0].expected,
    manifestBytes: items[1].expected,
  };
}

/** Replace any occurrence of secret values in text (defence in depth for error output). */
export function redact(text: string, config: Pick<OffsiteConfig, "accessKeyId" | "secretAccessKey">): string {
  let out = text;
  for (const s of [config.secretAccessKey, config.accessKeyId]) {
    if (s) out = out.split(s).join("[redacted]");
  }
  return out;
}
