"use client";

import { motion, useReducedMotion } from "framer-motion";
import type { ReactNode } from "react";

import { cn } from "cn";

/**
 * Motion vocabulary (see DESIGN-DECISIONS.md):
 * - Duration 0.55–0.7s, custom cubic-bezier ease (fast start, soft landing).
 * - Reveal = fade + 8–16px rise, fired once via whileInView.
 * - Stagger = 60–90ms per sibling via the `delay` prop.
 * - prefers-reduced-motion: the initial hidden state is dropped entirely
 *   (initial={false}) so content is simply visible — no motion, no flash.
 *   `useReducedMotion()` is null during SSR and first client paint, so the
 *   rendered markup stays hydration-stable.
 */
const EASE: [number, number, number, number] = [0.22, 0.61, 0.36, 1];

interface RevealProps {
  children: ReactNode;
  className?: string;
  /** Stagger offset in seconds — siblings typically 0.06–0.09 apart. */
  delay?: number;
  /** Rise distance in px (8–16). */
  y?: number;
  /** Element type — use "li" when the Reveal sits directly inside a ul/ol. */
  as?: "div" | "li";
}

export function Reveal({
  children,
  className,
  delay = 0,
  y = 14,
  as = "div",
}: RevealProps) {
  const reduce = useReducedMotion() === true;
  const Comp = as === "li" ? motion.li : motion.div;

  return (
    <Comp
      className={cn(className)}
      initial={reduce ? false : { opacity: 0, y }}
      whileInView={{ opacity: 1, y: 0 }}
      viewport={{ once: true, margin: "-72px" }}
      transition={{ duration: 0.65, delay, ease: EASE }}
    >
      {children}
    </Comp>
  );
}
