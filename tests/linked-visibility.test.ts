/**
 * D50 — unit tests for the linked-record scrub (src/lib/related.ts) and the
 * per-install dev service token file (src/lib/dev-token.ts). Pure logic: no
 * database, no server.
 */
import { chmodSync, mkdtempSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterAll, describe, expect, it } from "vitest";
import { scrubLinked, type VisibleRefs } from "@/lib/related";
import { readOrCreateDevToken } from "@/lib/dev-token";

const refs: VisibleRefs = {
  contacts: new Set(["c-visible"]),
  companies: new Set(["co-visible"]),
};

type Link = { id?: string; name?: string; company?: Link | null };

describe("scrubLinked", () => {
  it("keeps a linked contact and company the viewer may see", () => {
    const rec = { id: "o1", contact: { id: "c-visible", name: "A", company: { id: "co-visible", name: "Co" } } };
    expect(scrubLinked(rec, refs)).toEqual(rec);
  });

  it("drops a contact the viewer may not see, leaving the rest of the record", () => {
    const out = scrubLinked({ id: "o1", title: "T", contactId: "c-hidden", contact: { id: "c-hidden", name: "Secret" } }, refs);
    expect(out).toEqual({ id: "o1", title: "T", contactId: "c-hidden", contact: null });
  });

  it("drops a hidden company on the record itself", () => {
    const out = scrubLinked({ id: "c-visible", name: "A", company: { id: "co-hidden", name: "Secret Co" } }, refs);
    expect(out.company).toBeNull();
    expect(JSON.stringify(out)).not.toContain("Secret Co");
  });

  it("drops a hidden company nested under a visible contact", () => {
    const out = scrubLinked({ id: "o1", contact: { id: "c-visible", name: "A", company: { id: "co-hidden", name: "Secret Co" } } }, refs);
    expect(out.contact).toEqual({ id: "c-visible", name: "A", company: null });
  });

  it("fails closed: a linked object without an id is dropped", () => {
    const contact: Link = { name: "No id" };
    const company: Link = { name: "No id Co" };
    const out = scrubLinked({ id: "x", contact, company }, refs);
    expect(out.contact).toBeNull();
    expect(out.company).toBeNull();
  });

  it("leaves null links, records without links and non-objects alone", () => {
    expect(scrubLinked({ id: "x", contact: null, company: null }, refs)).toEqual({ id: "x", contact: null, company: null });
    expect(scrubLinked({ id: "x", title: "T" }, refs)).toEqual({ id: "x", title: "T" });
    expect(scrubLinked(null, refs)).toBeNull();
  });

  it("scrubs every element of an array", () => {
    const out = scrubLinked([{ id: "a", contact: { id: "c-hidden" } }, { id: "b", contact: { id: "c-visible" } }], refs);
    expect(out).toEqual([{ id: "a", contact: null }, { id: "b", contact: { id: "c-visible" } }]);
  });

  it("does not mutate its input", () => {
    const rec = { id: "o1", contact: { id: "c-hidden", name: "Secret" } };
    scrubLinked(rec, refs);
    expect(rec.contact).toEqual({ id: "c-hidden", name: "Secret" });
  });
});

describe("no service token value in the repository", () => {
  it("src/, mini-services/ and scripts/ do not contain the retired fallback literal", () => {
    const retired = ["nexora", "dev", "internal", "token"].join("-");
    const hits: string[] = [];
    const walk = (dir: string): void => {
      for (const entry of readdirSync(dir, { withFileTypes: true })) {
        if (["node_modules", "sessions", ".next"].includes(entry.name)) continue;
        const full = path.join(dir, entry.name);
        if (entry.isDirectory()) walk(full);
        else if (/\.(ts|tsx|js|mjs|json|md|sh)$/.test(entry.name) && readFileSync(full, "utf8").includes(retired)) hits.push(full);
      }
    };
    for (const root of ["src", "mini-services", "scripts"]) walk(path.join(process.cwd(), root));
    expect(hits).toEqual([]);
  });
});

describe("readOrCreateDevToken", () => {
  const dir = mkdtempSync(path.join(tmpdir(), "nexora-dev-token-"));
  afterAll(() => rmSync(dir, { recursive: true, force: true }));
  // NTFS carries no POSIX mode bits: statSync always reports 0o666 there.
  const ownerOnly = process.platform === "win32" ? 0o666 : 0o600;

  it("creates a random 256-bit token readable by the owner only, and reuses it", () => {
    const file = path.join(dir, "a");
    const token = readOrCreateDevToken(file);
    expect(token).toMatch(/^[0-9a-f]{64}$/);
    expect(statSync(file).mode & 0o777).toBe(ownerOnly);
    expect(readOrCreateDevToken(file)).toBe(token);
    expect(readFileSync(file, "utf8").trim()).toBe(token);
  });

  it("two installs get different tokens", () => {
    expect(readOrCreateDevToken(path.join(dir, "b"))).not.toBe(readOrCreateDevToken(path.join(dir, "c")));
  });

  it("tightens an existing token file that others can read to owner-only", () => {
    const file = path.join(dir, "e");
    const token = "ab".repeat(32);
    writeFileSync(file, token + "\n");
    chmodSync(file, 0o644);
    expect(readOrCreateDevToken(file)).toBe(token);
    expect(statSync(file).mode & 0o777).toBe(ownerOnly);
  });

  it("refuses a file that does not hold a valid token instead of using it", () => {
    const file = path.join(dir, "d");
    writeFileSync(file, "short");
    expect(() => readOrCreateDevToken(file)).toThrow(/not a valid dev service token/);
  });
});
