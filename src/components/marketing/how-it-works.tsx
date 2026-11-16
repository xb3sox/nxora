"use client";

import { ListChecks, MousePointerClick, QrCode } from "lucide-react";
import type { LucideIcon } from "lucide-react";

import { cn } from "cn";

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

/**
 * HOW IT WORKS (#how-it-works) — three numbered steps, fully bilingual.
 * On md+ a connector line runs behind the step nodes with a single teal
 * pulse; the nx-ride-x keyframes animate `left: 0%→100%`, which is
 * direction-agnostic, and globals.css clamps the animation to 0.01ms
 * under prefers-reduced-motion.
 */
export function HowItWorks() {
  const { lang, isAr } = useLang();

  return (
    <section
      id="how-it-works"
      aria-labelledby="how-title"
      className="relative scroll-mt-24"
    >
      <div className="mx-auto w-full max-w-6xl px-4 py-20 sm:px-6 md:px-8 md:py-28">
        <SectionHeading
          eyebrow={copy.howEyebrow[lang]}
          title={copy.howTitle[lang]}
          description={copy.howDesc[lang]}
          className="pb-14"
        />
        <h2 id="how-title" className="sr-only">
          {copy.navHow[lang]}
        </h2>

        <div className="relative">
          {/* Connector line + traveling pulse (md+ only, decorative) */}
          <div
            aria-hidden="true"
            className="absolute inset-x-[12%] top-6 hidden h-px bg-border md:block"
          >
            <span className="animate-nx-ride-x absolute top-1/2 h-2 w-2 -translate-y-1/2 rounded-full bg-teal shadow-[0_0_10px_var(--teal)]" />
          </div>

          <ol className="grid grid-cols-1 gap-10 sm:grid-cols-3 md:gap-6">
            {STEPS.map((step, index) => {
              const Icon = STEP_ICONS[step.icon];
              return (
                <Reveal key={step.title.en} as="li" delay={index * 0.08}>
                  <div className="flex h-full flex-col gap-3">
                    <span className="relative z-10 flex size-12 items-center justify-center rounded-2xl border border-border bg-card shadow-sm [&_svg]:size-5 [&_svg]:text-foreground">
                      <Icon aria-hidden="true" />
                      <span
                        aria-hidden="true"
                        className="absolute -top-2 -end-2 flex size-6 items-center justify-center rounded-full border border-border bg-background font-tnum text-[10px] font-semibold text-muted-foreground"
                      >
                        {STEP_NUMBERS[index]}
                      </span>
                    </span>
                    <h3
                      className={cn(
                        "pt-1 text-base font-semibold text-foreground",
                        !isAr && "tracking-tight"
                      )}
                    >
                      {step.title[lang]}
                    </h3>
                    <p className="max-w-[30ch] text-sm leading-relaxed text-muted-foreground">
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
