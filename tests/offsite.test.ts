import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { describe, expect, it } from "vitest";
import {
  compareCounts,
  loadOffsiteConfig,
  manifestKeyFor,
  objectKey,
  pickNewestSnapshot,
  redact,
  uploadSnapshot,
  type ObjectStore,
} from "../scripts/lib/offsite";

const GOOD = {
  BACKUP_S3_ENDPOINT: "https://example-account.r2.cloudflarestorage.com/",
  BACKUP_S3_BUCKET: "nexora-backups",
  BACKUP_S3_ACCESS_KEY_ID: "AKIDEXAMPLE",
  BACKUP_S3_SECRET_ACCESS_KEY: "secret-placeholder",
};
const KEYS = { accessKeyId: "AKIDEXAMPLE", secretAccessKey: "secret-placeholder" };

describe("loadOffsiteConfig", () => {
  it("accepts a complete https config and applies defaults", () => {
    const r = loadOffsiteConfig(GOOD);
    expect(r.ok).toBe(true);
    if (r.ok) {
      expect(r.config.region).toBe("auto");
      expect(r.config.prefix).toBe("");
      expect(r.config.endpoint).toBe("https://example-account.r2.cloudflarestorage.com");
    }
  });
  it("normalises the prefix and honours the region", () => {
    const r = loadOffsiteConfig({ ...GOOD, BACKUP_S3_PREFIX: "/prod//", BACKUP_S3_REGION: "eu-west-1" });
    expect(r.ok && r.config.prefix).toBe("prod/");
    expect(r.ok && r.config.region).toBe("eu-west-1");
  });
  it("refuses http endpoints", () => {
    const r = loadOffsiteConfig({ ...GOOD, BACKUP_S3_ENDPOINT: "http://127.0.0.1:9000" });
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.errors.join(" ")).toMatch(/https/);
  });
  it("refuses a malformed endpoint", () => {
    expect(loadOffsiteConfig({ ...GOOD, BACKUP_S3_ENDPOINT: "not a url" }).ok).toBe(false);
  });
  it("lists every missing variable by name", () => {
    const r = loadOffsiteConfig({ BACKUP_S3_SECRET_ACCESS_KEY: "  " });
    expect(r.ok).toBe(false);
    if (!r.ok) {
      const text = r.errors.join("\n");
      for (const n of ["BACKUP_S3_ENDPOINT", "BACKUP_S3_BUCKET", "BACKUP_S3_ACCESS_KEY_ID", "BACKUP_S3_SECRET_ACCESS_KEY"]) {
        expect(text).toContain(n);
      }
    }
  });
  it("does not leak the secret in errors", () => {
    const r = loadOffsiteConfig({ ...GOOD, BACKUP_S3_ENDPOINT: "http://x" });
    expect(JSON.stringify(r)).not.toContain("secret-placeholder");
  });
});

describe("keys and selection", () => {
  it("names objects from the base file name under the prefix", () => {
    expect(objectKey("prod/", "/work/backups/nexora-2026-12-09T03-00-00.db")).toBe("prod/nexora-2026-12-09T03-00-00.db");
    expect(objectKey("", "nexora-x.manifest.json")).toBe("nexora-x.manifest.json");
  });
  it("picks the newest snapshot and ignores manifests and foreign keys", () => {
    const keys = [
      "p/nexora-2026-12-08T03-00-00.db",
      "p/nexora-2026-12-09T03-00-00.db",
      "p/nexora-2026-12-09T03-00-00.manifest.json",
      "p/nexora-2026-12-10T03-00-00.manifest.json",
      "other/nexora-2027-01-01T00-00-00.db",
      "p/notes.db",
    ];
    expect(pickNewestSnapshot(keys, "p/")).toBe("p/nexora-2026-12-09T03-00-00.db");
    expect(pickNewestSnapshot([], "p/")).toBeNull();
    expect(manifestKeyFor("p/nexora-2026-12-09T03-00-00.db")).toBe("p/nexora-2026-12-09T03-00-00.manifest.json");
  });
});

describe("compareCounts", () => {
  it("is empty on equality and names mismatches", () => {
    expect(compareCounts({ users: 2, deals: 3 }, { users: 2, deals: 3, extra: 9 })).toEqual([]);
    expect(compareCounts({ users: 2, deals: 3 }, { users: 2, deals: 4 })).toEqual(["deals: manifest=3 restored=4"]);
    expect(compareCounts({ users: 2 }, {})).toEqual(["users: manifest=2 restored=missing"]);
  });
});

function memoryStore(opts: { corrupt?: boolean; drop?: boolean } = {}): ObjectStore & { objects: Map<string, Uint8Array> } {
  const objects = new Map<string, Uint8Array>();
  return {
    objects,
    async put(k, d) {
      if (opts.drop) return;
      objects.set(k, opts.corrupt ? d.slice(1) : d);
    },
    async size(k) {
      return objects.get(k)?.length ?? null;
    },
    async list(p) {
      return [...objects.keys()].filter((k) => k.startsWith(p));
    },
    async get(k) {
      const v = objects.get(k);
      if (!v) throw new Error("missing");
      return v;
    },
  };
}

describe("uploadSnapshot (injected store)", () => {
  const dir = mkdtempSync(path.join(tmpdir(), "offsite-test-"));
  const db = path.join(dir, "nexora-2026-12-09T03-00-00.db");
  const mf = path.join(dir, "nexora-2026-12-09T03-00-00.manifest.json");
  writeFileSync(db, "sqlite-bytes");
  writeFileSync(mf, "{}");

  it("uploads snapshot then manifest and verifies sizes", async () => {
    const store = memoryStore();
    const rep = await uploadSnapshot(store, "p/", db, mf);
    expect([...store.objects.keys()]).toEqual(["p/nexora-2026-12-09T03-00-00.db", "p/nexora-2026-12-09T03-00-00.manifest.json"]);
    expect(rep.snapshotBytes).toBe(12);
  });
  it("fails when the remote size differs", async () => {
    await expect(uploadSnapshot(memoryStore({ corrupt: true }), "", db, mf)).rejects.toThrow(/bytes remote/);
  });
  it("fails when the object is missing after upload", async () => {
    await expect(uploadSnapshot(memoryStore({ drop: true }), "", db, mf)).rejects.toThrow(/not found/);
  });
});

describe("redact", () => {
  it("masks key material", () => {
    expect(redact("bad AKIDEXAMPLE / secret-placeholder", KEYS)).toBe("bad [redacted] / [redacted]");
  });
});
