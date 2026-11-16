"use client";

import { BadgeCheck, GitMerge, Mic, Sparkles } from "lucide-react";
import type { LucideIcon } from "lucide-react";

import { cn } from "cn";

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
 * A DAY WITH NEXORA — full-width ledger band: one quiet morning, four
 * moments in order. Rows read [time] [moment] [what happens] with a thin
 * rule between them; times are language-neutral digits. The match moment
 * gets the teal accent. All strings bilingual via ./copy.
 */
export function DayFlow() {
  const { lang, isAr } = useLang();

  return (
    <section
      aria-labelledby="day-title"
      className="relative border-y border-border bg-muted/30"
    >
      <div className="mx-auto w-full max-w-6xl px-4 py-16 sm:px-6 md:px-8 md:py-24">
        <h2 id="day-title" className="sr-only">
          {copy.navProduct[lang]}
        </h2>

        <div className="flex flex-wrap items-end justify-between gap-4 pb-10">
          <SectionHeading
            eyebrow={copy.dayEyebrow[lang]}
            title={copy.dayTitle[lang]}
            description={copy.dayDesc[lang]}
            className="min-w-0 flex-1"
          />
          <span
            className={cn(
              "shrink-0 rounded-full border border-border bg-background px-2.5 py-0.5 text-[10px] font-medium text-muted-foreground",
              isAr && "font-arabic"
            )}
          >
            {copy.daySample[lang]}
          </span>
        </div>

        <ol className="flex flex-col gap-6">
          {DAY_EVENTS.map((event, index) => {
            const Icon = EVENT_ICONS[event.icon];
            const isMatch = event.icon === "match";
            return (
              <Reveal
                key={event.time}
                as="li"
                delay={index * 0.08}
                className="flex items-start gap-4 border-b border-border/60 pb-6 last:border-b-0"
              >
                <span className="w-14 shrink-0 pt-3 font-tnum text-xs font-semibold text-muted-foreground sm:text-sm">
                  {event.time}
                </span>
                <span
                  className={cn(
                    "flex size-11 shrink-0 items-center justify-center rounded-xl border shadow-sm",
                    isMatch ? "border-teal/40 bg-teal/5" : "border-border bg-card"
                  )}
                >
                  <Icon
                    aria-hidden="true"
                    className={cn("size-5", isMatch ? "text-teal" : "text-foreground")}
                  />
                </span>
                <span
                  className={cn(
                    "flex-1 pt-3 text-sm leading-relaxed text-foreground md:text-[15px]",
                    isAr && "font-arabic"
                  )}
                >
                  {event.text[lang]}
                </span>
              </Reveal>
            );
          })}
        </ol>
      </div>
    </section>
  );
}
