"use client";

import * as React from "react";
import { BadgeCheck, GitMerge, Mic, Sparkles } from "lucide-react";
import type { LucideIcon } from "lucide-react";
import {
  motion,
  useScroll,
  useSpring,
  useTransform,
} from "framer-motion";
import type { MotionValue } from "framer-motion";

import { cn } from "cn";
import { SPRINGS, staggerCards, useMotionSafe } from "@/lib/motion";

import { copy, DAY_EVENTS, type DayEvent } from "./copy";
import { useLang } from "./lang";
import { Reveal } from "./reveal";
import { SectionHeading } from "./section-heading";

const EVENT_ICONS: Record<DayEvent["icon"], LucideIcon> = {
  mic: Mic,
  sparkles: Sparkles,
  match: GitMerge,
  check: BadgeCheck,
};

/**
 * A DAY WITH NEXORA — scroll storytelling timeline. Desktop: a sticky rail
 * (current time + step counter + vertical progress hairline that fills with
 * scroll via useScroll → useSpring, clamped) beside a timeline whose cards
 * alternate inline-start/inline-end around a central hairline. Mobile: the
 * cards stack along an inline-start rail. All strings bilingual; times are
 * language-neutral digits; reduced motion renders static rails and lines.
 */
export function DayFlow() {
  const { lang, isAr } = useLang();
  const motionSafe = useMotionSafe();
  const listRef = React.useRef<HTMLOListElement | null>(null);

  const { scrollYProgress } = useScroll({
    target: listRef,
    offset: ["start 82%", "end 45%"],
  });
  const springProgress = useSpring(scrollYProgress, {
    stiffness: SPRINGS.gentle.stiffness,
    damping: SPRINGS.gentle.damping,
    mass: 0.5,
  });
  const progress = useTransform(springProgress, (v) =>
    Math.min(1, Math.max(0, v))
  );
  const stepIndex = useTransform(progress, (v) =>
    Math.min(DAY_EVENTS.length - 1, Math.floor(v * DAY_EVENTS.length))
  );
  const railTime: MotionValue<string> = useTransform(
    stepIndex,
    (i) => DAY_EVENTS[i]?.time ?? ""
  );
  const railStep: MotionValue<string> = useTransform(
    stepIndex,
    (i) =>
      `${String(i + 1).padStart(2, "0")} / ${String(DAY_EVENTS.length).padStart(2, "0")}`
  );

  return (
    <section
      id="day-flow"
      aria-labelledby="day-title"
      className="relative scroll-mt-24 border-y border-border bg-muted/30"
    >
      <div className="mx-auto w-full max-w-[1280px] px-4 py-16 sm:px-6 md:px-8 md:py-24">
        <div className="flex flex-wrap items-end justify-between gap-4 pb-12">
          <SectionHeading
            id="day-title"
            index={4}
            eyebrow={copy.dayEyebrow[lang]}
            title={copy.dayTitle[lang]}
            description={copy.dayDesc[lang]}
            className="min-w-0 flex-1"
          />
          <span
            className={cn(
              "mb-1 shrink-0 rounded-full border border-border bg-background px-2.5 py-0.5 text-[10px] font-medium text-muted-foreground",
              isAr && "font-arabic"
            )}
          >
            {copy.daySample[lang]}
          </span>
        </div>

        <div className="md:grid md:grid-cols-[13rem_1fr] md:gap-12">
          {/* Sticky rail (desktop) — current moment + scroll progress hairline.
              aria-hidden because it visually duplicates the per-event times
              and step order already read out in the timeline below. */}
          <aside aria-hidden="true" className="hidden md:block">
            <div className="sticky top-28 flex flex-col gap-3">
              {motionSafe ? (
                <>
                  <motion.span className="tnum font-mono text-4xl font-semibold leading-none text-foreground">
                    {railTime}
                  </motion.span>
                  <motion.span className="tnum font-mono text-[11px] font-medium text-muted-foreground">
                    {railStep}
                  </motion.span>
                  <div className="relative mt-3 h-40 w-px bg-border">
                    <motion.div
                      style={{ scaleY: progress }}
                      className="absolute inset-0 origin-top bg-emerald-600"
                    />
                  </div>
                </>
              ) : (
                <ul className="flex flex-col gap-2">
                  {DAY_EVENTS.map((event) => (
                    <li
                      key={event.time}
                      className="tnum font-mono text-xs font-medium text-muted-foreground"
                    >
                      {event.time}
                    </li>
                  ))}
                </ul>
              )}
            </div>
          </aside>

          {/* Timeline — central hairline on desktop, inline-start rail on mobile */}
          <ol ref={listRef} className="relative">
            <div
              aria-hidden="true"
              className="absolute inset-y-2 start-[2.875rem] w-px md:start-1/2 md:-translate-x-1/2"
            >
              <div className="h-full w-px bg-border" />
              {motionSafe && (
                <motion.div
                  style={{ scaleY: progress }}
                  className="absolute inset-0 origin-top bg-emerald-600"
                />
              )}
            </div>

            {DAY_EVENTS.map((event, index) => {
              const Icon = EVENT_ICONS[event.icon];
              const isMatch = event.icon === "match";
              const even = index % 2 === 0;
              return (
                <Reveal
                  key={event.time}
                  as="li"
                  delay={staggerCards(index)}
                  className="relative pb-10 last:pb-0 md:grid md:grid-cols-[1fr_5rem_1fr] md:pb-14 md:last:pb-0"
                >
                  {/* Node on the rail */}
                  <span
                    className={cn(
                      "absolute start-[1.625rem] top-0 z-10 flex size-10 items-center justify-center rounded-xl border [&_svg]:size-4.5",
                      "md:relative md:inset-auto md:col-start-2 md:row-start-1 md:mx-0 md:mt-1 md:flex md:justify-self-center md:self-start",
                      isMatch
                        ? "border-emerald-600/40 bg-emerald-600/5 text-emerald-700 dark:text-emerald-400"
                        : "border-border bg-card text-foreground"
                    )}
                  >
                    <Icon aria-hidden="true" />
                  </span>

                  {/* Moment card — alternates around the rail on desktop */}
                  <div
                    className={cn(
                      "flex flex-col gap-2 ps-20 md:row-start-1 md:ps-0",
                      even
                        ? "md:col-start-1 md:pe-10"
                        : "md:col-start-3 md:ps-10"
                    )}
                  >
                    <div
                      className={cn(
                        "rounded-2xl p-5 sm:p-6",
                        isMatch
                          ? "border border-emerald-600/40 bg-emerald-600/5"
                          : "bg-card"
                      )}
                    >
                      <div className="flex items-center gap-3">
                        <span className="tnum font-mono text-xs font-semibold text-muted-foreground">
                          {event.time}
                        </span>
                        <span aria-hidden="true" className="hairline flex-1" />
                      </div>
                      <p
                        className={cn(
                          "mt-2.5 text-sm leading-relaxed text-foreground",
                          isAr && "font-arabic"
                        )}
                      >
                        {event.text[lang]}
                      </p>
                    </div>
                  </div>
                </Reveal>
              );
            })}
          </ol>
        </div>
      </div>
    </section>
  );
}
