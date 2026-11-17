/**
 * NEXORA Motion Language — "Midnight Majlis".
 *
 * Single source of truth for motion engineering: durations, easings, spring
 * presets, travel distances, stagger math and reusable framer-motion variants.
 *
 * Conventions:
 * - DURATIONS are milliseconds and mirror the `--motion-*` custom properties
 *   in globals.css. framer-motion expects seconds — use `sec()` or DURATIONS_S.
 * - Animate transform/opacity only. No layout properties.
 * - Every animated surface must degrade under prefers-reduced-motion:
 *   components gate with `useMotionSafe()`; CSS keyframes are neutered
 *   globally in globals.css.
 *
 * NOTE: `useMotionSafe` is a client hook. The plain token/variant exports can
 * be imported anywhere, but anything *rendering* them must be a client
 * component ("use client").
 */

import { useReducedMotion } from "framer-motion";
import type { Transition, Variants } from "framer-motion";

/* ---------------------------------- time ---------------------------------- */

/** Motion durations in milliseconds — mirrors `--motion-*` in globals.css. */
export const DURATIONS = {
  instant: 120,
  fast: 180,
  base: 240,
  slow: 420,
  ambient: 800,
} as const;

/** Milliseconds to seconds (framer-motion transition unit). */
export function sec(ms: number): number {
  return Math.max(ms, 1) / 1000;
}

/** framer-motion-ready durations, in seconds. */
export const DURATIONS_S = {
  instant: sec(DURATIONS.instant),
  fast: sec(DURATIONS.fast),
  base: sec(DURATIONS.base),
  slow: sec(DURATIONS.slow),
  ambient: sec(DURATIONS.ambient),
} as const;

/* --------------------------------- easings -------------------------------- */

export type BezierEasing = [number, number, number, number];

/** Signature cubic-beziers — mirror the `--ease-*` tokens in globals.css. */
export const EASINGS = {
  /** General micro-interactions: confident start, soft landing. */
  standard: [0.22, 1, 0.36, 1] as BezierEasing,
  /** Entrances: quick departure, long settle. */
  entrance: [0.16, 1, 0.3, 1] as BezierEasing,
  /** Exits: accelerate out of the frame. */
  exit: [0.4, 0, 1, 1] as BezierEasing,
};

/* --------------------------------- springs -------------------------------- */

export interface SpringPreset {
  stiffness: number;
  damping: number;
  mass?: number;
}

export const SPRINGS = {
  soft: { stiffness: 260, damping: 30 },
  gentle: { stiffness: 180, damping: 26 },
  snappy: { stiffness: 400, damping: 34 },
} satisfies Record<string, SpringPreset>;

/** framer `Transition` for a spring preset. */
export function springTransition(preset: SpringPreset = SPRINGS.soft): Transition {
  return { type: "spring", stiffness: preset.stiffness, damping: preset.damping, mass: preset.mass };
}

/* -------------------------------- distances ------------------------------- */

/** Travel distances in px — small, precise, Linear-grade. */
export const DISTANCES = {
  enter1: 8,
  enter2: 16,
  lift: 2,
} as const;

/* --------------------------------- stagger -------------------------------- */

export const STAGGER = {
  items: 0.04,
  cards: 0.06,
  /** Hard ceiling: a long list never holds the eye for more than ~0.5s. */
  cap: 0.5,
} as const;

/** Cascade delay (seconds) for item `index`, clamped so the total stays under `cap`. */
export function staggerItems(index: number, step: number = STAGGER.items, cap: number = STAGGER.cap): number {
  return Math.min(Math.max(index, 0) * step, cap);
}

/** Slightly roomier rhythm for card grids. */
export function staggerCards(index: number, step: number = STAGGER.cards, cap: number = STAGGER.cap): number {
  return staggerItems(index, step, cap);
}

/* --------------------------------- variants ------------------------------- */

export const fadeIn: Variants = {
  hidden: { opacity: 0 },
  show: { opacity: 1, transition: { duration: DURATIONS_S.base, ease: EASINGS.entrance } },
};

export function fadeInUp(distance: number = DISTANCES.enter2): Variants {
  return {
    hidden: { opacity: 0, y: distance },
    show: { opacity: 1, y: 0, transition: { duration: DURATIONS_S.base, ease: EASINGS.entrance } },
  };
}

export const staggerContainer: Variants = {
  hidden: {},
  show: { transition: { delayChildren: 0.02, staggerChildren: STAGGER.items } },
};

export const staggerItem: Variants = {
  hidden: { opacity: 0, y: DISTANCES.enter1 },
  show: { opacity: 1, y: 0, transition: { duration: DURATIONS_S.base, ease: EASINGS.entrance } },
};

export const pageEnter: Variants = {
  hidden: { opacity: 0, y: 12 },
  show: { opacity: 1, y: 0, transition: { duration: DURATIONS_S.base, ease: EASINGS.entrance } },
};

export const pageExit: Variants = {
  hidden: { opacity: 0, y: -8 },
  show: { opacity: 1, y: 0, transition: { duration: DURATIONS_S.base, ease: EASINGS.entrance } },
  exit: { opacity: 0, y: -8, transition: { duration: DURATIONS_S.fast, ease: EASINGS.exit } },
};

export const scaleIn: Variants = {
  hidden: { opacity: 0, scale: 0.97 },
  show: { opacity: 1, scale: 1, transition: { duration: DURATIONS_S.fast, ease: EASINGS.entrance } },
};

/* ------------------------------ RTL awareness ----------------------------- */

export type Dir = "ltr" | "rtl";

/**
 * Inline-end enter offset: +24px in LTR, mirrored to -24px in RTL.
 * Pure and deterministic (SSR-safe) — pass the direction explicitly,
 * e.g. `rtlX(lang === "ar" ? "rtl" : "ltr")`.
 */
export function rtlX(dir: Dir = "ltr"): number {
  return dir === "rtl" ? -24 : 24;
}

/** Drawer docked at the inline END (right in LTR / left in RTL). */
export function drawerRight(dir: Dir = "ltr"): Variants {
  const x = rtlX(dir);
  return {
    hidden: { opacity: 0, x },
    show: { opacity: 1, x: 0, transition: { duration: DURATIONS_S.base, ease: EASINGS.entrance } },
    exit: { opacity: 0, x, transition: { duration: DURATIONS_S.fast, ease: EASINGS.exit } },
  };
}

/** Drawer docked at the inline START (left in LTR / right in RTL). */
export function drawerStart(dir: Dir = "ltr"): Variants {
  const x = -rtlX(dir);
  return {
    hidden: { opacity: 0, x },
    show: { opacity: 1, x: 0, transition: { duration: DURATIONS_S.base, ease: EASINGS.entrance } },
    exit: { opacity: 0, x, transition: { duration: DURATIONS_S.fast, ease: EASINGS.exit } },
  };
}

/* ------------------------------ reduced motion ---------------------------- */

/**
 * True when motion is welcome (the user has NOT asked for reduced motion).
 * `useReducedMotion()` returns null during SSR and first paint — treated as
 * motion-safe so server and client markup agree, then corrected on hydration.
 * Pair with the global CSS guards in globals.css.
 */
export function useMotionSafe(): boolean {
  return useReducedMotion() !== true;
}
