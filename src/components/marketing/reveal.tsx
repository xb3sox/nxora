"use client";

import * as React from "react";
import { motion, useInView } from "framer-motion";

import { cn } from "cn";
import { DISTANCES, DURATIONS_S, EASINGS, useMotionSafe } from "@/lib/motion";

/**
 * NEXORA marketing Reveal — FAIL-VISIBLE by construction.
 *
 * The previous implementation rendered `initial={{ opacity: 0 }}` on the
 * server, so the static HTML itself was invisible: with JS blocked, delayed,
 * or in a static full-page capture, every scroll-reveal section below the
 * fold rendered as an empty void. This rewrite inverts the contract:
 *
 * 1. Server HTML / first client paint: the element is fully VISIBLE (no
 *    hiding style is ever emitted before hydration — `initial={false}`).
 * 2. After hydration (pre-paint layout effect) only elements that are fully
 *    outside the viewport may dim to a translucent rest state (opacity 0.6,
 *    y +Npx). Never invisible — even a capture taken mid-hydration shows
 *    every section's content.
 * 3. The reveal fires when the IntersectionObserver reports in-view (once),
 *    OR unconditionally ~1.1s after arming — whichever comes first. If the
 *    observer is dead, delayed, or the page is captured without scrolling,
 *    the deadline force-reveals everything. There is no code path in which
 *    content stays hidden.
 * 4. Reduced motion never arms (phase stays "idle"), so the element renders
 *    its visible state statically; MotionConfig reducedMotion="user" neuters
 *    the transform animations globally.
 *
 * Animation is transform/opacity only, driven by the shared tokens from
 * @/lib/motion (DURATIONS_S, EASINGS).
 */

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
  /** Stagger offset in seconds — use staggerItems/staggerCards from @/lib/motion. */
  delay?: number;
  /** Rise distance in px (transform-only). Defaults to DISTANCES.enter2 (16). */
  y?: number;
  /** Rendered element — use "li" when the Reveal sits directly inside a ul/ol. */
  as?: RevealTag;
}

/** Layout effect on the client, effect on the server (no SSR warning). */
const useIsoLayoutEffect =
  typeof window === "undefined" ? React.useEffect : React.useLayoutEffect;

type Phase = "idle" | "armed" | "done";

/** Grace period before the unconditional force-reveal deadline. */
const REVEAL_DEADLINE_MS = 1100;

/** Translucent rest state — dimmed, never invisible. */
const REST_OPACITY = 0.6;
const SHOWN_STATE = { opacity: 1, y: 0 };

function overlapsViewport(el: HTMLElement): boolean {
  const rect = el.getBoundingClientRect();
  const vh = window.innerHeight || document.documentElement.clientHeight;
  return rect.top < vh && rect.bottom > 0;
}

export function Reveal({
  children,
  className,
  delay = 0,
  y = DISTANCES.enter2,
  as = "div",
}: RevealProps) {
  const motionSafe = useMotionSafe();
  const nodeRef = React.useRef<HTMLElement | null>(null);
  const setNodeRef = React.useCallback((node: HTMLElement | null) => {
    nodeRef.current = node;
  }, []);
  const inView = useInView(nodeRef, { once: true, margin: "-60px" });
  const [phase, setPhase] = React.useState<Phase>("idle");

  // Arm after hydration (pre-paint): only fully off-screen elements may dim.
  // matchMedia is checked synchronously too — useReducedMotion() is null on
  // the very first client render, and reduced-motion users must never arm.
  useIsoLayoutEffect(() => {
    if (!motionSafe || phase !== "idle") return;
    if (
      typeof window !== "undefined" &&
      window.matchMedia("(prefers-reduced-motion: reduce)").matches
    ) {
      return;
    }
    const el = nodeRef.current;
    if (!el || !el.isConnected) return;
    if (!overlapsViewport(el)) setPhase("armed");
  }, [motionSafe, phase]);

  // Strict fail-visible fallback: no matter what the observer does, every
  // armed element force-reveals after the deadline. This is what makes the
  // "empty void" defect impossible.
  React.useEffect(() => {
    if (phase !== "armed") return;
    const timer = window.setTimeout(() => setPhase("done"), REVEAL_DEADLINE_MS);
    return () => window.clearTimeout(timer);
  }, [phase]);

  const shown = phase !== "armed" || inView;
  const Comp = REVEAL_TAGS[as];

  return (
    <Comp
      ref={setNodeRef}
      className={cn(className)}
      initial={false}
      animate={shown ? SHOWN_STATE : { opacity: REST_OPACITY, y }}
      transition={{ duration: DURATIONS_S.slow, delay, ease: EASINGS.entrance }}
    >
      {children}
    </Comp>
  );
}
