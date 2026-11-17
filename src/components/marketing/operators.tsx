"use client";

import { Check, ShieldCheck, TerminalSquare, UsersRound } from "lucide-react";
import type { LucideIcon } from "lucide-react";

import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { cn } from "cn";
import { staggerCards } from "@/lib/motion";

import { copy, OPERATOR_CARDS, type OperatorCard } from "./copy";
import { microClass, useLang } from "./lang";
import { VoiceWaveform } from "./mockups";
import { Reveal } from "./reveal";
import { SectionHeading } from "./section-heading";

const OPERATOR_ICONS: Record<OperatorCard["icon"], LucideIcon> = {
  dealmaker: UsersRound,
  builder: TerminalSquare,
};

/** Tinted icon tiles — dealmaker teal, builder blue (consistent with bento). */
const OPERATOR_TILES: Record<OperatorCard["icon"], string> = {
  dealmaker: "border-emerald-600/30 bg-emerald-600/10 text-emerald-700 dark:text-emerald-400",
  builder: "border-primary/30 bg-primary/10 text-primary",
};

/**
 * WHO IT'S FOR — the two people NEXORA is built around: the dealmaker whose
 * network lives on WhatsApp, and the builder who checks everything. Small
 * product-flavored strips at the foot of each card keep the cards visual
 * without inventing data. All strings bilingual via ./copy.
 */
export function Operators() {
  const { lang, isAr } = useLang();

  return (
    <section aria-labelledby="operators-title" className="relative">
      <div className="mx-auto w-full max-w-6xl px-4 py-16 sm:px-6 md:px-8 md:py-24">
        <SectionHeading
          id="operators-title"
          index={5}
          eyebrow={copy.operatorsEyebrow[lang]}
          title={copy.operatorsTitle[lang]}
          description={copy.operatorsDesc[lang]}
          display
          className="pb-12"
        />

        <div className="grid grid-cols-1 gap-4 md:grid-cols-2 md:gap-6">
          {OPERATOR_CARDS.map((operator, index) => {
            const Icon = OPERATOR_ICONS[operator.icon];
            return (
              <Reveal key={operator.title.en} delay={staggerCards(index)}>
                <Card className=" relative h-full overflow-hidden rounded-3xl">
                  {/* Persona accent rule — dealmaker teal / builder blue */}
                  <div
                    aria-hidden="true"
                    className={cn(
                      "absolute inset-x-0 top-0 h-px bg-gradient-to-r to-transparent rtl:bg-gradient-to-l",
                      operator.icon === "dealmaker"
                        ? "from-emerald-600/60"
                        : "from-primary/60"
                    )}
                  />
                  <CardHeader>
                    <div className="flex items-center gap-3">
                      <span
                        className={cn(
                          "flex size-10 shrink-0 items-center justify-center rounded-xl border [&_svg]:size-4.5",
                          OPERATOR_TILES[operator.icon]
                        )}
                      >
                        <Icon aria-hidden="true" />
                      </span>
                      <div className="flex flex-col gap-0.5">
                        <CardTitle
                          className={cn(
                            "text-lg font-semibold",
                            !isAr && "tracking-tight",
                            isAr && "font-arabic"
                          )}
                        >
                          {operator.title[lang]}
                        </CardTitle>
                        <CardDescription
                          className={cn("text-[13px]", isAr && "font-arabic")}
                        >
                          {operator.tagline[lang]}
                        </CardDescription>
                      </div>
                    </div>
                  </CardHeader>
                  <CardContent className="flex flex-col">
                    <ul className="flex flex-col gap-2.5">
                      {operator.points.map((point) => (
                        <li key={point.en} className="flex items-start gap-2.5">
                          <Check
                            aria-hidden="true"
                            className="mt-0.5 size-4 shrink-0 text-emerald-700 dark:text-emerald-400"
                          />
                          <span
                            className={cn(
                              "text-sm leading-relaxed text-muted-foreground",
                              isAr && "font-arabic"
                            )}
                          >
                            {point[lang]}
                          </span>
                        </li>
                      ))}
                    </ul>
                    {operator.icon === "dealmaker" ? (
                      <div className="mt-3 flex items-center gap-3 rounded-xl border border-border/70 bg-background p-3">
                        <VoiceWaveform className="flex-1" />
                        <span
                          className={cn(microClass(isAr), "shrink-0 text-foreground/70")}
                        >
                          {copy.chipVoice[lang]}
                        </span>
                      </div>
                    ) : (
                      <div className="mt-3 flex items-center gap-3 rounded-xl border border-border/70 bg-background p-3">
                        <ShieldCheck
                          aria-hidden="true"
                          className="size-4 shrink-0 text-emerald-700 dark:text-emerald-400"
                        />
                        <span className={cn(microClass(isAr), "text-foreground/70")}>
                          {copy.youConfirmed[lang]}
                        </span>
                      </div>
                    )}
                  </CardContent>
                </Card>
              </Reveal>
            );
          })}
        </div>
      </div>
    </section>
  );
}
