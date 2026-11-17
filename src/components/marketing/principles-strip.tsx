"use client";

import { Languages, Lock, SlidersHorizontal, Zap } from "lucide-react";
import type { LucideIcon } from "lucide-react";

import { cn } from "cn";
import { staggerCards } from "@/lib/motion";

import { copy } from "./copy";
import type { Bi } from "./copy";
import { useLang } from "./lang";
import { Reveal } from "./reveal";

const PRINCIPLES: ReadonlyArray<{ icon: LucideIcon; title: Bi; line: Bi }> = [
  {
    icon: Lock,
    title: copy.principlePrivacyTitle,
    line: copy.principlePrivacyLine,
  },
  {
    icon: SlidersHorizontal,
    title: copy.principleControlTitle,
    line: copy.principleControlLine,
  },
  {
    icon: Languages,
    title: copy.principleLangTitle,
    line: copy.principleLangLine,
  },
  {
    icon: Zap,
    title: copy.principleEasyTitle,
    line: copy.principleEasyLine,
  },
];

/**
 * Four working principles in one quiet strip — no heading, no theatrics.
 * Fully bilingual: titles/lines come from ./copy, Arabic drops the English
 * tracking-tight, and the Reveal itself is the <li> so cards stretch evenly.
 */
export function PrinciplesStrip() {
  const { lang, isAr } = useLang();

  return (
    <section aria-label="NEXORA" className="relative">
      <div className="mx-auto w-full max-w-6xl px-4 pb-4 sm:px-6 md:px-8">
        <ul className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
          {PRINCIPLES.map((principle, index) => (
            <Reveal key={principle.title.en} as="li" delay={staggerCards(index)}>
              <div className="group surface-card surface-card-hover flex h-full items-start gap-3 rounded-2xl bg-card/60 p-4 backdrop-blur">
                <span className="flex size-9 shrink-0 items-center justify-center rounded-lg border border-border/70 bg-background text-foreground [&_svg]:size-4">
                  <principle.icon aria-hidden="true" />
                </span>
                <span className="flex min-w-0 flex-col gap-1">
                  <span
                    className={cn(
                      "text-sm font-medium text-foreground",
                      !isAr && "tracking-tight",
                      isAr && "font-arabic"
                    )}
                  >
                    {principle.title[lang]}
                  </span>
                  <span
                    className={cn(
                      "text-xs leading-relaxed text-muted-foreground",
                      isAr && "font-arabic"
                    )}
                  >
                    {principle.line[lang]}
                  </span>
                </span>
              </div>
            </Reveal>
          ))}
        </ul>
      </div>
    </section>
  );
}
