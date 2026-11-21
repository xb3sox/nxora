import { NextRequest, NextResponse } from "next/server";
import { requireUser, handleError, HttpError } from "@/lib/session";
import { db } from "@/lib/db";
import { deriveProductStatus } from "@/lib/mission-control";

/**
 * POST /api/mission-control/gates/[id]/approve — human release approval.
 * Body: { note?: string }
 * Only the human-approval gate accepts approval, and only while every other
 * mandatory gate has PASSED. The building agent can never grant this.
 */
export async function POST(req: NextRequest, ctx: { params: Promise<{ id: string }> }) {
  try {
    const user = await requireUser(req);
    const { id } = await ctx.params;
    let note = "";
    try {
      const body = (await req.json()) as { note?: string };
      note = (body?.note ?? "").trim();
    } catch {
      // body optional
    }

    const gate = await db.mcReleaseGate.findUnique({ where: { key: id } });
    if (!gate) throw new HttpError(404, "Gate not found");
    if (!gate.requiresHumanApproval) {
      throw new HttpError(400, "This gate does not accept human approval records.");
    }
    if (gate.approvedAt) {
      // An approval is an immutable human decision record — it is never
      // silently overwritten. Refuse with the existing decision on record.
      throw new HttpError(
        409,
        `Release approval was already recorded by ${gate.approvedBy ?? "a product owner"} — approvals are immutable.`
      );
    }

    const allGates = await db.mcReleaseGate.findMany({ where: { productId: gate.productId } });
    const mandatoryOthers = allGates.filter(
      (g) => g.mandatory && g.id !== gate.id && g.status !== "NOT_APPLICABLE"
    );
    const unmet = mandatoryOthers.filter((g) => g.status !== "PASS");
    if (unmet.length > 0) {
      throw new HttpError(
        409,
        `Release approval is locked: ${unmet.length} mandatory gate(s) are not PASS yet (${unmet
          .slice(0, 3)
          .map((g) => g.name)
          .join(", ")}${unmet.length > 3 ? "…" : ""}).`
      );
    }

    const updated = await db.mcReleaseGate.update({
      where: { id: gate.id },
      data: {
        status: "PASS",
        approvedBy: user.name,
        approvedAt: new Date(),
        note: note || gate.note,
        lastCheckedAt: new Date(),
      },
    });

    await db.mcStatusChange.create({
      data: {
        productId: gate.productId,
        gateId: gate.id,
        subject: gate.name,
        fromStatus: gate.status,
        toStatus: "PASS",
        reason: note || `Human approval recorded by ${user.name}.`,
        actor: `human:${user.name}`,
      },
    });
    await db.mcActivity.create({
      data: {
        productId: gate.productId,
        kind: "GATE",
        title: `Human release approval recorded by ${user.name}`,
        detail: note || undefined,
        actor: `human:${user.name}`,
      },
    });

    const refreshed = await db.mcReleaseGate.findMany({ where: { productId: gate.productId } });
    const status = deriveProductStatus(refreshed);
    return NextResponse.json({ gate: updated, productStatus: status });
  } catch (err) {
    return handleError(err, req);
  }
}
