"use client";

import * as React from "react";
import { api } from "@/lib/api-client";
import type { OverviewPayload, DetailPayload } from "./types";

export const MC_REFRESH_EVENT = "mission-control:refresh";

export function useMissionControlOverview() {
  const [overview, setOverview] = React.useState<OverviewPayload | null>(null);
  const [error, setError] = React.useState<string | null>(null);

  const refresh = React.useCallback(() => {
    api<OverviewPayload>("/api/mission-control/overview")
      .then((d) => {
        setOverview(d);
        setError(null);
      })
      .catch((e) => setError(e instanceof Error ? e.message : String(e)));
  }, []);

  React.useEffect(() => {
    refresh();
    const onRefresh = () => refresh();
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

  const refresh = React.useCallback(() => {
    setLoading(true);
    api<DetailPayload>("/api/mission-control/detail")
      .then((d) => {
        setDetail(d);
        setError(null);
      })
      .catch((e) => setError(e instanceof Error ? e.message : String(e)))
      .finally(() => setLoading(false));
  }, []);

  React.useEffect(() => {
    if (!open) return;
    refresh();
    const onRefresh = () => refresh();
    window.addEventListener(MC_REFRESH_EVENT, onRefresh);
    return () => window.removeEventListener(MC_REFRESH_EVENT, onRefresh);
  }, [open, refresh]);

  return { detail, loading, error, refresh };
}
