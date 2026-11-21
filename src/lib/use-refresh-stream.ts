"use client";

import { useEffect, useRef } from "react";

/**
 * The refresh stream (register #10 — SSE orchestrator, client side).
 *
 * ONE EventSource per app (mounted by the shell). Server mutations publish
 * named resource changes; this hook forwards them as a window event that
 * views subscribe to via `useResourceRefresh`. `hello` (connect catch-up)
 * fans out as an all-resources refresh so a reconnect heals any gap.
 *
 * Transport: EventSource cannot send headers, so the hook first POSTs the
 * session-authenticated ticket endpoint (fetch — cookie or x-nexora-session
 * fallback) and opens the stream with `?ticket=`. This works in cookie-
 * blocked embedded contexts, same as the connector socket tickets (D29).
 *
 * Degradation: on stream error the hook closes and retries with backoff
 * (1s→2s→5s→10s cap), fetching a fresh ticket each time (tickets expire).
 * Views keep a slow safety poll (their old interval, slowed to 120s), so a
 * permanently dead stream degrades to the pre-D34 polling behavior.
 */

export const REFRESH_EVENT = "nexora:refresh";

/** All resources the server can name — keep in sync with events-bus.ts. */
const ALL_RESOURCES = [
  "inbox",
  "tasks",
  "connections",
  "opportunities",
  "contacts",
  "deals",
  "notifications",
] as const;

const BACKOFF_MS = [1_000, 2_000, 5_000, 10_000];

export interface RefreshDetail {
  resources: string[];
}

export function dispatchRefresh(resources: string[]): void {
  window.dispatchEvent(new CustomEvent<RefreshDetail>(REFRESH_EVENT, { detail: { resources } }));
}

/** Mount once (app shell). Owns the single EventSource connection. */
export function useRefreshStream(enabled: boolean): void {
  const attemptRef = useRef(0);

  useEffect(() => {
    if (!enabled || typeof window === "undefined" || typeof EventSource === "undefined") return;

    let closed = false;
    let source: EventSource | null = null;
    let retryTimer: ReturnType<typeof setTimeout> | null = null;

    const open = async () => {
      try {
        // Fresh ticket per attempt — single-use connection credential.
        const { api } = await import("@/lib/api-client");
        const { ticket } = await api<{ ticket: string }>("/api/events/ticket", { method: "POST" });
        if (closed) return;
        source = new EventSource(`/api/events?ticket=${encodeURIComponent(ticket)}`);

        source.addEventListener("hello", () => {
          attemptRef.current = 0;
          dispatchRefresh([...ALL_RESOURCES]);
        });
        source.addEventListener("changed", (ev) => {
          try {
            const data = JSON.parse((ev as MessageEvent).data) as RefreshDetail;
            if (Array.isArray(data.resources) && data.resources.length > 0) {
              dispatchRefresh(data.resources);
            }
          } catch {
            /* malformed event — ignore, the safety poll covers drift */
          }
        });
        source.onerror = () => {
          // Deterministic reconnect: never rely on native retry with a stale
          // ticket URL — always close, back off, fetch a fresh ticket.
          source?.close();
          source = null;
          if (closed) return;
          const wait = BACKOFF_MS[Math.min(attemptRef.current, BACKOFF_MS.length - 1)];
          attemptRef.current += 1;
          retryTimer = setTimeout(() => void open(), wait);
        };
      } catch {
        // Ticket fetch failed (signed out, network) — retry slowly; the
        // unauthorized broadcast handles sign-out separately.
        if (closed) return;
        const wait = BACKOFF_MS[Math.min(attemptRef.current, BACKOFF_MS.length - 1)];
        attemptRef.current += 1;
        retryTimer = setTimeout(() => void open(), wait);
      }
    };

    void open();
    // A tab sleeping in the background drops the stream; on return to the
    // foreground force an immediate reconnect attempt + catch-up.
    const onVisible = () => {
      if (document.visibilityState === "visible" && !source) {
        if (retryTimer) clearTimeout(retryTimer);
        void open();
      }
    };
    document.addEventListener("visibilitychange", onVisible);

    return () => {
      closed = true;
      document.removeEventListener("visibilitychange", onVisible);
      if (retryTimer) clearTimeout(retryTimer);
      source?.close();
    };
  }, [enabled]);
}

/**
 * View-side subscription: refetch when any of `resources` changes upstream.
 * Server events carry a resource list (filtered, debounced 250ms so a burst
 * collapses into one refetch); the legacy plain `nexora:refresh` events —
 * dispatched locally after in-view mutations since D19 — carry no detail and
 * act as an any-resource wildcard (immediate, unfiltered), preserving the
 * pre-D34 contract exactly.
 */
export function useResourceRefresh(resources: readonly string[], refetch: () => void): void {
  const refetchRef = useRef(refetch);
  useEffect(() => {
    refetchRef.current = refetch;
  }, [refetch]);

  useEffect(() => {
    let timer: ReturnType<typeof setTimeout> | null = null;
    const wanted = new Set(resources);
    const onRefresh = (ev: Event) => {
      const detail = (ev as CustomEvent<RefreshDetail>).detail;
      // No detail = legacy local wildcard — refetch immediately.
      if (!detail || !Array.isArray(detail.resources)) {
        if (timer) clearTimeout(timer);
        refetchRef.current();
        return;
      }
      if (!detail.resources.some((r) => wanted.has(r))) return;
      if (timer) clearTimeout(timer);
      timer = setTimeout(() => refetchRef.current(), 250);
    };
    window.addEventListener(REFRESH_EVENT, onRefresh);
    return () => {
      window.removeEventListener(REFRESH_EVENT, onRefresh);
      if (timer) clearTimeout(timer);
    };
    // resources identity is stable at call sites (module consts / literals);
    // refetch identity churn is absorbed by refetchRef.
  }, [resources.join(",")]);
}
