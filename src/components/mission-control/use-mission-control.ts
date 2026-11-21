"use client";

import * as React from "react";
import { api } from "@/lib/api-client";
import type { OverviewPayload, DetailPayload } from "./types";

export const MC_REFRESH_EVENT = "mission-control:refresh";

/**
 * Abort helper — every fetch is cancellable and at most one request per hook is
 * in flight: a new refresh aborts the previous one, so a slow stale response
 * can never overwrite a fresh one, and unmount/close aborts cleanly (no
 * setState-after-unmount, no leaked timers or requests).
 */
function useAbortableFetch() {
  const aliveRef = React.useRef(true);
  const inflightRef = React.useRef<AbortController | null>(null);

  React.useEffect(() => {
    aliveRef.current = true;
    return () => {
      aliveRef.current = false;
      inflightRef.current?.abort();
    };
  }, []);

  const run = React.useCallback(
    <T,>(
      path: string,
      onOk: (data: T) => void,
      onErr: (message: string) => void
    ): AbortController => {
      inflightRef.current?.abort();
      const ctrl = new AbortController();
      inflightRef.current = ctrl;
      api<T>(path, { signal: ctrl.signal })
        .then((d) => {
          if (!aliveRef.current || ctrl.signal.aborted) return;
          onOk(d);
        })
        .catch((e: unknown) => {
          // Abort is expected lifecycle behavior, not an error state.
          if (ctrl.signal.aborted || !aliveRef.current) return;
          if (e instanceof DOMException && e.name === "AbortError") return;
          onErr(e instanceof Error ? e.message : String(e));
        });
      return ctrl;
    },
    []
  );

  return run;
}

export function useMissionControlOverview() {
  const [overview, setOverview] = React.useState<OverviewPayload | null>(null);
  const [error, setError] = React.useState<string | null>(null);
  const run = useAbortableFetch();

  const refresh = React.useCallback(() => {
    run<OverviewPayload>(
      "/api/mission-control/overview",
      (d) => {
        setOverview(d);
        setError(null);
      },
      (message) => {
        setError(message);
      }
    );
  }, [run]);

  React.useEffect(() => {
    refresh();
    // Legacy local wildcards (in-app mutations) still refresh MC; detailed
    // server refresh events (D34 SSE) are resource-scoped to app data and
    // would run a heavy verify on every capture — MC keeps its own 60s poll.
    const onRefresh = (ev: Event) => {
      if ((ev as CustomEvent).detail) return;
      refresh();
    };
    window.addEventListener(MC_REFRESH_EVENT, onRefresh);
    window.addEventListener("nexora:refresh", onRefresh);
    const interval = window.setInterval(refresh, 60_000);
    return () => {
      window.removeEventListener(MC_REFRESH_EVENT, onRefresh);
      window.removeEventListener("nexora:refresh", onRefresh);
      window.clearInterval(interval);
    };
  }, [refresh]);

  return { overview, error, refresh };
}

export function useMissionControlDetail(open: boolean) {
  const [detail, setDetail] = React.useState<DetailPayload | null>(null);
  const [loading, setLoading] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);
  const run = useAbortableFetch();

  // Opening the panel flips the spinner during render (react-hooks v7
  // set-state-in-effect: no setState in the effect body). The fetch itself
  // runs from the effect below; `false` initial covers mount-with-open.
  const [prevOpen, setPrevOpen] = React.useState(false);
  if (open !== prevOpen) {
    setPrevOpen(open);
    if (open) setLoading(true);
  }

  /** Fetch only — every setState lands in the abortable promise continuation,
   *  safe to call from an effect body. */
  const fetchDetail = React.useCallback(() => {
    run<DetailPayload>(
      "/api/mission-control/detail",
      (d) => {
        setDetail(d);
        setError(null);
        setLoading(false);
      },
      (message) => {
        setError(message);
        setLoading(false);
      }
    );
  }, [run]);

  /** Full refresh (spinner on, then fetch) — event contexts only (retry,
   *  refresh events, bump()). */
  const refresh = React.useCallback(() => {
    setLoading(true);
    fetchDetail();
  }, [fetchDetail]);

  React.useEffect(() => {
    if (!open) return;
    fetchDetail();
    const onRefresh = () => refresh();
    window.addEventListener(MC_REFRESH_EVENT, onRefresh);
    return () => window.removeEventListener(MC_REFRESH_EVENT, onRefresh);
  }, [open, fetchDetail, refresh]);

  return { detail, loading, error, refresh };
}

export type McErrorEventRow = {
  id: string;
  kind: string;
  method: string | null;
  path: string;
  status: number | null;
  message: string;
  userAgent: string | null;
  createdAt: string;
};

export type McErrorsPayload = {
  summary: { kept: number; last24h: number; api24h: number; client24h: number; cap: number };
  events: McErrorEventRow[];
};

/** Error feed for the panel (D30) — lazy like the detail hook. */
export function useMissionControlErrors(open: boolean) {
  const [data, setData] = React.useState<McErrorsPayload | null>(null);
  const run = useAbortableFetch();

  const refresh = React.useCallback(() => {
    run<McErrorsPayload>(
      "/api/mission-control/errors",
      (d) => setData(d),
      () => {
        /* the feed is auxiliary — failures just leave the last data */
      }
    );
  }, [run]);

  React.useEffect(() => {
    if (!open) return;
    refresh();
    const onRefresh = () => refresh();
    window.addEventListener(MC_REFRESH_EVENT, onRefresh);
    return () => window.removeEventListener(MC_REFRESH_EVENT, onRefresh);
  }, [open, refresh]);

  return data;
}
