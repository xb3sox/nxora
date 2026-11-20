import { db } from "@/lib/db";
import { consumeRateLimit, RATE_LIMITS } from "@/lib/rate-limit";
import type { NextRequest } from "next/server";

/**
 * GET /api/health — liveness + DB readiness probe.
 *
 * Intentionally unauthenticated: uptime monitors must be able to call it
 * without a session cookie. Returns no business data — only connectivity,
 * latency, uptime and version. Reports 503 when the database is unreachable.
 * Bounded per IP (D20) so it cannot be hammered unauthenticated.
 */
export const dynamic = "force-dynamic";

export async function GET(req: NextRequest) {
  const ip = req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ?? "local";
  const rl = await consumeRateLimit(`health:${ip}`, RATE_LIMITS.anon);
  if (!rl.ok) {
    return Response.json({ error: "Too many requests" }, {
      status: 429,
      headers: { "Retry-After": String(rl.retryAfterSec) },
    });
  }
  const startedAt = Date.now();
  try {
    await db.$queryRaw`SELECT 1`;
    return Response.json({
      status: "ok",
      db: { connected: true, latencyMs: Date.now() - startedAt },
      uptimeSeconds: Math.round(process.uptime()),
      version: process.env.npm_package_version ?? "0.2.1",
      timestamp: new Date().toISOString(),
    });
  } catch (err) {
    console.error("[nexora:health] database check failed:", err);
    return Response.json(
      {
        status: "degraded",
        db: { connected: false, latencyMs: Date.now() - startedAt },
        timestamp: new Date().toISOString(),
      },
      { status: 503 }
    );
  }
}
