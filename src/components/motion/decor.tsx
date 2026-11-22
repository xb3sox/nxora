"use client";

/**
 * NEXORA decor primitives — library-grade texture and light.
 *
 * Derived from the best MIT-licensed patterns (Magic UI's DotPattern /
 * BorderBeam lineage, adapted to this house's motion language):
 *
 * - Zero JavaScript per animation frame (all motion is CSS/compositor).
 * - Every primitive is decorative: aria-hidden, pointer-events-none.
 * - Every primitive degrades to nothing (or a static equivalent) under
 *   prefers-reduced-motion and on browsers without @property.
 * - RTL-neutral: dot grids and conic sweeps are direction-symmetric.
 *
 * The CSS contract lives in globals.css (.beam-ring, .dots-fade, .hero-glow).
 */

import * as React from "react";

import { cn } from "@/lib/utils";

/* -------------------------------------------------------------------------- */
/*                                 DotPattern                                  */
/* -------------------------------------------------------------------------- */

export interface DotPatternProps extends React.ComponentPropsWithoutRef<"svg"> {
  /** Grid cell in px (default 22 — whisper texture, not a halftone). */
  spacing?: number;
  /** Dot radius in px (default 1.4). */
  radius?: number;
}

/**
 * Subtle dot-grid texture (Magic UI pattern lineage). Absolutely positioned
 * to fill its nearest positioned ancestor; pair with `.dots-fade` (radial
 * mask) so the grid dissolves before the container edges, and place inside
 * a `relative overflow-hidden` rounded container so corners clip cleanly.
 *
 * Ink weight is theme-aware via CSS color-mix in the class utilities —
 * default render is ~4% foreground, legible as texture, never as noise.
 */
export function DotPattern({ className, spacing = 22, radius = 1.4, ...props }: DotPatternProps) {
  const id = React.useId();
  return (
    <svg
      aria-hidden="true"
      {...props}
      className={cn(
        "pointer-events-none absolute inset-0 h-full w-full fill-foreground/[0.05] dark:fill-foreground/[0.06]",
        className,
      )}
    >
      <defs>
        <pattern
          id={id}
          width={spacing}
          height={spacing}
          patternUnits="userSpaceOnUse"
          patternContentUnits="userSpaceOnUse"
        >
          <circle cx={radius + 0.5} cy={radius + 0.5} r={radius} />
        </pattern>
      </defs>
      <rect width="100%" height="100%" strokeWidth={0} fill={`url(#${id})`} />
    </svg>
  );
}

/* -------------------------------------------------------------------------- */
/*                                 BorderBeam                                  */
/* -------------------------------------------------------------------------- */

export interface BorderBeamProps extends React.ComponentPropsWithoutRef<"span"> {
  /** Sweep duration in ms (default 8000 — slow, confident, never frantic). */
  durationMs?: number;
}

/**
 * A light segment traveling along the parent's existing border (conic-
 * gradient ring, compositor-animated via the registered --nx-beam-angle
 * custom property). Drop it inside any `relative rounded-* border` element:
 *
 *   <div className="relative rounded-2xl border border-border ...">
 *     <BorderBeam className="[--beam-color:var(--beam-accent)]" />
 *     ...
 *   </div>
 *
 * Reduced motion removes the ring entirely (globals.css). The beam overlays
 * the card's own border — borders stay, light travels.
 */
export function BorderBeam({ className, durationMs = 8000, style, ...props }: BorderBeamProps) {
  return (
    <span
      aria-hidden="true"
      {...props}
      className={cn("beam-ring", className)}
      style={{ "--beam-duration": `${durationMs}ms`, ...style } as React.CSSProperties}
    />
  );
}

/* -------------------------------------------------------------------------- */
/*                                 GlowSpot                                   */
/* -------------------------------------------------------------------------- */

/**
 * Whisper-weight radial light (`.hero-glow` / `.glow-halo` in globals.css).
 * Absolutely positioned; size and position via className. Intentionally
 * BELOW the 13% ink ceiling from the design audit — light, not a sticker.
 */
export function GlowSpot({ className, ...props }: React.ComponentPropsWithoutRef<"span">) {
  return (
    <span
      aria-hidden="true"
      {...props}
      className={cn("hero-glow pointer-events-none absolute", className)}
    />
  );
}
