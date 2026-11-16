import { db } from "@/lib/db";

/**
 * GET /api/health — liveness + DB readiness probe.
 *
 * Intentionally unauthenticated: uptime monitors must be able to call it
 * without a session cookie. Returns no business data — only connectivity,
 * latency, uptime and version. Reports 503 when the database is unreachable.
 */
export const dynamic = "force-dynamic";

export async function GET() {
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
