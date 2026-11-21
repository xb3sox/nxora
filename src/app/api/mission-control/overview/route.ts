import { NextRequest, NextResponse } from "next/server";
import { requireUser, handleError } from "@/lib/session";
import { getMissionControlOverview } from "@/lib/mission-control";

/** GET /api/mission-control/overview — compact state for the floating widget. */
export async function GET(req: NextRequest) {
  try {
    await requireUser(req);
    const data = await getMissionControlOverview();
    if (!data) {
      return NextResponse.json({ error: "Mission Control is not initialized. Seed the baseline first." }, { status: 404 });
    }
    return NextResponse.json(data);
  } catch (err) {
    return handleError(err, req);
  }
}
