"use client";

import * as React from "react";
import { LoadingCards, LoadingRows, PageContainer } from "./shared";
import { Shimmer } from "./motion-primitives";

/* =====================================================================
   O2 — lazy-view fallback skeletons (view-skeletons.tsx)

   The app shell (app-shell.tsx) lazy-loads the three heaviest views
   (deal-room / connections / ai) as separate chunks and swaps them in via
   state once their module resolves. While a module is genuinely in flight
   the shell renders one of these fallbacks in the view's place. Design
   contract:

   - Bilingual-neutral: NO text anywhere (a skeleton never speaks — the
     only strings in the shared Loading* helpers are aria-labels, never
     visible).
   - Height-plausible: each skeleton previews the same geometry the real
     view paints (PageContainer padding, ViewHeader block, the view's own
     Loading* recipe for its body), so the skeleton -> view swap is not a
     layout shape change.
   - Recipe-faithful: the bodies reuse the exact LoadingRows / LoadingCards
     helpers those views render while their data loads, imported from
     shared.tsx — which the shell already bundles statically, so these
     fallbacks add zero new module weight to the shell chunk.
   ===================================================================== */

/** Shared ViewHeader-shaped block: title line + sub line (+ action chips).
 *  Mirrors ViewHeader's flex-wrap geometry so the real header lands in the
 *  same footprint. */
function ViewHeaderSkeleton({
  titleW,
  subW,
  actions = 0,
}: {
  titleW: string;
  subW: string;
  /** How many h-8 button-shaped chips to preview in the action slot. */
  actions?: number;
}) {
  return (
    <div className="flex flex-wrap items-end justify-between gap-3 pb-1 pt-2" aria-hidden>
      <div className="min-w-0 flex-1">
        <Shimmer className={titleW} style={{ height: 28 }} />
        <Shimmer className={`mt-2.5 h-4 max-w-full ${subW}`} />
      </div>
      {actions > 0 && (
        <div className="flex shrink-0 items-center gap-2">
          {Array.from({ length: actions }).map((_, i) => (
            <Shimmer key={i} className="h-8 w-24 rounded-md" style={{ opacity: 1 - i * 0.15 }} />
          ))}
        </div>
      )}
    </div>
  );
}

/* -------------------------------------------------------------------------- */
/* Deal Room — ViewHeader + the four-lane pipeline board preview              */
/* -------------------------------------------------------------------------- */

/**
 * Deal Room opens with its header band, then the pipeline board: four lanes
 * in workflow order. Each lane previews a small header block plus the view's
 * own in-board loading recipe (LoadingRows — h-14 rows, descending opacity).
 */
export function DealRoomSkeleton() {
  return (
    <PageContainer>
      <ViewHeaderSkeleton titleW="w-44" subW="w-72" actions={2} />
      {/* Pipeline board — the real board is a min-w-max flex row of fixed-width
          lanes; the preview clips at the container edge exactly like the real
          board does on narrow canvases. */}
      <div className="mt-6 flex items-start gap-4 overflow-hidden" aria-hidden>
        {[3, 2, 2, 1].map((rows, i) => (
          <div key={i} className="w-[272px] shrink-0 sm:w-[296px]">
            <Shimmer className="mb-3 h-9 w-36 rounded-lg" style={{ opacity: 1 - i * 0.1 }} />
            <LoadingRows rows={rows} />
          </div>
        ))}
      </div>
    </PageContainer>
  );
}

/* -------------------------------------------------------------------------- */
/* Nexora AI — ViewHeader + full-height transcript panel + composer           */
/* -------------------------------------------------------------------------- */

/**
 * The AI view is a full-height column: header, flex-1 transcript card (the
 * empty state centers a hero tile, a title line and suggestion chips), and
 * the composer card pinned below it. The preview keeps that exact column so
 * the h-full PageFade box never collapses during the chunk fetch.
 */
export function AiSkeleton() {
  return (
    <PageContainer className="flex h-full min-h-0 flex-col">
      <ViewHeaderSkeleton titleW="w-40" subW="w-[24rem]" />
      {/* Transcript panel — same rounded card recipe as the real transcript */}
      <div
        className="mt-3 flex min-h-0 flex-1 flex-col rounded-xl border border-border bg-card elev-1 p-4 md:p-5"
        aria-hidden
      >
        <div className="flex flex-1 flex-col items-center justify-center gap-4">
          <Shimmer className="size-14 rounded-2xl" />
          <Shimmer className="h-5 w-52 rounded-md" />
          <Shimmer className="h-3.5 w-72 max-w-full rounded-md" />
          <div className="mt-2 flex flex-wrap justify-center gap-2">
            {Array.from({ length: 4 }).map((_, i) => (
              <Shimmer key={i} className="h-9 w-44 rounded-full" style={{ opacity: 1 - i * 0.09 }} />
            ))}
          </div>
        </div>
      </div>
      {/* Composer — one elevation step above the transcript card, like the real one */}
      <div className="mt-3 shrink-0 rounded-xl border border-border bg-card elev-2 p-2.5" aria-hidden>
        <Shimmer className="h-[72px] w-full rounded-lg" />
      </div>
    </PageContainer>
  );
}

/* -------------------------------------------------------------------------- */
/* Channels — ViewHeader + the channels grid loading recipe                    */
/* -------------------------------------------------------------------------- */

/**
 * The Channels hub renders header + centered content column; while its data
 * loads the view itself shows LoadingCards (count 2, 2-col grid) — the
 * fallback previews exactly that recipe, centered via the same my-auto
 * block the real view uses.
 */
export function ConnectionsSkeleton() {
  return (
    <PageContainer className="flex h-full min-h-0 flex-col">
      <ViewHeaderSkeleton titleW="w-40" subW="w-80" />
      <div className="my-auto" aria-hidden>
        <LoadingCards count={2} className="mt-6 grid gap-3 lg:grid-cols-2" />
      </div>
    </PageContainer>
  );
}
