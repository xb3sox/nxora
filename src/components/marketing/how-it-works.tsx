"use client";

import { ListChecks, MousePointerClick, QrCode } from "lucide-react";
import type { LucideIcon } from "lucide-react";

import { cn } from "cn";
import { staggerCards } from "@/lib/motion";

import { STEPS, copy } from "./copy";
import type { StepItem } from "./copy";
import { useLang } from "./lang";
import { Reveal } from "./reveal";
import { SectionHeading } from "./section-heading";

const STEP_ICONS: Record<StepItem["icon"], LucideIcon> = {
  qr: QrCode,
  choose: ListChecks,
  act: MousePointerClick,
};

/** Step numbers are digits — language-neutral by nature. */
const STEP_NUMBERS = ["01", "02", "03"] as const;

/** Icon tile tints, consistent with the bento (teal / blue / amber). */
const STEP_TINTS = [
  "border-emerald-600/30 bg-emerald-600/10 text-emerald-700 dark:text-emerald-400",
  "border-primary/30 bg-primary/10 text-primary",
  "border-amber-500/30 bg-amber-500/10 text-amber-700 dark:text-amber-400",
] as const;

/**
 * HOW IT WORKS (#how-it-works) — three numbered steps with big mono
 * numerals (01/02/03, .tnum), hairline connectors and tinted icon tiles.
 * On md+ a connector line runs behind the numerals with a single teal
 * pulse; the nx-ride-x keyframes animate `left: 0%→100%`, which is
 * direction-agnostic, and globals.css clamps the animation under
 * prefers-reduced-motion.
 */
export function HowItWorks() {
  const { lang, isAr } = useLang();

  return (
    <section
      id="how-it-works"
      aria-labelledby="how-title"
      className="relative scroll-mt-24"
    >
      <div className="mx-auto w-full max-w-6xl px-4 py-16 sm:px-6 md:px-8 md:py-24">
        <SectionHeading
          id="how-title"
          index={2}
          eyebrow={copy.howEyebrow[lang]}
          title={copy.howTitle[lang]}
          description={copy.howDesc[lang]}
          className="pb-14"
        />

        <div className="relative">
          {/* Connector line + traveling pulse (md+ only, decorative). It runs
              behind the step numerals — each numeral paints itself opaque
              (bg-background) so the line reads as one continuous flow from
              01 through 03. */}
          <div
            aria-hidden="true"
            className="absolute inset-x-[10%] top-6 hidden h-px bg-border md:block"
          >
            <span className=" absolute top-1/2 h-2 w-2 -translate-y-1/2 rounded-full bg-emerald-600" />
          </div>

          <ol className="grid grid-cols-1 gap-10 sm:grid-cols-3 md:gap-6">
            {STEPS.map((step, index) => {
              const Icon = STEP_ICONS[step.icon];
              return (
                <Reveal key={step.title.en} as="li" delay={staggerCards(index)}>
                  <div className="relative flex h-full flex-col gap-4">
                    <div className="flex items-center gap-4">
                      <span
                        aria-hidden="true"
                        className="tnum relative z-10 bg-background pe-2 font-mono text-5xl font-medium leading-none text-foreground/20 sm:text-6xl"
                      >
                        {STEP_NUMBERS[index]}
                      </span>
                    </div>
                    <span
                      className={cn(
                        "mt-1 flex size-12 items-center justify-center rounded-2xl border [&_svg]:size-5",
                        STEP_TINTS[index]
                      )}
                    >
                      <Icon aria-hidden="true" />
                    </span>
                    <h3
                      className={cn(
                        "text-lg font-semibold text-foreground",
                        !isAr && "tracking-tight",
                        isAr && "font-arabic"
                      )}
                    >
                      {step.title[lang]}
                    </h3>
                    <p
                      className={cn(
                        "max-w-[32ch] text-sm leading-relaxed text-muted-foreground",
                        isAr && "font-arabic"
                      )}
                    >
                      {step.copy[lang]}
                    </p>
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
