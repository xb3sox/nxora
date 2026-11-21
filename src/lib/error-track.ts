import { db } from "@/lib/db";
import { publishRefresh } from "@/lib/events-bus";

/**
 * Lightweight in-MC error tracking (D30, register #14).
 *
 * Decision recorded in the roadmap: a third-party error service is a human
 * decision deferred to production; what the product needs NOW is honest,
 * zero-dependency observability inside Mission Control. This module is the
 * single capture path:
 *
 *   - API side:  unhandled route errors via `src/instrumentation.ts`
 *                (onRequestError) + handled 500s via `handleError(err, req)`.
 *   - Client side: the browser reporter posts window errors / unhandled
 *                rejections to POST /api/mission-control/errors.
 *
 * Contract: every exported function is best-effort and NEVER throws —
 * tracking must not break the request it observes (all failures swallowed).
 */

/** Ring-buffer cap. Beyond this, the oldest rows are pruned on insert. */
const CAP = 200;
/** Rows older than this are pruned opportunistically. */
const RETENTION_DAYS = 7;
/** Prune on ~10% of inserts (error volume is low; keeps write path cheap). */
const PRUNE_PROBABILITY = 0.1;

export type McErrorKind = "API" | "CLIENT";

export type McErrorInput = {
  kind: McErrorKind;
  path: string;
  message: string;
  method?: string;
  status?: number;
  userAgent?: string | null;
};

function clip(value: string | null | undefined, max: number): string | undefined {
  if (value == null) return undefined;
  const v = value.slice(0, max);
  return v.length > 0 ? v : undefined;
}

/** Best-effort insert into the error ring buffer. Never throws. */
export async function recordMcError(input: McErrorInput): Promise<void> {
  try {
    await db.mcErrorEvent.create({
      data: {
        kind: input.kind,
        path: clip(input.path, 300) ?? "unknown",
        message: clip(input.message, 600) ?? "unknown error",
        method: clip(input.method, 10),
        status: input.status,
        userAgent: clip(input.userAgent, 200),
      },
    });
    if (Math.random() < PRUNE_PROBABILITY) await pruneMcErrors();
    // A new server error is ops-alert material (D32) — wake the bell.
    if (input.kind === "API") publishRefresh("*", ["notifications"]);
  } catch {
    // Swallowed by design (fresh clone pre-migration, transient lock, ...).
  }
}

/** Prune the ring buffer to CAP rows and drop rows past retention. */
export async function pruneMcErrors(): Promise<void> {
  try {
    const cutoff = new Date(Date.now() - RETENTION_DAYS * 24 * 60 * 60 * 1000);
    await db.mcErrorEvent.deleteMany({ where: { createdAt: { lt: cutoff } } });
    // Prune to the CAP: find the CAP-th newest row's timestamp and delete older.
    const boundary = await db.mcErrorEvent.findMany({
      orderBy: { createdAt: "desc" },
      skip: CAP,
      take: 1,
      select: { createdAt: true },
    });
    if (boundary.length > 0) {
      await db.mcErrorEvent.deleteMany({ where: { createdAt: { lt: boundary[0].createdAt } } });
    }
  } catch {
    // Swallowed by design.
  }
}
