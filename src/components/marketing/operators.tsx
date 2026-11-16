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

import { copy, OPERATOR_CARDS, type OperatorCard } from "./copy";
import { microClass, useLang } from "./lang";
import { VoiceWaveform } from "./mockups";
import { Reveal } from "./reveal";
import { SectionHeading } from "./section-heading";

const OPERATOR_ICONS: Record<OperatorCard["icon"], LucideIcon> = {
  dealmaker: UsersRound,
  builder: TerminalSquare,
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
      <div className="mx-auto w-full max-w-6xl px-4 py-20 sm:px-6 md:px-8 md:py-28">
        <h2 id="operators-title" className="sr-only">
          {copy.navProduct[lang]}
        </h2>
        <SectionHeading
          eyebrow={copy.operatorsEyebrow[lang]}
          title={copy.operatorsTitle[lang]}
          description={copy.operatorsDesc[lang]}
          className="pb-12"
        />

        <div className="grid grid-cols-1 gap-4 md:grid-cols-2 md:gap-6">
          {OPERATOR_CARDS.map((operator, index) => {
            const Icon = OPERATOR_ICONS[operator.icon];
            return (
              <Reveal key={operator.title.en} delay={index * 0.08}>
                <Card className="h-full rounded-3xl border-border/80 shadow-md transition-[transform,box-shadow] duration-300 hover:-translate-y-1 hover:shadow-lg">
                  <CardHeader>
                    <div className="flex items-center gap-3">
                      <span className="flex size-10 shrink-0 items-center justify-center rounded-xl border border-border/70 bg-background text-foreground [&_svg]:size-4.5">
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
                            className="mt-0.5 size-4 shrink-0 text-teal"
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
                          className={cn(microClass(isAr), "shrink-0 text-muted-foreground")}
                        >
                          {copy.chipVoice[lang]}
                        </span>
                      </div>
                    ) : (
                      <div className="mt-3 flex items-center gap-3 rounded-xl border border-border/70 bg-background p-3">
                        <ShieldCheck
                          aria-hidden="true"
                          className="size-4 shrink-0 text-teal"
                        />
                        <span className={cn(microClass(isAr), "text-muted-foreground")}>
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
