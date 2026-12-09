/**
 * Unit tests — record-link checks (src/lib/related.ts, issue #44).
 *
 * A link (task → record, deal → opportunity, introduction → opportunity, …)
 * may only point at something the caller can see; a hidden record and a
 * missing one give the same answer. The database is an in-memory fake.
 */
import { beforeEach, describe, expect, it, vi } from "vitest";

type Row = Record<string, unknown> & { id: string };
const state = vi.hoisted(() => ({
  tables: {} as Record<string, Array<Record<string, unknown> & { id: string }>>,
  broken: false,
  lastWhere: {} as Record<string, unknown>,
}));

vi.mock("@/lib/db", () => {
  const model = (name: string) => ({
    findUnique: async ({ where }: { where: { id: string } }) => {
      if (state.broken) throw new Error("db down");
      return (state.tables[name] ?? []).find((r) => r.id === where.id) ?? null;
    },
    findMany: async ({ where }: { where?: { OR?: Array<Record<string, unknown>> } } = {}) => {
      state.lastWhere[name] = where;
      const rows = state.tables[name] ?? [];
      if (!where?.OR) return rows;
      return rows.filter((r) => where.OR!.some((c) => Object.entries(c).every(([k, v]) => r[k] === v)));
    },
  });
  return { db: new Proxy({}, { get: (_t, prop: string) => model(prop) }) };
});

import { assertLinkable, visibleRefs, visibleRelatedId } from "@/lib/related";
import { HttpError } from "@/lib/session";

const ME = "u1";
const OTHER = "u2";

beforeEach(() => {
  state.broken = false;
  state.lastWhere = {};
  const rows = (prefix: string): Row[] => [
    { id: `${prefix}-mine`, ownerId: ME, visibility: "PRIVATE" },
    { id: `${prefix}-shared`, ownerId: OTHER, visibility: "SHARED" },
    { id: `${prefix}-hidden`, ownerId: OTHER, visibility: "PRIVATE" },
  ];
  state.tables = {
    user: [{ id: ME }, { id: OTHER }],
    opportunity: rows("opp"),
    contact: rows("contact"),
    company: rows("company"),
    deal: [
      { id: "deal-in", participants: [{ userId: ME }, { userId: OTHER }] },
      { id: "deal-out", participants: [{ userId: OTHER }] },
    ],
    inboxItem: [{ id: "inbox-mine", ownerId: ME }, { id: "inbox-theirs", ownerId: OTHER }],
  };
});

describe("visibleRelatedId", () => {
  it.each(["OPPORTUNITY", "CONTACT", "COMPANY"])("%s: own and shared records are linkable, the other partner's private one is not", async (type) => {
    const p = type.toLowerCase().replace("opportunity", "opp");
    expect(await visibleRelatedId(type, `${p}-mine`, ME)).toBe(true);
    expect(await visibleRelatedId(type, `${p}-shared`, ME)).toBe(true);
    expect(await visibleRelatedId(type, `${p}-hidden`, ME)).toBe(false);
    expect(await visibleRelatedId(type, `${p}-hidden`, OTHER)).toBe(true);
    expect(await visibleRelatedId(type, `${p}-mine`, OTHER)).toBe(false);
    expect(await visibleRelatedId(type, "does-not-exist", ME)).toBe(false);
  });

  it("DEAL: only a participant may link a deal", async () => {
    expect(await visibleRelatedId("DEAL", "deal-in", ME)).toBe(true);
    expect(await visibleRelatedId("DEAL", "deal-out", ME)).toBe(false);
    expect(await visibleRelatedId("DEAL", "does-not-exist", ME)).toBe(false);
  });

  it("INBOX: captures are owner-only", async () => {
    expect(await visibleRelatedId("INBOX", "inbox-mine", ME)).toBe(true);
    expect(await visibleRelatedId("INBOX", "inbox-theirs", ME)).toBe(false);
    expect(await visibleRelatedId("INBOX", "does-not-exist", ME)).toBe(false);
  });

  it("an unknown type is never linkable", async () => {
    expect(await visibleRelatedId("USER", ME, ME)).toBe(false);
    expect(await visibleRelatedId("", "opp-mine", ME)).toBe(false);
  });

  it("fails closed when the lookup throws", async () => {
    state.broken = true;
    expect(await visibleRelatedId("CONTACT", "contact-mine", ME)).toBe(false);
  });
});

describe("assertLinkable", () => {
  const refusal = async (p: Promise<void>) => {
    const e = await p.then(() => null, (err: unknown) => err);
    expect(e).toBeInstanceOf(HttpError);
    return { status: (e as HttpError).status, message: (e as HttpError).message };
  };

  it("no link (null, undefined, empty) is always fine", async () => {
    await expect(assertLinkable("CONTACT", null, ME)).resolves.toBeUndefined();
    await expect(assertLinkable("CONTACT", undefined, ME)).resolves.toBeUndefined();
    await expect(assertLinkable("COMPANY", "", ME)).resolves.toBeUndefined();
  });

  it("a visible record is accepted", async () => {
    await expect(assertLinkable("CONTACT", "contact-mine", ME)).resolves.toBeUndefined();
    await expect(assertLinkable("COMPANY", "company-shared", ME)).resolves.toBeUndefined();
  });

  it("a hidden record and a missing one are refused with the same 400", async () => {
    const hidden = await refusal(assertLinkable("CONTACT", "contact-hidden", ME));
    const missing = await refusal(assertLinkable("CONTACT", "does-not-exist", ME));
    expect(hidden).toEqual({ status: 400, message: "Invalid related record" });
    expect(missing).toEqual(hidden);
  });

  it("a value that is not a string id is refused", async () => {
    expect(await refusal(assertLinkable("CONTACT", { id: "contact-mine" }, ME))).toEqual({ status: 400, message: "Invalid related record" });
    expect(await refusal(assertLinkable("COMPANY", 42, ME))).toEqual({ status: 400, message: "Invalid related record" });
  });

  it("an unchanged link is kept even after the record was un-shared", async () => {
    await expect(assertLinkable("CONTACT", "contact-hidden", ME, "contact-hidden")).resolves.toBeUndefined();
    // ...but moving to another hidden record is still refused.
    expect((await refusal(assertLinkable("CONTACT", "contact-hidden", ME, "contact-mine"))).status).toBe(400);
  });
});

describe("visibleRefs", () => {
  it("lists exactly the contacts and companies the user owns or that are shared", async () => {
    const mine = await visibleRefs(ME);
    expect([...mine.contacts].sort()).toEqual(["contact-mine", "contact-shared"]);
    expect([...mine.companies].sort()).toEqual(["company-mine", "company-shared"]);
    const theirs = await visibleRefs(OTHER);
    expect([...theirs.contacts].sort()).toEqual(["contact-hidden", "contact-shared"]);
    expect(state.lastWhere.contact).toEqual({ OR: [{ ownerId: OTHER }, { visibility: "SHARED" }] });
  });
});
