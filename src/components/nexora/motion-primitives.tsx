"use client";

/**
 * NEXORA motion primitives — "Midnight Majlis".
 *
 * Reusable, composable motion components built on the NEXORA Motion Language
 * (src/lib/motion.ts) and the CSS environment in globals.css. Every primitive
 * degrades gracefully under prefers-reduced-motion (renders its static
 * equivalent) and animates transform/opacity only.
 *
 * All primitives work standalone; none require a parent provider.
 */

import * as React from "react";
import {
  AnimatePresence,
  motion,
  useInView,
  useMotionValue,
  useSpring,
  useTransform,
} from "framer-motion";
import type { HTMLMotionProps } from "framer-motion";
import { cn } from "@/lib/utils";
import {
  DISTANCES,
  DURATIONS_S,
  EASINGS,
  SPRINGS,
  STAGGER,
  staggerItems,
  useMotionSafe,
} from "@/lib/motion";

/**
 * framer-motion re-types these DOM handlers; keep them out of prop interfaces
 * that are spread into BOTH plain elements and motion elements.
 */
const MOTION_CONFLICT_KEYS = [
  "onAnimationStart",
  "onAnimationEnd",
  "onAnimationIteration",
  "onDragStart",
  "onDrag",
  "onDragEnd",
] as const;

/* -------------------------------------------------------------------------- */
/*                                   Reveal                                   */
/* -------------------------------------------------------------------------- */

export type RevealTag = "div" | "li" | "section" | "span";

const REVEAL_TAGS = {
  div: motion.div,
  li: motion.li,
  section: motion.section,
  span: motion.span,
} as const;

export interface RevealProps {
  children?: React.ReactNode;
  className?: string;
  /** Extra delay in seconds (use `staggerItems(i)` for manual cascades). */
  delay?: number;
  /** Rise distance in px. Defaults to DISTANCES.enter2 (16px). */
  y?: number;
  /** Rendered element. Use "li" when the Reveal sits directly in a ul/ol. */
  as?: RevealTag;
  /** Reveal only once (default true). */
  once?: boolean;
}

/**
 * In-view, run-once fade + rise. When motion is unsafe it renders the plain
 * semantic element (div/li/section/span) — never an empty promise of motion.
 */
export function Reveal({
  children,
  className,
  delay = 0,
  y,
  as = "div",
  once = true,
}: RevealProps) {
  const safe = useMotionSafe();
  const distance = y ?? DISTANCES.enter2;

  if (!safe) {
    return React.createElement(as, { className }, children);
  }

  const Comp = REVEAL_TAGS[as];
  return (
    <Comp
      className={className}
      initial={{ opacity: 0, y: distance }}
      whileInView={{ opacity: 1, y: 0 }}
      viewport={{ once, margin: "-40px" }}
      transition={{ duration: DURATIONS_S.slow, delay, ease: EASINGS.entrance }}
    >
      {children}
    </Comp>
  );
}

/* -------------------------------------------------------------------------- */
/*                              Stagger / StaggerItem                          */
/* -------------------------------------------------------------------------- */

export interface StaggerProps extends React.ComponentPropsWithoutRef<"div"> {
  /** Per-item delay step in seconds (default STAGGER.items = 0.04). */
  step?: number;
  /** Hard ceiling for the total cascade in seconds (default 0.5). */
  cap?: number;
  /** Base delay in seconds applied to the whole cascade. */
  delay?: number;
  /** Rise distance in px. Defaults to DISTANCES.enter1 (8px). */
  distance?: number;
  /** Wrapper element. Use "ul"/"ol" with StaggerItem as="li" for lists. */
  as?: "div" | "ul" | "ol" | "section";
}

/**
 * Parent orchestrator. Auto-assigns cascade positions to its DIRECT
 * StaggerItem children (via cloneElement) and clamps the total cascade to
 * `cap` seconds. Items animate on mount — pair with PageFade for view
 * switches, or use Reveal for scroll-triggered singles.
 */
export function Stagger({
  children,
  className,
  step = STAGGER.items,
  cap = STAGGER.cap,
  delay = 0,
  distance,
  as = "div",
  ...rest
}: StaggerProps) {
  const indexed = React.Children.toArray(children).map((child, index) =>
    React.isValidElement(child) && child.type === StaggerItem
      ? React.cloneElement(child as React.ReactElement<StaggerItemProps>, {
          nxStaggerIndex: index,
          nxStaggerStep: step,
          nxStaggerCap: cap,
          nxStaggerDelay: delay,
          nxStaggerDistance: distance,
        })
      : child,
  );
  return React.createElement(as, { className, ...rest }, indexed);
}

export interface StaggerItemProps extends HTMLMotionProps<"div"> {
  children?: React.ReactNode;
  /** Overrides the auto-assigned cascade position from <Stagger>. */
  index?: number;
  as?: "div" | "li";
  /** Rise distance in px. Defaults to DISTANCES.enter1 (8px). */
  distance?: number;
  /** Extra delay (seconds) on top of the cascade slot. */
  delay?: number;
  /* Injected by <Stagger> — do not set manually. */
  nxStaggerIndex?: number;
  nxStaggerStep?: number;
  nxStaggerCap?: number;
  nxStaggerDelay?: number;
  nxStaggerDistance?: number;
}

/** Child of <Stagger>; also works standalone (pass `index` for a cascade). */
export function StaggerItem({
  children,
  className,
  index,
  as = "div",
  distance,
  delay: extraDelay = 0,
  nxStaggerIndex,
  nxStaggerStep,
  nxStaggerCap,
  nxStaggerDelay,
  nxStaggerDistance,
  ...rest
}: StaggerItemProps) {
  const safe = useMotionSafe();
  const slot = index ?? nxStaggerIndex ?? 0;
  const step = nxStaggerStep ?? STAGGER.items;
  const cap = nxStaggerCap ?? STAGGER.cap;
  const delay = (nxStaggerDelay ?? 0) + extraDelay + staggerItems(slot, step, cap);
  const dist = distance ?? nxStaggerDistance ?? DISTANCES.enter1;
  const transition = { duration: DURATIONS_S.base, delay, ease: EASINGS.entrance };

  if (!safe) {
    return React.createElement(as, { className, ...rest }, children);
  }

  if (as === "li") {
    return (
      <motion.li
        initial={{ opacity: 0, y: dist }}
        animate={{ opacity: 1, y: 0 }}
        transition={transition}
        {...(rest as unknown as HTMLMotionProps<"li">)}
      >
        {children}
      </motion.li>
    );
  }

  return (
    <motion.div
      initial={{ opacity: 0, y: dist }}
      animate={{ opacity: 1, y: 0 }}
      transition={transition}
      {...rest}
    >
      {children}
    </motion.div>
  );
}

/* -------------------------------------------------------------------------- */
/*                                  PageFade                                  */
/* -------------------------------------------------------------------------- */

export interface PageFadeProps extends HTMLMotionProps<"div"> {
  children?: React.ReactNode;
  /** Changing this key triggers the exit -> enter choreography. */
  viewKey: string | number;
}

/**
 * Wraps view content on mount switch (key-based): exits with pageExit,
 * enters with pageEnter. First mount does NOT animate (no double-fade with
 * the app shell). Static swap when motion is unsafe.
 */
export function PageFade({ viewKey, children, className, ...rest }: PageFadeProps) {
  const safe = useMotionSafe();

  if (!safe) {
    return <div className={className}>{children}</div>;
  }

  return (
    <AnimatePresence mode="wait" initial={false}>
      <motion.div
        key={viewKey}
        className={className}
        initial={{ opacity: 0, y: 12 }}
        animate={{ opacity: 1, y: 0 }}
        exit={{ opacity: 0, y: -8 }}
        transition={{ duration: DURATIONS_S.base, ease: EASINGS.entrance }}
        {...rest}
      >
        {children}
      </motion.div>
    </AnimatePresence>
  );
}

/* -------------------------------------------------------------------------- */
/*                                   CountUp                                  */
/* -------------------------------------------------------------------------- */

export interface CountUpProps
  extends Omit<React.ComponentPropsWithoutRef<"span">, (typeof MOTION_CONFLICT_KEYS)[number]> {
  /** Target number — re-animates whenever it changes. */
  value: number;
  /** Custom formatter (defaults to Intl.NumberFormat). */
  format?: (n: number) => string;
  /** Locale for the default Intl formatter. */
  locale?: string;
  /** Fixed decimal digits for the default Intl formatter. */
  decimals?: number;
  /** Skip the entrance animation; show the final value immediately. */
  immediate?: boolean;
}

/**
 * Spring-driven animated number. Starts on first in-view, formats through
 * Intl (tabular numerals enforced via .tnum), and jumps straight to the final
 * value when motion is unsafe.
 */
export function CountUp({
  value,
  format,
  locale = "en-US",
  decimals = 0,
  immediate = false,
  className,
  ...rest
}: CountUpProps) {
  const safe = useMotionSafe();
  const ref = React.useRef<HTMLSpanElement | null>(null);
  const inView = useInView(ref, { once: true, margin: "-40px" });

  const formatter = React.useMemo(
    () =>
      format ??
      ((n: number) =>
        new Intl.NumberFormat(locale, {
          minimumFractionDigits: decimals,
          maximumFractionDigits: decimals,
        }).format(n)),
    [format, locale, decimals],
  );

  const raw = useMotionValue(0);
  const spring = useSpring(raw, { stiffness: 90, damping: 24, mass: 1 });
  const display = useTransform(spring, (n: number) => formatter(n));

  React.useEffect(() => {
    if (!inView && !immediate) return;
    raw.set(value);
  }, [inView, immediate, raw, value]);

  if (!safe) {
    return (
      <span ref={ref} className={cn("tnum", className)} {...rest}>
        {formatter(value)}
      </span>
    );
  }

  return (
    <motion.span ref={ref} className={cn("tnum", className)} {...rest}>
      {display}
    </motion.span>
  );
}

/* -------------------------------------------------------------------------- */
/*                                 ProgressRing                                */
/* -------------------------------------------------------------------------- */

export interface ProgressRingProps {
  /** 0–100. Re-animates when it changes. */
  value: number;
  /** Outer size in px. */
  size?: number;
  strokeWidth?: number;
  /** Deterministic stroke color (CSS color / var). */
  color?: string;
  /** Deterministic track color (CSS color / var). */
  track?: string;
  /** Accessible name; when set, centered children are hidden from AT. */
  label?: string;
  className?: string;
  /** Center content (number, icon...). */
  children?: React.ReactNode;
}

/**
 * SVG progress ring animated via spring-driven stroke-dashoffset. Rotation is
 * fixed (clockwise from 12 o'clock) so it is fully RTL-neutral.
 */
export function ProgressRing({
  value,
  size = 48,
  strokeWidth = 5,
  color = "var(--teal)",
  track = "var(--border)",
  label,
  className,
  children,
}: ProgressRingProps) {
  const safe = useMotionSafe();
  const clamped = Math.min(100, Math.max(0, value));
  const r = (size - strokeWidth) / 2;
  const c = 2 * Math.PI * r;

  const spring = useSpring(c, { stiffness: SPRINGS.soft.stiffness, damping: SPRINGS.soft.damping });

  React.useEffect(() => {
    const target = c * (1 - clamped / 100);
    if (!safe) {
      spring.jump(target);
    } else {
      spring.set(target);
    }
  }, [c, clamped, safe, spring]);

  return (
    <span
      role={label ? "img" : undefined}
      aria-label={label}
      className={cn("relative inline-flex shrink-0 items-center justify-center", className)}
      style={{ width: size, height: size }}
    >
      <svg
        width={size}
        height={size}
        viewBox={`0 0 ${size} ${size}`}
        className="-rotate-90"
        aria-hidden="true"
      >
        <circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke={track} strokeWidth={strokeWidth} />
        <motion.circle
          cx={size / 2}
          cy={size / 2}
          r={r}
          fill="none"
          stroke={color}
          strokeWidth={strokeWidth}
          strokeLinecap="round"
          style={{ strokeDasharray: `${c} ${c}`, strokeDashoffset: spring }}
        />
      </svg>
      {children != null && (
        <span className="absolute inset-0 flex items-center justify-center" aria-hidden={label ? true : undefined}>
          {children}
        </span>
      )}
    </span>
  );
}

/* -------------------------------------------------------------------------- */
/*                                   Shimmer                                  */
/* -------------------------------------------------------------------------- */

export type ShimmerProps = React.ComponentPropsWithoutRef<"div">;

/**
 * Layout-consistent skeleton block driven by the CSS `.shimmer` sweep in
 * globals.css (gradient sweep, disabled under reduced motion). Size/shape via
 * className, e.g. `<Shimmer className="h-14 w-full rounded-lg" />`.
 */
export function Shimmer({ className, ...rest }: ShimmerProps) {
  return <div aria-hidden="true" className={cn("shimmer rounded-md", className)} {...rest} />;
}

/* -------------------------------------------------------------------------- */
/*                                  Pressable                                 */
/* -------------------------------------------------------------------------- */

export interface PressableProps
  extends Omit<React.ComponentPropsWithoutRef<"div">, (typeof MOTION_CONFLICT_KEYS)[number]> {
  /** Hover lift in px (default DISTANCES.lift = 2). */
  lift?: number;
  /** Tap scale (default 0.985). */
  scale?: number;
  /** Renders a static div, no motion. */
  disabled?: boolean;
}

/**
 * Physical micro-interaction wrapper: hover lift -2px, tap scale 0.985, soft
 * spring. Children keep their own focus rings — the wrapper never intercepts
 * focus. Prefer wrapping real interactive elements (buttons, links).
 */
export function Pressable({
  children,
  className,
  lift = DISTANCES.lift,
  scale = 0.985,
  disabled = false,
  ...rest
}: PressableProps) {
  const safe = useMotionSafe();

  if (!safe || disabled) {
    return (
      <div className={className} {...rest}>
        {children}
      </div>
    );
  }

  return (
    <motion.div
      className={className}
      whileHover={{ y: -lift }}
      whileTap={{ scale }}
      transition={{ type: "spring", stiffness: SPRINGS.soft.stiffness, damping: SPRINGS.soft.damping }}
      {...rest}
    >
      {children}
    </motion.div>
  );
}

