"use client";

import * as React from "react";
import { cn } from "@/lib/utils";
import { ChevronLeft, Radar } from "lucide-react";
import { SegmentedBar, timeAgo } from "./shared";
import type { OverviewPayload } from "./types";

/**
 * Floating Progress Widget — compact, persistent, always visible in-app.
 * Answers: where are we (verified delivery), what's blocking (critical blockers),
 * what's happening now. Click opens the full Mission Control side panel.
 *
 * Layout uses logical properties (end-*) so the widget anchors to the inline
 * end of the reading direction: bottom-right in LTR, bottom-left in RTL — the
 * same side the panel slides in from.
 */
export function MissionControlWidget({
  overview,
  onOpen,
}: {
  overview: OverviewPayload | null;
  onOpen: () => void;
}) {
  if (!overview) return null;

  const { product, dimensions, blockers, gates, needsReview } = overview;
  const critical = blockers.critical;
  const verification = dimensions.verification.percent;
  const delivery = dimensions.delivery.percent;

  // Status color system: emerald = production ready, amber = awaiting human
  // approval (attention), muted = normal development; red is reserved for
  // blockers (the critical chip below), never for routine progress.
  const statusDot =
    product.status === "PRODUCTION_READY"
      ? "bg-emerald-500"
      : product.status === "AWAITING_APPROVAL"
        ? "bg-amber-500"
        : "bg-foreground/25";

  // ---- mobile: compact ring button ----
  const R = 15;
  const C = 2 * Math.PI * R;
  const arc = (C * verification) / 100;

  return (
    <>
      {/* Mobile — compact circular launcher with blocker badge */}
      <button
        type="button"
        onClick={onOpen}
        aria-label={`Open Mission Control — ${product.statusLabel}. Verified ${verification}%, ${critical} critical blockers.`}
        data-testid="mc-widget-mobile"
        className="fixed bottom-[calc(3.25rem+env(safe-area-inset-bottom))] end-3 z-40 flex h-[52px] w-[52px] items-center justify-center rounded-full border bg-card shadow-lg transition-transform hover:scale-105 active:scale-95 motion-reduce:transition-none motion-reduce:hover:scale-100 motion-reduce:active:scale-100 sm:hidden"
      >
        <svg viewBox="0 0 36 36" className="h-11 w-11 -rotate-90" aria-hidden="true">
          <circle cx="18" cy="18" r={R} fill="none" strokeWidth="3" className="stroke-muted" />
          <circle
            cx="18"
            cy="18"
            r={R}
            fill="none"
            strokeWidth="3"
            strokeLinecap="round"
            className={critical > 0 ? "stroke-red-500" : "stroke-emerald-500"}
            strokeDasharray={`${arc} ${C - arc}`}
          />
        </svg>
        <Radar className="absolute h-4.5 w-4.5 text-foreground/70" aria-hidden="true" />
        {critical > 0 && (
          <span
            className="absolute -end-0.5 -top-0.5 flex h-5 min-w-5 items-center justify-center rounded-full bg-red-600 px-1 text-[10px] font-bold text-white ring-2 ring-card"
            aria-hidden="true"
          >
            {critical}
          </span>
        )}
      </button>

      {/* Desktop — persistent mini card */}
      <button
        type="button"
        onClick={onOpen}
        aria-label={`Open Mission Control — ${product.name}: ${product.statusLabel}. Verified ${verification}%, ${critical} critical blockers.`}
        data-testid="mc-widget"
        className={cn(
          "group fixed bottom-[calc(3rem+env(safe-area-inset-bottom))] end-5 z-40 hidden w-[264px] flex-col gap-2 rounded-xl border bg-card/95 p-3 text-start shadow-lg backdrop-blur transition-all hover:border-foreground/20 hover:shadow-xl motion-reduce:transition-none sm:flex"
        )}
      >
        <div className="flex items-center gap-2">
          <span className={cn("h-2 w-2 shrink-0 rounded-full", statusDot)} aria-hidden="true" />
          <span className="text-[12.5px] font-semibold tracking-[0.14em]">{product.name}</span>
          <span className="truncate text-[10.5px] text-muted-foreground">{product.statusLabel}</span>
          <ChevronLeft
            className="ms-auto h-3.5 w-3.5 shrink-0 text-muted-foreground rtl:-scale-x-100"
            aria-hidden="true"
          />
        </div>

        <SegmentedBar
          verified={overview.statusCounts["COMPLETE_VERIFIED"] ?? 0}
          implemented={overview.statusCounts["IMPLEMENTED_UNVERIFIED"] ?? 0}
          progressing={overview.statusCounts["IN_PROGRESS"] ?? 0}
          blocked={overview.statusCounts["BLOCKED"] ?? 0}
          unknown={(overview.statusCounts["NOT_STARTED"] ?? 0) + (overview.statusCounts["UNKNOWN"] ?? 0)}
        />

        <div className="flex items-center justify-between gap-2 text-[10.5px] text-muted-foreground">
          <span className="font-tnum tabular-nums">
            Verified <span className="font-semibold text-foreground">{verification}%</span>
            <span className="mx-1.5 text-border">·</span>
            Delivery {delivery}%
          </span>
          <span className="flex items-center gap-1.5">
            {critical > 0 ? (
              <span className="inline-flex items-center gap-1 rounded-full bg-red-500/10 px-1.5 py-0.5 font-semibold text-red-600 ring-1 ring-red-500/25">
                <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-red-500 motion-reduce:animate-none" aria-hidden="true" />
                {critical} critical
              </span>
            ) : (
              <span className="text-emerald-600">no critical blockers</span>
            )}
          </span>
        </div>

        <div className="flex items-center justify-between gap-2 border-t border-border/60 pt-1.5 text-[10.5px]">
          <span className="truncate text-muted-foreground" title={product.currentActivity ?? undefined}>
            {product.currentActivity ?? "Idle"}
          </span>
          <span className="shrink-0 text-muted-foreground/70 tabular-nums">
            gates {gates.passed}/{gates.mandatoryTotal}
            {needsReview ? " · review" : ""}
          </span>
        </div>
        {overview.product.lastReconciledAt && (
          <span className="sr-only">Last reconciled {timeAgo(overview.product.lastReconciledAt)}</span>
        )}
      </button>
    </>
  );
}
