/**
 * Unit tests — "New request" sheet helpers (D71): what one save sends to the
 * existing contact and opportunity routes, and the contact suggestions.
 */
import { describe, expect, it } from "vitest";
import { BLANK_REQUEST, newRequestError, planNewRequest, suggestContacts } from "@/lib/new-request";

describe("newRequestError", () => {
  it("needs what they want first, then who asks", () => {
    expect(newRequestError(BLANK_REQUEST)).toBe("want");
    expect(newRequestError({ ...BLANK_REQUEST, want: "   " })).toBe("want");
    expect(newRequestError({ ...BLANK_REQUEST, want: "تويوتا كامري" })).toBe("name");
    expect(newRequestError({ ...BLANK_REQUEST, want: "تويوتا كامري", name: "فهد" })).toBeNull();
    expect(newRequestError({ ...BLANK_REQUEST, want: "تويوتا كامري", contactId: "c1" })).toBeNull();
  });

  it("refuses a budget that is not a number or is negative; empty is fine", () => {
    const ok = { ...BLANK_REQUEST, want: "Camry", name: "Fahad" };
    expect(newRequestError({ ...ok, budget: "abc" })).toBe("budget");
    expect(newRequestError({ ...ok, budget: "-5" })).toBe("budget");
    expect(newRequestError({ ...ok, budget: "0" })).toBeNull();
    expect(newRequestError({ ...ok, budget: " 62500.50 " })).toBeNull();
  });
});

describe("planNewRequest", () => {
  it("new person: a private contact, then a SHARED BUYER opportunity whose keywords are the want (D72)", () => {
    const plan = planNewRequest({ contactId: "", name: "  Fahad   Al-Otaibi ", phone: " 0501234567 ", want: " تويوتا   كامري ", budget: "90000", city: " الرياض " });
    expect(plan.contact).toEqual({ name: "Fahad Al-Otaibi", phone: "0501234567", city: "الرياض", visibility: "PRIVATE" });
    expect(plan.opportunity).toEqual({
      title: "تويوتا كامري", category: "BUYER", requirements: "تويوتا كامري",
      budget: "90000", currency: "SAR", location: "الرياض", visibility: "SHARED",
    });
  });

  it("the request is shared whoever asks; a picked contact is not touched", () => {
    const plan = planNewRequest({ ...BLANK_REQUEST, contactId: "c1", want: "Camry" });
    expect(plan.contact).toBeNull();
    expect(plan.opportunity.visibility).toBe("SHARED");
  });

  it("existing contact: no contact is created, even with a name typed", () => {
    expect(planNewRequest({ ...BLANK_REQUEST, contactId: "c1", name: "Fahad", want: "Camry" }).contact).toBeNull();
  });

  it("optional fields left empty go out as null; the budget stays the typed text (the route converts it, R2)", () => {
    const plan = planNewRequest({ ...BLANK_REQUEST, name: "Fahad", want: "Camry" });
    expect(plan.contact).toEqual({ name: "Fahad", phone: null, city: null, visibility: "PRIVATE" });
    expect(plan.opportunity.budget).toBeNull();
    expect(plan.opportunity.location).toBeNull();
    expect(planNewRequest({ ...BLANK_REQUEST, name: "Fahad", want: "Camry", budget: " 62500.50 " }).opportunity.budget).toBe("62500.50");
  });
});

describe("suggestContacts", () => {
  const contacts = [
    { id: "1", name: "Abdullah Fahad", nameAr: "عبدالله فهد", phone: "+966 50 123 4567" },
    { id: "2", name: "Fahad Al-Otaibi", nameAr: "فهد العتيبي", phone: "0559876543" },
    { id: "3", name: "Sara", nameAr: null, phone: null },
  ];

  it("suggests nothing for empty text", () => {
    expect(suggestContacts(contacts, "")).toEqual([]);
    expect(suggestContacts(contacts, "   ")).toEqual([]);
  });

  it("matches either language, case ignored, names that start with the text first", () => {
    expect(suggestContacts(contacts, "fahad").map((c) => c.id)).toEqual(["2", "1"]);
    expect(suggestContacts(contacts, "فهد").map((c) => c.id)).toEqual(["2", "1"]);
    expect(suggestContacts(contacts, "SAR").map((c) => c.id)).toEqual(["3"]);
  });

  it("matches a phone from three digits up, whatever the spacing", () => {
    expect(suggestContacts(contacts, "501234").map((c) => c.id)).toEqual(["1"]);
    expect(suggestContacts(contacts, "55").map((c) => c.id)).toEqual([]);
  });

  it("is capped", () => {
    const many = Array.from({ length: 9 }, (_, i) => ({ id: String(i), name: `Fahad ${i}` }));
    expect(suggestContacts(many, "fahad")).toHaveLength(5);
    expect(suggestContacts(many, "fahad", 2)).toHaveLength(2);
  });
});
