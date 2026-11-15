import { NextRequest, NextResponse } from "next/server";
import { requireUser, handleError, HttpError } from "@/lib/session";
import { db } from "@/lib/db";

/**
 * PATCH /api/mission-control/blockers/[id] — update blocker status.
 * Body: { status: "OPEN" | "IN_PROGRESS" | "RESOLVED" | "WAIVED", note?: string }
 * Resolving/waiving is recorded in status history and product activity.
 */
export async function PATCH(req: NextRequest, ctx: { params: Promise<{ id: string }> }) {
  try {
    const user = await requireUser(req);
    const { id } = await ctx.params;
    const body = (await req.json()) as { status?: string; note?: string };
    const allowed = ["OPEN", "IN_PROGRESS", "RESOLVED", "WAIVED"];
    if (!body.status || !allowed.includes(body.status)) {
      throw new HttpError(400, `status must be one of ${allowed.join(", ")}`);
    }
    const blocker = await db.mcBlocker.findUnique({ where: { key: id } });
    if (!blocker) throw new HttpError(404, "Blocker not found");

    const updated = await db.mcBlocker.update({
      where: { id: blocker.id },
      data: { status: body.status, updatedAt: new Date() },
    });

    await db.mcStatusChange.create({
      data: {
        productId: blocker.productId,
        blockerId: blocker.id,
        subject: blocker.title,
        fromStatus: blocker.status,
        toStatus: body.status,
        reason: body.note?.trim() || `Blocker status updated to ${body.status}.`,
        actor: `human:${user.name}`,
      },
    });
    await db.mcActivity.create({
      data: {
        productId: blocker.productId,
        kind: "BLOCKER",
        title:
          body.status === "RESOLVED"
            ? `Blocker resolved: ${blocker.title}`
            : body.status === "WAIVED"
              ? `Blocker waived: ${blocker.title}`
              : `Blocker ${body.status.toLowerCase()}: ${blocker.title}`,
        detail: body.note?.trim(),
        actor: `human:${user.name}`,
      },
    });

    return NextResponse.json(updated);
  } catch (err) {
    return handleError(err);
  }
}
