"use client";

import * as React from "react";
import { fetchWithSession } from "@/lib/api-client";

/**
 * Client error reporter (D30 — lightweight in-MC error tracking).
 *
 * Mirrors uncaught window errors and unhandled promise rejections into the
 * Mission Control error ring buffer via POST /api/mission-control/errors.
 *
 * Hard rules (the reporter must never become the problem):
 *   - mounted only when Mission Control is enabled (same env gate as the panel)
 *   - best-effort: every fetch failure is swallowed, nothing retries
 *   - bounded: max 10 reports per session, exact-duplicate messages dropped
 *   - silent: renders nothing, logs nothing, never impacts the UI thread
 */

const MAX_REPORTS_PER_SESSION = 10;
const MESSAGE_CAP = 600;

export function ErrorReporter() {
  React.useEffect(() => {
    let reports = 0;
    const seen = new Set<string>();

    const post = (message: string) => {
      if (reports >= MAX_REPORTS_PER_SESSION || seen.has(message)) return;
      seen.add(message);
      reports += 1;
      const body = JSON.stringify({
        kind: "CLIENT",
        message: message.slice(0, MESSAGE_CAP),
        path: `${window.location.pathname}${window.location.search}`.slice(0, 300),
      });
      // keepalive so the report survives a navigating-away tab. Rides the
      // shared session transport (fetchWithSession) so the D45 CSRF token
      // covers this cookie-authed POST; its one-shot self-heal is the only
      // retry this best-effort path ever performs.
      void fetchWithSession("/api/mission-control/errors", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body,
        keepalive: true,
      }).catch(() => {
        /* swallowed by design */
      });
    };

    const onError = (ev: ErrorEvent) => {
      post(ev.error instanceof Error ? `${ev.error.name}: ${ev.error.message}` : ev.message || "window error");
    };
    const onRejection = (ev: PromiseRejectionEvent) => {
      const r = ev.reason;
      post(r instanceof Error ? `UnhandledRejection: ${r.name}: ${r.message}` : `UnhandledRejection: ${String(r ?? "unknown")}`);
    };

    window.addEventListener("error", onError);
    window.addEventListener("unhandledrejection", onRejection);
    return () => {
      window.removeEventListener("error", onError);
      window.removeEventListener("unhandledrejection", onRejection);
    };
  }, []);

  return null;
}
