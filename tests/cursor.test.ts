/**
 * Unit tests — src/lib/cursor.ts (pure, opaque stateless cursor pagination).
 *
 * Contract under test:
 *  - decodeCursor: round-trips base64url(JSON {i, v}) for string and number v
 *    (encode is private, so cursors are hand-built with Buffer — plus one
 *    round-trip through the public windowResult surface).
 *  - Forgiving degradation: null/undefined/"" → null; raw length > 512 → null
 *    (even for otherwise-valid cursors); garbage / non-base64url → null;
 *    valid base64url of non-JSON → null; JSON of the wrong shape (missing/empty
 *    i, non-string i, missing/typed-wrong v, arrays, scalars) → null;
 *    EXTRA fields are tolerated and stripped.
 *  - pageLimit: absent/invalid → default; otherwise floor + clamp to [min, max].
 *  - keysetBefore: newest-first keyset clause from a numeric cursor; unusable
 *    cursors (null, string v, NaN/Infinity/out-of-range v) → null.
 *  - windowResult: limit+1 window → page slice + next cursor from the page's
 *    last row; short/exact windows → no cursor; null sort value → no cursor.
 */
import { describe, expect, it } from "vitest";
import {
  decodeCursor,
  keysetBefore,
  pageLimit,
  windowResult,
  type CursorPayload,
} from "@/lib/cursor";

/** Mirror of the module-private encode (base64url of UTF-8 JSON) for building
 *  test fixtures by hand. */
const enc = (p: CursorPayload): string =>
  Buffer.from(JSON.stringify(p), "utf8").toString("base64url");

describe("cursor — decodeCursor round-trips", () => {
  it("encodes/decodes a numeric sort value (epoch ms)", () => {
    const payload: CursorPayload = { i: "opp_42", v: 1_700_000_000_000 };
    expect(decodeCursor(enc(payload))).toEqual({ i: "opp_42", v: 1_700_000_000_000 });
  });

  it("encodes/decodes a string sort value", () => {
    const payload: CursorPayload = { i: "row-7", v: "2027-01-15" };
    expect(decodeCursor(enc(payload))).toEqual({ i: "row-7", v: "2027-01-15" });
  });

  it("round-trips non-ASCII ids (UTF-8 through base64url)", () => {
    const payload: CursorPayload = { i: "صفقة-١٢٣", v: 42 };
    expect(decodeCursor(enc(payload))).toEqual({ i: "صفقة-١٢٣", v: 42 });
  });

  it("round-trips through the public windowResult surface", () => {
    const rows = [
      { id: "r1", at: 300 },
      { id: "r2", at: 200 },
      { id: "r3", at: 100 },
    ];
    const w = windowResult(rows, 2, (row) => row.at);
    expect(w.nextCursor).not.toBeNull();
    expect(decodeCursor(w.nextCursor)).toEqual({ i: "r2", v: 200 });
  });
});

describe("cursor — decodeCursor null/absent input", () => {
  it.each([null, undefined, ""])("raw %p → null", (raw) => {
    expect(decodeCursor(raw)).toBeNull();
  });
});

describe("cursor — decodeCursor rejects unusable raw strings", () => {
  it("raw length over 512 → null, even for garbage", () => {
    expect(decodeCursor("A".repeat(513))).toBeNull();
  });

  it("raw length over 512 → null, even for an otherwise-VALID cursor (guard is length-first)", () => {
    const long = enc({ i: "x".repeat(373), v: 1 }); // 516 base64url chars
    expect(long.length).toBeGreaterThan(512);
    expect(decodeCursor(long)).toBeNull();
  });

  it("a valid cursor of exactly 512 raw chars still decodes (boundary inclusive)", () => {
    const edge = enc({ i: "x".repeat(370), v: 1 });
    expect(edge.length).toBe(512);
    const decoded = decodeCursor(edge);
    expect(decoded).not.toBeNull();
    expect(decoded!.i).toBe("x".repeat(370));
    expect(decoded!.v).toBe(1);
  });

  it("garbage / invalid base64url → null", () => {
    expect(decodeCursor("!!!not-base64!!!")).toBeNull();
    expect(decodeCursor("????")).toBeNull();
  });

  it("valid base64url of non-JSON text → null", () => {
    expect(decodeCursor(Buffer.from("hello", "utf8").toString("base64url"))).toBeNull();
    expect(decodeCursor(Buffer.from("123abc", "utf8").toString("base64url"))).toBeNull();
  });

  it("valid base64url of JSON that is not a cursor object → null", () => {
    expect(decodeCursor(Buffer.from("{}", "utf8").toString("base64url"))).toBeNull(); // empty object
    expect(decodeCursor(Buffer.from("[1,2]", "utf8").toString("base64url"))).toBeNull(); // array
    expect(decodeCursor(Buffer.from("null", "utf8").toString("base64url"))).toBeNull();
    expect(decodeCursor(Buffer.from("42", "utf8").toString("base64url"))).toBeNull();
    expect(decodeCursor(Buffer.from('"x"', "utf8").toString("base64url"))).toBeNull();
  });

  it("JSON of the wrong cursor shape → null", () => {
    expect(decodeCursor(enc({ v: 1 } as unknown as CursorPayload))).toBeNull(); // missing i
    expect(decodeCursor(enc({ i: "", v: 1 }))).toBeNull(); // empty i
    expect(decodeCursor(enc({ i: 5, v: "x" } as unknown as CursorPayload))).toBeNull(); // i not a string
    expect(decodeCursor(enc({ i: "a" } as unknown as CursorPayload))).toBeNull(); // missing v
    expect(decodeCursor(enc({ i: "a", v: null } as unknown as CursorPayload))).toBeNull(); // v null
    expect(decodeCursor(enc({ i: "a", v: true } as unknown as CursorPayload))).toBeNull(); // v boolean
    expect(decodeCursor(enc({ i: "a", v: [] } as unknown as CursorPayload))).toBeNull(); // v array
  });

  it("extra fields are tolerated and stripped (shape-only validation)", () => {
    const raw = Buffer.from(
      JSON.stringify({ i: "a", v: 2, extra: true, nested: { q: 1 } }),
      "utf8"
    ).toString("base64url");
    expect(decodeCursor(raw)).toStrictEqual({ i: "a", v: 2 });
  });
});

describe("cursor — pageLimit", () => {
  it("absent, empty or whitespace raw → default", () => {
    expect(pageLimit(null)).toBe(50);
    expect(pageLimit(undefined as unknown as null)).toBe(50);
    expect(pageLimit("")).toBe(50);
    expect(pageLimit("   ")).toBe(50);
  });

  it("non-numeric raw → default", () => {
    expect(pageLimit("abc")).toBe(50);
    expect(pageLimit("12px")).toBe(50); // Number("12px") is NaN
  });

  it("numeric raw → floored to an integer", () => {
    expect(pageLimit("25")).toBe(25);
    expect(pageLimit("10.9")).toBe(10);
  });

  it("clamps into [min, max]", () => {
    expect(pageLimit("5")).toBe(10); // below min
    expect(pageLimit("0")).toBe(10);
    expect(pageLimit("-3")).toBe(10);
    expect(pageLimit("500")).toBe(100); // above max
  });

  it("custom def/max/min override the defaults", () => {
    expect(pageLimit(null, 20, 30, 15)).toBe(20);
    expect(pageLimit("abc", 20, 30, 15)).toBe(20);
    expect(pageLimit("25", 20, 30, 15)).toBe(25);
    expect(pageLimit("7", 20, 30, 15)).toBe(15); // below custom min
    expect(pageLimit("99", 20, 30, 15)).toBe(30); // above custom max
  });
});

describe("cursor — keysetBefore", () => {
  const ms = 1_700_000_000_000;

  it("numeric cursor → strictly-older OR same-instant-smaller-id clause", () => {
    expect(keysetBefore("createdAt", { i: "x", v: ms })).toEqual({
      OR: [
        { createdAt: { lt: new Date(ms) } },
        { createdAt: new Date(ms), id: { lt: "x" } },
      ],
    });
  });

  it("uses the requested field name", () => {
    const clause = keysetBefore("receivedAt", { i: "y", v: ms });
    expect(clause).toEqual({
      OR: [
        { receivedAt: { lt: new Date(ms) } },
        { receivedAt: new Date(ms), id: { lt: "y" } },
      ],
    });
  });

  it("null cursor → null (caller falls back to the first page)", () => {
    expect(keysetBefore("createdAt", null)).toBeNull();
  });

  it("string sort value → null (keyset needs an epoch-ms number)", () => {
    expect(keysetBefore("createdAt", { i: "x", v: "2027-01-15" })).toBeNull();
  });

  it("non-finite or out-of-range v → null", () => {
    expect(keysetBefore("createdAt", { i: "x", v: Number.NaN })).toBeNull();
    expect(keysetBefore("createdAt", { i: "x", v: Number.POSITIVE_INFINITY })).toBeNull();
    expect(keysetBefore("createdAt", { i: "x", v: 1e16 })).toBeNull(); // invalid Date range
  });
});

describe("cursor — windowResult", () => {
  const rows = [
    { id: "r1", at: 300 },
    { id: "r2", at: 200 },
    { id: "r3", at: 100 },
  ];

  it("rows beyond the limit → page sliced to the limit + next cursor from the page's last row", () => {
    const w = windowResult(rows, 2, (row) => row.at);
    expect(w.page).toEqual(rows.slice(0, 2));
    expect(decodeCursor(w.nextCursor)).toEqual({ i: "r2", v: 200 });
  });

  it("rows exactly at the limit → full page, no next cursor", () => {
    const w = windowResult(rows.slice(0, 2), 2, (row) => row.at);
    expect(w.page).toEqual(rows.slice(0, 2));
    expect(w.nextCursor).toBeNull();
  });

  it("rows under the limit → full page, no next cursor", () => {
    const w = windowResult(rows.slice(0, 1), 2, (row) => row.at);
    expect(w.page).toEqual(rows.slice(0, 1));
    expect(w.nextCursor).toBeNull();
  });

  it("empty rows → empty page, no cursor", () => {
    const none: { id: string; at: number }[] = [];
    const w = windowResult(none, 2, (row) => row.at);
    expect(w.page).toEqual([]);
    expect(w.nextCursor).toBeNull();
  });

  it("null sort value on the page's last row → no next cursor (honest window end)", () => {
    const w = windowResult(rows, 2, (row) => (row.id === "r2" ? null : row.at));
    expect(w.page).toEqual(rows.slice(0, 2));
    expect(w.nextCursor).toBeNull();
  });

  it("string sort values flow through the cursor", () => {
    const w = windowResult(rows, 2, (row) => `${row.at}-key`);
    expect(decodeCursor(w.nextCursor)).toEqual({ i: "r2", v: "200-key" });
  });
});
