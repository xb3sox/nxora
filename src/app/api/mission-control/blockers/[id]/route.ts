import { NextRequest, NextResponse } from "next/server";
import { requireUser, handleError, HttpError } from "@/lib/session";
import { db } from "@/lib/db";

/**
 * PATCH /api/mission-control/blockers/[id] — update blocker status.
 * Body: { status: "OPEN" | "IN_PROGRESS" | "RESOLVED" | "WAIVED", note?: string }
 * Resolving/waiving is recorded in status history and product activity.
 * When the last open blocker of a milestone resolves, the milestone is
 * un-blocked to IMPLEMENTED_UNVERIFIED — independent probes must still
 * verify it before it can count as COMPLETE_VERIFIED.
 */
export async function PATCH(req: NextRequest, ctx: { params: Promise<{ id: string }> }) {
  try {
    const user = await requireUser(req);
    const { id } = await ctx.params;
    const parsed = (await req.json()) as { status?: unknown; note?: unknown } | null;
    const allowed = ["OPEN", "IN_PROGRESS", "RESOLVED", "WAIVED"];
    // A body that is not an object, or a status that is not text, is a 400 (D59).
    const body = {
      status: typeof parsed?.status === "string" ? parsed.status : "",
      note: typeof parsed?.note === "string" ? parsed.note : undefined,
    };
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

    // Milestone un-blocking: when the last active (OPEN or IN_PROGRESS)
    // blocker of the linked milestone is closed, move the milestone out of
    // BLOCKED/NOT_STARTED.
    // It becomes IMPLEMENTED_UNVERIFIED — promotion to COMPLETE_VERIFIED
    // still requires a passing independent probe (runVerification).
    const closed = body.status === "RESOLVED" || body.status === "WAIVED";
    if (closed && blocker.milestoneId) {
      const milestone = await db.mcMilestone.findUnique({
        where: { id: blocker.milestoneId },
      });
      if (milestone && (milestone.status === "BLOCKED" || milestone.status === "NOT_STARTED")) {
        const stillOpen = await db.mcBlocker.count({
          // IN_PROGRESS blockers are still active work — the milestone only
          // unblocks when nothing is OPEN *or* IN_PROGRESS against it.
          where: { milestoneId: blocker.milestoneId, status: { in: ["OPEN", "IN_PROGRESS"] } },
        });
        if (stillOpen === 0) {
          await db.mcMilestone.update({
            where: { id: milestone.id },
            data: { status: "IMPLEMENTED_UNVERIFIED" },
          });
          await db.mcStatusChange.create({
            data: {
              productId: blocker.productId,
              milestoneId: milestone.id,
              subject: milestone.name,
              fromStatus: milestone.status,
              toStatus: "IMPLEMENTED_UNVERIFIED",
              reason: `Last open blocker resolved: ${blocker.key}. Awaiting independent verification.`,
              actor: `human:${user.name}`,
            },
          });
          await db.mcActivity.create({
            data: {
              productId: blocker.productId,
              kind: "STATUS_CHANGE",
              title: `Un-blocked — awaiting verification: ${milestone.name}`,
              detail: `All blockers closed (${blocker.key} was the last). Probes must verify before completion.`,
              actor: `human:${user.name}`,
            },
          });
        }
      }
    }

    return NextResponse.json(updated);
  } catch (err) {
    return handleError(err, req);
  }
}
