/**
 * E2E — one-tap opportunity from a capture (#35).
 *
 * POST /api/inbox/[id]/opportunity creates an opportunity from the capture's
 * stored AI draft, with the partner's edited values winning. Contract:
 *  - owner only: the other partner gets 404 and nothing is created (R1);
 *  - budget lands as integer minor units (R2);
 *  - the extraction Evidence is untouched — still AI_EXTRACTED and the same
 *    verdict it had before (R4: never auto-verified).
 *
 * Fixture: Basem's seeded voice note "Voice note after Layla meeting"
 * (draft: BUYER, budgetSar 1,800,000, linked to Layla). Every opportunity this
 * suite creates carries an E2E- title and is deleted in afterAll.
 */
import { describe, it, expect, beforeAll, afterAll } from "vitest";
import { api, body, requireServer, unique, BASEM, IBRAHEM, type OpportunityRecord } from "./helpers";

interface InboxRow { id: string; subject: string | null; status: string; contactId: string | null }
interface EvidenceRow { id: string; origin: string; status: string }

const createdOpps: Array<{ id: string; owner: string }> = [];
const createdCaptures: string[] = [];
let capture: InboxRow;
let evidenceBefore: EvidenceRow;

async function aiEvidence(captureId: string): Promise<EvidenceRow | undefined> {
  const res = await api(`/api/evidence?subjectType=INBOX&subjectId=${captureId}`, { userId: BASEM });
  const d = await body<{ evidence: EvidenceRow[] }>(res);
  return d.evidence.find((e) => e.origin === "AI_EXTRACTED");
}

beforeAll(async () => {
  await requireServer();
  const d = await body<{ items: InboxRow[] }>(await api("/api/inbox?limit=100", { userId: BASEM }));
  const row = d.items.find((i) => i.subject === "Voice note after Layla meeting");
  if (!row) throw new Error("seeded capture 'Voice note after Layla meeting' not found for Basem");
  capture = row;
  const ev = await aiEvidence(row.id);
  if (!ev) throw new Error("seeded capture has no AI_EXTRACTED evidence");
  evidenceBefore = ev;
});

afterAll(async () => {
  for (const o of createdOpps) await api(`/api/opportunities/${o.id}`, { method: "DELETE", userId: o.owner });
  for (const id of createdCaptures) await api(`/api/inbox/${id}`, { method: "DELETE", userId: IBRAHEM });
});

describe("create opportunity from a capture draft", () => {
  it("the other partner cannot create from a capture they do not own (404, nothing created)", async () => {
    const title = unique("draft-foreign");
    const res = await api(`/api/inbox/${capture.id}/opportunity`, { method: "POST", userId: IBRAHEM, body: { title } });
    expect(res.status).toBe(404);
    for (const who of [IBRAHEM, BASEM]) {
      const list = await body<{ opportunities: OpportunityRecord[] }>(
        await api(`/api/opportunities?q=${encodeURIComponent(title)}`, { userId: who })
      );
      expect(list.opportunities.filter((o) => o.title === title)).toHaveLength(0);
    }
  });

  it("the owner creates it in one call — draft defaults, minor-unit budget, evidence untouched", async () => {
    const title = unique("draft-owner");
    const res = await api(`/api/inbox/${capture.id}/opportunity`, { method: "POST", userId: BASEM, body: { title } });
    expect(res.status).toBe(201);
    const { opportunity } = await body<{ opportunity: OpportunityRecord & { contactId: string | null; source: string | null } }>(res);
    createdOpps.push({ id: opportunity.id, owner: BASEM });

    expect(opportunity.title).toBe(title); // the edited value wins
    expect(opportunity.ownerId).toBe(BASEM);
    expect(opportunity.visibility).toBe("PRIVATE");
    expect(opportunity.category).toBe("BUYER"); // from the draft
    expect(opportunity.currency).toBe("SAR");
    expect(opportunity.budgetCents).toBe(180_000_000); // SAR 1,800,000 → halalas
    expect(Number.isInteger(opportunity.budgetCents)).toBe(true);
    expect(opportunity.contactId).toBe(capture.contactId); // linked person carried over
    expect(opportunity.source).toBe("voice");

    // R4: the AI evidence keeps its origin and verdict — creation never verifies.
    const after = await aiEvidence(capture.id);
    expect(after?.id).toBe(evidenceBefore.id);
    expect(after?.origin).toBe("AI_EXTRACTED");
    expect(after?.status).toBe(evidenceBefore.status);
  });

  it("an edited budget is converted at the boundary to integer minor units", async () => {
    const title = unique("draft-budget");
    const res = await api(`/api/inbox/${capture.id}/opportunity`, {
      method: "POST",
      userId: BASEM,
      body: { title, budget: "1234.56", category: "SELLER", contactId: null },
    });
    expect(res.status).toBe(201);
    const { opportunity } = await body<{ opportunity: OpportunityRecord & { contactId: string | null } }>(res);
    createdOpps.push({ id: opportunity.id, owner: BASEM });
    expect(opportunity.budgetCents).toBe(123456);
    expect(opportunity.category).toBe("SELLER");
    expect(opportunity.contactId).toBeNull();
  });

  it("a capture without a draft needs a title; with one it creates", async () => {
    const res = await api("/api/inbox", {
      method: "POST",
      userId: IBRAHEM,
      body: { channel: "MANUAL", senderName: unique("draft-sender"), content: "E2E capture without a draft." },
    });
    expect(res.status).toBe(201);
    const { item } = await body<{ item: { id: string } }>(res);
    createdCaptures.push(item.id);

    const missing = await api(`/api/inbox/${item.id}/opportunity`, { method: "POST", userId: IBRAHEM, body: {} });
    expect(missing.status).toBe(400);

    const title = unique("draft-plain");
    const ok = await api(`/api/inbox/${item.id}/opportunity`, { method: "POST", userId: IBRAHEM, body: { title } });
    expect(ok.status).toBe(201);
    const { opportunity } = await body<{ opportunity: OpportunityRecord }>(ok);
    createdOpps.push({ id: opportunity.id, owner: IBRAHEM });
    expect(opportunity.ownerId).toBe(IBRAHEM);
    expect(opportunity.budgetCents).toBeNull();
  });
});
