/**
 * Unit tests — src/lib/utils.ts (cn re-export, optional sanity suite).
 *
 * The `cn` package is a clsx + tailwind-merge drop-in: falsy input is skipped,
 * strings join with spaces, and conflicting Tailwind classes resolve to the
 * last one. Four sanity cases pin that contract.
 */
import { describe, expect, it } from "vitest";
import { cn } from "@/lib/utils";

describe("utils — cn", () => {
  it("no input → empty string", () => {
    expect(cn()).toBe("");
  });

  it("joins truthy string arguments with single spaces", () => {
    expect(cn("a", "b")).toBe("a b");
    expect(cn("px-2", "py-1", "font-bold")).toBe("px-2 py-1 font-bold");
  });

  it("skips falsy arguments (false, null, undefined)", () => {
    expect(cn(false && "x", null, undefined, "y")).toBe("y");
    expect(cn("", "z")).toBe("z");
  });

  it("resolves conflicting Tailwind classes (last wins)", () => {
    expect(cn("p-2", "p-4")).toBe("p-4");
    expect(cn("text-sm", "text-lg", "font-bold")).toBe("text-lg font-bold");
  });

  it("supports object syntax with boolean values", () => {
    expect(cn({ a: true, b: false })).toBe("a");
    expect(cn({ a: true }, { b: true })).toBe("a b");
  });
});
