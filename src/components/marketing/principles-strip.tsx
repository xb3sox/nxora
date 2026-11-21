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

/** Editorial index numerals — digits are language-neutral. */
const PRINCIPLE_NUMBERS = ["01", "02", "03", "04"] as const;

/**
 * Four working principles as one editorial index strip — no cards, no
 * theatrics. A full-width top hairline anchors the strip beneath the hero
 * band; columns are separated by logical (inline-start) hairlines on
 * desktop, each entry opened by a mono numeral, a rule and the icon. Hover
 * tints the numeral teal and stretches the entry rule (transform-only).
 * The Reveal is the <li> so entries stretch evenly; stagger keeps the
 * cascade tight. Fully bilingual via ./copy.
 */
export function PrinciplesStrip() {
  const { lang, isAr } = useLang();

  return (
    <section aria-label="Working principles" className="relative">
      <div className="mx-auto w-full max-w-[1280px] px-4 pb-4 sm:px-6 md:px-8">
        <ul className="grid grid-cols-1 gap-8 border-t border-border pt-9 sm:grid-cols-2 sm:gap-x-10 lg:grid-cols-4 lg:gap-x-0 lg:gap-y-0">
          {PRINCIPLES.map((principle, index) => (
            <Reveal
              key={principle.title.en}
              as="li"
              delay={staggerCards(index)}
              className={cn(
                "group flex flex-col gap-3",
                // Logical inline-start hairline separators on wide screens.
                "lg:border-s lg:border-border lg:ps-6 lg:first:border-s-0 lg:first:ps-0",
                // Mid tier: 2×2 grid, hairline only on the inline-start column.
                "sm:[&:nth-child(2n)]:border-s sm:[&:nth-child(2n)]:border-border sm:[&:nth-child(2n)]:ps-6",
                "lg:[&:nth-child(2n)]:ps-6"
              )}
            >
              <div className="flex items-center gap-3">
                <span
                  aria-hidden="true"
                  className={cn(
                    "tnum font-mono text-[11px] font-medium text-muted-foreground transition-colors duration-300 group-hover:text-emerald-700 dark:text-emerald-400"
                  )}
                >
                  {PRINCIPLE_NUMBERS[index]}
                </span>
                <span
                  aria-hidden="true"
                  className="hairline w-8 shrink-0 transition-transform duration-300 ease-out ltr:origin-left rtl:origin-right group-hover:scale-x-[1.5]"
                />
                <principle.icon
                  aria-hidden="true"
                  className="size-4 text-emerald-700 dark:text-emerald-400"
                />
              </div>
              <h3
                className={cn(
                  "text-sm font-semibold text-foreground",
                  !isAr && "tracking-tight",
                  isAr && "font-arabic"
                )}
              >
                {principle.title[lang]}
              </h3>
              <p
                className={cn(
                  "text-sm leading-relaxed text-muted-foreground",
                  isAr && "font-arabic"
                )}
              >
                {principle.line[lang]}
              </p>
            </Reveal>
          ))}
        </ul>
      </div>
    </section>
  );
}
