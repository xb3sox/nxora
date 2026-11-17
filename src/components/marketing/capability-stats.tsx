"use client";

import * as React from "react";
import { useInView } from "framer-motion";
import { useSyncExternalStore } from "react";

import { CountUp } from "@/components/nexora/motion-primitives";
import { cn } from "cn";
import { staggerCards } from "@/lib/motion";

import { copy, type Bi } from "./copy";
import { useLang } from "./lang";
import { Reveal } from "./reveal";
import { SectionHeading } from "./section-heading";

interface StatItem {
  value: number;
  /** Static prefix rendered beside the number (e.g. "≤"). */
  prefix?: string;
  label: Bi;
  note: Bi;
}

/**
 * Real product facts, verifiable in the repository: 5 capture channels,
 * 10 product modules, 7 weighted matching criteria, ≤2-hop introduction
 * paths, 10 mandatory release gates. Presented as "what's inside", never
 * as traction (UX-RESEARCH.md §9).
 */
const STATS: readonly StatItem[] = [
  { value: 5, label: copy.statChannelsLabel, note: copy.statChannelsNote },
  { value: 10, label: copy.statModulesLabel, note: copy.statModulesNote },
  { value: 7, label: copy.statCriteriaLabel, note: copy.statCriteriaNote },
  { value: 2, prefix: "≤", label: copy.statHopsLabel, note: copy.statHopsNote },
  { value: 10, label: copy.statGatesLabel, note: copy.statGatesNote },
];

/** Mounted detector without setState-in-effect (satisfies react-hooks lint). */
const emptySubscribe = () => () => {};
const getMounted = () => true;
const getServerMounted = () => false;
function useMounted(): boolean {
  return useSyncExternalStore(emptySubscribe, getMounted, getServerMounted);
}

/**
 * Fail-visible animated number. The server (and any no-JS capture) renders
 * the real value as plain text; after hydration the shared CountUp primitive
 * takes over and counts once in view. If no in-view confirmation arrives
 * within 1.2s of mount, a passive scroll/resize check takes over: the moment
 * the tile overlaps the viewport, CountUp is forced to its final value — so
 * even with a dead IntersectionObserver the real number always appears.
 */
function StatValue({ value, prefix }: { value: number; prefix?: string }) {
  const mounted = useMounted();
  const wrapRef = React.useRef<HTMLDivElement | null>(null);
  const seen = useInView(wrapRef, { once: true, margin: "-40px" });
  const [forced, setForced] = React.useState(false);

  React.useEffect(() => {
    if (!mounted || seen) return;
    let raf = 0;
    let listening = false;
    const revealIfOverlapping = () => {
      const el = wrapRef.current;
      if (!el) return false;
      const rect = el.getBoundingClientRect();
      const vh = window.innerHeight || document.documentElement.clientHeight;
      if (rect.top < vh && rect.bottom > 0) {
        setForced(true);
        return true;
      }
      return false;
    };
    const onSignal = () => {
      if (raf) return;
      raf = window.requestAnimationFrame(() => {
        raf = 0;
        if (listening && revealIfOverlapping()) detach();
      });
    };
    const detach = () => {
      window.removeEventListener("scroll", onSignal);
      window.removeEventListener("resize", onSignal);
      listening = false;
    };
    const timer = window.setTimeout(() => {
      if (revealIfOverlapping()) return;
      listening = true;
      window.addEventListener("scroll", onSignal, { passive: true });
      window.addEventListener("resize", onSignal);
    }, 1200);
    return () => {
      window.clearTimeout(timer);
      if (raf) window.cancelAnimationFrame(raf);
      if (listening) detach();
    };
  }, [mounted, seen]);

  if (!mounted) {
    return (
      <span className="tnum font-display text-6xl font-medium leading-none tracking-display text-foreground sm:text-7xl">
        {prefix}
        {value}
      </span>
    );
  }

  return (
    <div
      ref={wrapRef}
      className="flex items-baseline gap-1 font-display text-6xl font-medium leading-none tracking-display text-foreground sm:text-7xl"
    >
      {prefix ? (
        <span aria-hidden="true" className="text-muted-foreground">
          {prefix}
        </span>
      ) : null}
      <CountUp value={value} immediate={!seen && forced} locale="en-US" />
    </div>
  );
}

/**
 * CAPABILITY STATS — bilingual facts band: big mono numbers with hairline
 * separators between columns (desktop), count-up on view.
 */
export function CapabilityStats() {
  const { lang, isAr } = useLang();

  return (
    <section
      aria-labelledby="stats-title"
      className="relative border-y border-border bg-muted/30"
    >
      <div className="mx-auto w-full max-w-6xl px-4 py-16 sm:px-6 md:px-8 md:py-24">
        <SectionHeading
          id="stats-title"
          index={7}
          eyebrow={copy.statsEyebrow[lang]}
          title={copy.statsTitle[lang]}
          description={copy.statsDesc[lang]}
          display
          className="pb-14"
        />

        {/* Editorial fact band: each column opens with a hairline + serif
            numeral — figures in the display voice, notes in the sans voice. */}
        <ul className="grid grid-cols-2 gap-x-6 gap-y-10 sm:grid-cols-3 lg:grid-cols-5">
          {STATS.map((stat, index) => (
            <Reveal
              key={stat.label.en}
              delay={staggerCards(index)}
              className="flex flex-col gap-3 lg:border-s lg:border-border/70 lg:ps-6 lg:first:border-s-0 lg:first:ps-0"
              as="li"
            >
              <span aria-hidden="true" className="hairline w-8" />
              <StatValue value={stat.value} prefix={stat.prefix} />
              <h3
                className={cn("mt-1 text-sm font-medium text-foreground", isAr && "font-arabic")}
              >
                {stat.label[lang]}
              </h3>
              <p
                className={cn(
                  "text-xs leading-relaxed text-muted-foreground",
                  isAr && "font-arabic"
                )}
              >
                {stat.note[lang]}
              </p>
            </Reveal>
          ))}
        </ul>
      </div>
    </section>
  );
}
