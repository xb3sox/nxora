import { NextRequest, NextResponse } from "next/server";
import { requireUser, handleError } from "@/lib/session";
import { runVerification } from "@/lib/mission-control";

/**
 * POST /api/mission-control/verify — run independent verification probes.
 * Body: { probeKeys?: string[] } — omit to run all probes.
 * Probes re-check the real product (DB integrity, code invariants, test/CI/ops
 * presence). FAIL on a previously verified milestone reopens it (regression).
 */
export async function POST(req: NextRequest) {
  try {
    await requireUser(req);
    let probeKeys: string[] | undefined;
    try {
      const body = (await req.json()) as { probeKeys?: string[] };
      if (Array.isArray(body?.probeKeys)) probeKeys = body.probeKeys.map(String);
    } catch {
      // empty body → run all probes
    }
    const { runs, codeVersion } = await runVerification("nexora", { probeKeys });
    const failed = runs.filter((r) => r.result === "FAIL" || r.result === "ERROR").length;
    return NextResponse.json({
      codeVersion,
      summary: {
        total: runs.length,
        passed: runs.filter((r) => r.result === "PASS").length,
        failed,
        skipped: runs.filter((r) => r.result === "SKIP").length,
        regressions: runs.flatMap((r) => r.regressions),
        promotions: runs.flatMap((r) => r.promotions),
      },
      runs,
    });
  } catch (err) {
    return handleError(err);
  }
}
