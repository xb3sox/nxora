/**
 * Next.js instrumentation (D30).
 *
 * `onRequestError` fires for UNHANDLED errors in App Router route handlers
 * and server components — the ones that would otherwise only surface in the
 * server log. We mirror them into the Mission Control error ring buffer
 * (`McErrorEvent`) so the lightweight in-MC tracker sees the full picture
 * (handled 500s are captured separately via `handleError(err, req)`).
 *
 * Node runtime only; capture is best-effort and never rethrows — the hook
 * must not turn one error into two.
 */

export async function register() {
  // Nothing to register globally today; the file exists for onRequestError.
}

export async function onRequestError(
  err: unknown,
  request: { method?: string; path: string; headers: Record<string, string | undefined> },
  context: { routerKind: string; routePath: string; routeType: string }
) {
  if (process.env.NEXT_RUNTIME !== "nodejs") return;
  try {
    const { recordMcError } = await import("@/lib/error-track");
    await recordMcError({
      kind: "API",
      path: request.path || context.routePath || "unknown",
      message:
        err instanceof Error
          ? `${err.name}: ${err.message}`
          : String(err ?? "unknown error"),
      method: request.method,
      status: 500,
      userAgent: request.headers?.["user-agent"] ?? null,
    });
  } catch {
    // Swallowed by design — tracking must never amplify a failure.
  }
}
