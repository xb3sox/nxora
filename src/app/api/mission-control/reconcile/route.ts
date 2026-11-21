import { NextRequest, NextResponse } from "next/server";
import { requireUser, handleError } from "@/lib/session";
import { db } from "@/lib/db";
import { reconcile } from "@/lib/mission-control";

/**
 * POST /api/mission-control/reconcile — periodic reconciliation.
 * Compares the code fingerprint against the last recorded one, marks stale
 * evidence, reopens affected verified milestones (regressions), and detects
 * product audit-log drift since the last pass.
 */
export async function POST(req: NextRequest) {
  try {
    const user = await requireUser(req);
    const product = await db.mcProduct.findUnique({ where: { key: "nexora" } });
    if (!product) {
      return NextResponse.json({ error: "Mission Control is not initialized." }, { status: 404 });
    }
    const result = await reconcile(product.id);
    return NextResponse.json({ ...result, reconciledBy: user.name });
  } catch (err) {
    return handleError(err, req);
  }
}
