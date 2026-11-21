import { NextRequest, NextResponse } from "next/server";
import { requireUser, handleError } from "@/lib/session";
import { db } from "@/lib/db";
import { pruneMcErrors } from "@/lib/error-track";

/**
 * Mission Control error feed (D30 — lightweight in-MC error tracking).
 *
 * GET  — summary (total kept, last 24h, by kind) + the newest events.
 * POST — browser-reported client errors (window error / unhandled rejection)
 *        from the in-app reporter. Signed-in only; strict field caps; the
 *        reporter itself is best-effort and never blocks the UI. Only CLIENT
 *        rows are accepted — API rows come exclusively from server-side
 *        capture (instrumentation hook + handleError), so the feed cannot be
 *        forged into looking like server failures.
 */

const MAX_EVENTS = 50;

export async function GET(req: NextRequest) {
  try {
    await requireUser(req);
    const since24h = new Date(Date.now() - 24 * 60 * 60 * 1000);
    const [events, total, last24h, api24h, client24h] = await Promise.all([
      db.mcErrorEvent.findMany({ orderBy: { createdAt: "desc" }, take: MAX_EVENTS }),
      db.mcErrorEvent.count(),
      db.mcErrorEvent.count({ where: { createdAt: { gte: since24h } } }),
      db.mcErrorEvent.count({ where: { kind: "API", createdAt: { gte: since24h } } }),
      db.mcErrorEvent.count({ where: { kind: "CLIENT", createdAt: { gte: since24h } } }),
    ]);
    return NextResponse.json({
      summary: { kept: total, last24h, api24h, client24h, cap: 200 },
      events,
    });
  } catch (err) {
    return handleError(err, req);
  }
}

export async function POST(req: NextRequest) {
  try {
    await requireUser(req);
    const body = (await req.json().catch(() => null)) as
      | { message?: unknown; path?: unknown }
      | null;
    const message =
      typeof body?.message === "string" && body.message.trim().length > 0
        ? body.message.slice(0, 600)
        : null;
    if (!message) {
      return NextResponse.json({ error: "message is required" }, { status: 400 });
    }
    const path =
      typeof body?.path === "string" && body.path.length > 0 ? body.path.slice(0, 300) : "client";
    await db.mcErrorEvent.create({
      data: {
        kind: "CLIENT",
        path,
        message,
        userAgent: req.headers.get("user-agent")?.slice(0, 200) ?? null,
      },
    });
    // Opportunistic housekeeping on the report path (cheap at error volumes).
    await pruneMcErrors();
    return new NextResponse(null, { status: 204 });
  } catch (err) {
    return handleError(err, req);
  }
}
