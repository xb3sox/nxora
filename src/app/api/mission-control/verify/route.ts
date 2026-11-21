import { NextRequest, NextResponse } from "next/server";
import { requireUser, handleError, HttpError } from "@/lib/session";
import { runVerification, PROBES } from "@/lib/mission-control";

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
    if (probeKeys) {
      const known = new Set(PROBES.map((p) => p.key));
      const unknown = [...new Set(probeKeys)].filter((k) => !known.has(k));
      if (unknown.length > 0) {
        throw new HttpError(400, `Unknown probe key(s): ${unknown.join(", ")}`);
      }
      if (probeKeys.length === 0) {
        throw new HttpError(400, "probeKeys must contain at least one probe key");
      }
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
    return handleError(err, req);
  }
}
