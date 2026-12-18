"use client";

import { cn } from "cn";

import { STEPS, copy } from "./copy";
import { useLang } from "./lang";
import { Reveal } from "./reveal";
import { SectionHeading } from "./section-heading";

/** HOW IT WORKS (#how-it-works) — three plain numbered steps, nothing else. */
export function HowItWorks() {
  const { lang, isAr } = useLang();

  return (
    <section id="how-it-works" aria-labelledby="how-title" className="relative scroll-mt-24 border-t border-border">
      <div className="mx-auto w-full max-w-[1280px] px-4 py-16 sm:px-6 md:px-8 md:py-24">
        <SectionHeading id="how-title" title={copy.howTitle[lang]} description={copy.howDesc[lang]} className="pb-12" />
        <Reveal>
          <ol className="grid grid-cols-1 gap-8 sm:grid-cols-3 sm:gap-10">
            {STEPS.map((step, index) => (
              <li key={step.title.en} className="flex flex-col gap-2">
                <span aria-hidden="true" className="tnum font-mono text-sm text-muted-foreground">
                  {String(index + 1).padStart(2, "0")}
                </span>
                <h3 className={cn("text-lg font-semibold text-foreground", isAr && "font-arabic")}>
                  {step.title[lang]}
                </h3>
                <p className={cn("max-w-[32ch] text-sm leading-relaxed text-muted-foreground", isAr && "font-arabic")}>
                  {step.copy[lang]}
                </p>
              </li>
            ))}
          </ol>
        </Reveal>
      </div>
    </section>
  );
}
