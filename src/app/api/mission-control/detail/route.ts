import { NextRequest, NextResponse } from "next/server";
import { requireUser, handleError } from "@/lib/session";
import { getMissionControlDetail } from "@/lib/mission-control";

/** GET /api/mission-control/detail — full roadmap, gates, blockers and activity. */
export async function GET(req: NextRequest) {
  try {
    await requireUser(req);
    const data = await getMissionControlDetail();
    if (!data) {
      return NextResponse.json({ error: "Mission Control is not initialized. Seed the baseline first." }, { status: 404 });
    }
    return NextResponse.json(data);
  } catch (err) {
    return handleError(err, req);
  }
}
