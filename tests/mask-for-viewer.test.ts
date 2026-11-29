/** R1: private notes (EN + AR mirror) are owner-only on SHARED records. */
import { describe, expect, it } from "vitest";
import { maskForViewer } from "@/lib/session";

const row = { id: "c1", ownerId: "a", name: "X", notes: "secret", notesAr: "سري" };

describe("maskForViewer", () => {
  it("strips notes and notesAr for a non-owner", () => {
    const out = maskForViewer(row, "b");
    expect(out.notes).toBeUndefined();
    expect(out.notesAr).toBeUndefined();
    expect(out.name).toBe("X");
    expect(JSON.stringify(out)).not.toContain("secret");
  });

  it("keeps both note fields for the owner", () => {
    expect(maskForViewer(row, "a")).toEqual(row);
  });
});
