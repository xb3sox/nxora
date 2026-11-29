/**
 * E2E global search (#12) + notes masking in search (R1, PR #10).
 * Uses seeded contacts (prisma/seed.ts): Layla is Basem's PRIVATE contact with
 * Arabic name + notes; Yousef is Basem's SHARED contact with an Arabic name.
 */
import { beforeAll, describe, expect, it } from "vitest";
import { BASEM, IBRAHEM, api, body, requireServer } from "./helpers";

type Hit = { id: string; name: string; ownerId: string; notes?: string; notesAr?: string };
const search = async (userId: string, q: string) => {
  const res = await api(`/api/search?q=${encodeURIComponent(q)}`, { userId });
  expect(res.status).toBe(200);
  return (await body<{ contacts: Hit[] }>(res)).contacts;
};

beforeAll(requireServer);

describe("global search", () => {
  it("finds a contact by its Arabic name, owner sees both note fields", async () => {
    const hits = await search(BASEM, "ليلى");
    const layla = hits.find(h => h.name === "Layla Al-Harbi");
    expect(layla).toBeDefined();
    expect(layla?.notes).toBeTruthy();
    expect(layla?.notesAr).toBeTruthy();
  });

  it("never returns another partner's PRIVATE contact", async () => {
    const hits = await search(IBRAHEM, "ليلى");
    expect(hits.find(h => h.name === "Layla Al-Harbi")).toBeUndefined();
  });

  it("returns a SHARED contact to the other partner without private notes", async () => {
    const hits = await search(IBRAHEM, "يوسف");
    const yousef = hits.find(h => h.name === "Yousef Barakat");
    expect(yousef).toBeDefined();
    expect(yousef?.ownerId).toBe(BASEM);
    expect(yousef).not.toHaveProperty("notes");
    expect(yousef).not.toHaveProperty("notesAr");
  });

  it("matches English text case-insensitively", async () => {
    const hits = await search(BASEM, "layla al-harbi");
    expect(hits.some(h => h.name === "Layla Al-Harbi")).toBe(true);
  });
});
