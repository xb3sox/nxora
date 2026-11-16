"use client";

import { ArrowUpRight, ShieldCheck } from "lucide-react";

import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { cn } from "cn";

import { copy } from "./copy";
import { microClass, useLang } from "./lang";
import { ConfirmedChip, IllustrativeTag, VoiceNoteBubble } from "./mockups";
import { Reveal } from "./reveal";
import { SectionHeading } from "./section-heading";

/**
 * PRODUCT SHOWCASE — two side-by-side mockups of one journey: a voice note
 * from the partners' group arrives exactly as it was sent, and the
 * opportunity card it becomes by morning. Every string is bilingual via
 * ./copy; sample data is tagged with the "Sample" label (IllustrativeTag).
 */
export function Showcase() {
  const { lang, isAr } = useLang();

  return (
    <section aria-labelledby="showcase-title" className="relative">
      {/* Soft teal glow behind the cards (decorative, symmetric) */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-x-0 top-1/4 -z-10 h-96 bg-[radial-gradient(ellipse_50%_50%_at_50%_50%,var(--teal),transparent)] opacity-[0.07]"
      />
      <div className="mx-auto w-full max-w-6xl px-4 py-20 sm:px-6 md:px-8 md:py-28">
        <h2 id="showcase-title" className="sr-only">
          {copy.navProduct[lang]}
        </h2>
        <SectionHeading
          eyebrow={copy.showcaseEyebrow[lang]}
          title={copy.showcaseTitle[lang]}
          description={copy.showcaseDesc[lang]}
          className="pb-12"
        />

        <div className="grid grid-cols-1 gap-4 md:grid-cols-2 md:gap-6">
          {/* (a) What arrives — the voice note, kept as sent */}
          <Reveal>
            <Card className="h-full rounded-3xl border-border/80 shadow-md transition-[transform,box-shadow] duration-300 hover:-translate-y-1 hover:shadow-lg">
              <CardHeader>
                <div className="flex items-center justify-between gap-2">
                  <CardTitle
                    className={cn("text-sm font-semibold", isAr && "font-arabic")}
                  >
                    {copy.showcaseCardATitle[lang]}
                  </CardTitle>
                  <IllustrativeTag />
                </div>
                <CardDescription className={cn("text-sm", isAr && "font-arabic")}>
                  {copy.showcaseCardADesc[lang]}
                </CardDescription>
              </CardHeader>
              <CardContent>
                <div
                  role="img"
                  aria-label={`${copy.visChatGroup[lang]} · ${copy.visVoiceLabel[lang]} ${copy.visVoiceTime[lang]} — ${copy.aiUnderstood[lang]}`}
                  className="flex flex-col gap-3"
                >
                  <div className="flex items-center gap-2">
                    <span
                      aria-hidden="true"
                      className="flex size-7 items-center justify-center rounded-full border border-border bg-background font-arabic text-xs font-semibold text-muted-foreground"
                    >
                      س
                    </span>
                    <span
                      className={cn("text-xs text-muted-foreground", isAr && "font-arabic")}
                    >
                      {copy.visChatGroup[lang]}
                    </span>
                  </div>
                  <VoiceNoteBubble />
                </div>
              </CardContent>
            </Card>
          </Reveal>

          {/* (b) What you get — the opportunity card */}
          <Reveal delay={0.08}>
            <Card className="h-full rounded-3xl border-border/80 shadow-md transition-[transform,box-shadow] duration-300 hover:-translate-y-1 hover:shadow-lg">
              <CardHeader>
                <div className="flex items-center justify-between gap-2">
                  <CardTitle
                    className={cn("text-sm font-semibold", isAr && "font-arabic")}
                  >
                    {copy.showcaseCardBTitle[lang]}
                  </CardTitle>
                  <IllustrativeTag />
                </div>
                <CardDescription className={cn("text-sm", isAr && "font-arabic")}>
                  {copy.showcaseCardBDesc[lang]}
                </CardDescription>
              </CardHeader>
              <CardContent className="flex flex-col gap-3">
                <div
                  role="img"
                  aria-label={`${copy.visOppName[lang]} — ${copy.visBudget[lang]} ${copy.visBudgetValue[lang]}, ${copy.visTiming[lang]} ${copy.visTimingValue[lang]} · ${copy.visMatchLine[lang]}`}
                  className="flex flex-col gap-3"
                >
                  <div className="rounded-xl border border-border/70 bg-background p-3.5">
                    <div className="flex items-center justify-between gap-2">
                      <span
                        className={cn("text-sm font-medium text-foreground", isAr && "font-arabic")}
                      >
                        {copy.visOppName[lang]}
                      </span>
                      <ConfirmedChip />
                    </div>
                    <dl className="grid grid-cols-2 gap-2 pt-2">
                      <div className="flex flex-col gap-0.5">
                        <dt className={cn(microClass(isAr), "text-muted-foreground")}>
                          {copy.visBudget[lang]}
                        </dt>
                        <dd className="font-tnum text-sm font-semibold text-foreground">
                          {copy.visBudgetValue[lang]}
                        </dd>
                      </div>
                      <div className="flex flex-col gap-0.5">
                        <dt className={cn(microClass(isAr), "text-muted-foreground")}>
                          {copy.visTiming[lang]}
                        </dt>
                        <dd className="font-tnum text-sm font-semibold text-foreground">
                          {copy.visTimingValue[lang]}
                        </dd>
                      </div>
                    </dl>
                  </div>
                  <div className="flex items-center justify-between gap-2 rounded-xl border border-teal/30 bg-teal/5 p-3">
                    <div className="flex flex-col gap-0.5">
                      <span className="flex flex-wrap items-baseline gap-x-2">
                        <span className="font-tnum text-sm font-semibold text-foreground">
                          {copy.visMatchBadge[lang]}
                        </span>
                        <span
                          className={cn("text-sm font-medium text-foreground", isAr && "font-arabic")}
                        >
                          {copy.visMatchLine[lang]}
                        </span>
                      </span>
                      <span
                        className={cn("text-[11px] text-muted-foreground", isAr && "font-arabic")}
                      >
                        {copy.visMatchWhy[lang]}
                      </span>
                    </div>
                    {/* Diagonal icon — not direction-dependent, never flipped */}
                    <ArrowUpRight className="size-4 shrink-0 text-teal" aria-hidden="true" />
                  </div>
                </div>
                <p
                  className={cn(
                    "flex items-start gap-1.5 text-[11px] leading-relaxed text-muted-foreground",
                    isAr && "font-arabic"
                  )}
                >
                  <ShieldCheck className="size-3.5 shrink-0 text-teal" aria-hidden="true" />
                  <span>{copy.showcaseNote[lang]}</span>
                </p>
              </CardContent>
            </Card>
          </Reveal>
        </div>
      </div>
    </section>
  );
}
