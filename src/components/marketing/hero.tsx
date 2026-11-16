"use client";

import Link from "next/link";
import {
  ArrowRight,
  EyeOff,
  Languages,
  Lock,
  ShieldCheck,
  ArrowUpRight,
} from "lucide-react";

import { Button } from "@/components/ui/button";
import { cn } from "cn";

import { copy, TRUST_CHIPS } from "./copy";
import { useLang } from "./lang";
import { Reveal } from "./reveal";
import { IllustrativeTag, MockupHeader, VoiceNoteBubble } from "./mockups";

const TRUST_ICONS = {
  "eye-off": EyeOff,
  lock: Lock,
  languages: Languages,
} as const;

/**
 * HERO — the whole product story told by one composed visual: a WhatsApp
 * voice note arrives → NEXORA understands it → a clear opportunity appears
 * with a match. Almost no words needed. Sample data is tagged "Sample";
 * nothing on this page pretends to be traction.
 */
export function Hero() {
  const { lang, isAr } = useLang();

  return (
    <section
      id="product"
      aria-labelledby="hero-title"
      className="relative scroll-mt-24 overflow-hidden"
    >
      {/* Atmosphere: masked dot grid + drifting teal glows */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 bg-[radial-gradient(var(--border)_1px,transparent_1px)] bg-[size:22px_22px] opacity-60 [mask-image:radial-gradient(ellipse_75%_65%_at_50%_20%,black,transparent)]"
      />
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 bg-[radial-gradient(ellipse_60%_50%_at_50%_0%,transparent,var(--background))]"
      />
      <div
        aria-hidden="true"
        className="animate-nx-drift pointer-events-none absolute -top-24 end-[8%] size-72 rounded-full bg-teal/20 blur-3xl"
      />
      <div
        aria-hidden="true"
        className="animate-nx-drift pointer-events-none absolute top-40 -start-20 size-80 rounded-full bg-foreground/5 blur-3xl"
      />

      <div className="relative mx-auto grid w-full max-w-6xl gap-14 px-4 pt-14 pb-20 sm:px-6 md:grid-cols-[1.02fr_0.98fr] md:items-center md:gap-10 md:pt-20 md:pb-24 lg:gap-16">
        {/* Copy */}
        <div className="flex flex-col items-start gap-7">
          <Reveal>
            <span className="inline-flex h-7 items-center gap-2 rounded-full border border-border bg-background/70 px-3 text-xs font-medium text-muted-foreground backdrop-blur">
              <span aria-hidden="true" className="size-1.5 rounded-full bg-teal" />
              {isAr ? (
                <span className="font-arabic">{copy.heroBadge[lang]}</span>
              ) : (
                copy.heroBadge[lang]
              )}
            </span>
          </Reveal>

          <Reveal delay={0.07}>
            <h1
              id="hero-title"
              className={cn(
                "max-w-xl text-4xl font-semibold text-balance sm:text-6xl lg:text-7xl",
                !isAr && "tracking-tight"
              )}
            >
              {copy.heroTitle[lang]}
            </h1>
          </Reveal>

          <Reveal delay={0.14}>
            <p className="max-w-xl text-lg leading-relaxed text-muted-foreground">
              {copy.heroSub[lang]}
            </p>
          </Reveal>

          <Reveal delay={0.21} className="flex flex-wrap items-center gap-3">
            <Button
              asChild
              className="h-11 rounded-lg px-5 text-sm font-medium shadow-sm"
            >
              <Link href="/app">
                {copy.heroCtaPrimary[lang]}
                <ArrowRight
                  className="size-4 rtl:-scale-x-100"
                  aria-hidden="true"
                />
              </Link>
            </Button>
            <Button
              asChild
              variant="ghost"
              className="h-11 rounded-lg border border-border bg-background/60 px-5 text-sm font-medium backdrop-blur hover:bg-muted"
            >
              <a href="#how-it-works">{copy.heroCtaSecondary[lang]}</a>
            </Button>
          </Reveal>

          {/* Trust chips — plain human promises, not engineering jargon */}
          <Reveal delay={0.28}>
            <ul className="flex flex-wrap items-center gap-2">
              {TRUST_CHIPS.map((chip) => {
                const Icon = TRUST_ICONS[chip.icon];
                return (
                  <li
                    key={chip.icon}
                    className="inline-flex min-h-9 items-center gap-1.5 rounded-full border border-border bg-background/60 px-3 text-xs font-medium text-muted-foreground backdrop-blur"
                  >
                    <Icon className="size-3.5 text-teal" aria-hidden="true" />
                    <span className={cn(isAr && "font-arabic")}>
                      {chip.label[lang]}
                    </span>
                  </li>
                );
              })}
            </ul>
          </Reveal>
        </div>

        {/* Visual: voice note → opportunity */}
        <Reveal delay={0.18} y={20}>
          <div className="relative mx-auto w-full max-w-[30rem]">
            <div
              aria-hidden="true"
              className="absolute -inset-8 -z-10 bg-[radial-gradient(circle_at_60%_30%,var(--teal),transparent_55%)] opacity-20 blur-2xl"
            />

            {/* Floating human-confirmation chip */}
            <div className="absolute -top-5 end-6 z-10 hidden items-center gap-2 rounded-full border border-border bg-card px-3 py-1.5 text-xs font-medium shadow-md sm:flex">
              <ShieldCheck className="size-3.5 text-teal" aria-hidden="true" />
              <span className={cn(isAr && "font-arabic")}>
                {copy.visConfirmChip[lang]}
              </span>
            </div>

            {/* Step 1 — the WhatsApp voice note arrives */}
            <div className="rounded-3xl border border-border bg-card/90 shadow-[0_24px_60px_-24px_var(--foreground-alpha,rgba(0,0,0,0.35))] backdrop-blur">
              <MockupHeader title={copy.visChatTitle[lang]}>
                <IllustrativeTag />
              </MockupHeader>
              <div className="flex flex-col gap-3 p-4">
                <div className="flex items-center gap-2">
                  <span
                    aria-hidden="true"
                    className="flex size-7 shrink-0 items-center justify-center rounded-full border border-border bg-background font-arabic text-[11px] font-semibold text-muted-foreground"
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
            </div>

            {/* Connector pulse — the message flows down into the product */}
            <div
              aria-hidden="true"
              className="relative mx-auto h-12 w-px bg-border"
            >
              <span className="animate-nx-ride-y absolute left-1/2 h-1.5 w-1.5 -translate-x-1/2 rounded-full bg-teal shadow-[0_0_10px_var(--teal)]" />
            </div>

            {/* Step 2 — the structured opportunity, with a match */}
            <div
              role="img"
              aria-label={`${copy.visOppTitle[lang]}: ${copy.visOppName[lang]} — ${copy.visMatchLine[lang]}`}
              className="rounded-3xl border border-border bg-card p-4 shadow-[0_24px_60px_-24px_var(--foreground-alpha,rgba(0,0,0,0.35))] md:ms-10 md:max-w-[94%]"
            >
              <div className="flex items-center justify-between gap-2">
                <span
                  className={cn(
                    "text-[11px] font-medium text-muted-foreground",
                    isAr ? "font-arabic" : "font-mono uppercase tracking-[0.14em]"
                  )}
                >
                  {copy.visOppTitle[lang]}
                </span>
              </div>
              <p className="mt-1.5 text-sm font-medium text-foreground">
                {copy.visOppName[lang]}
              </p>
              <dl className="mt-3 grid grid-cols-2 gap-3">
                <div className="flex flex-col gap-0.5">
                  <dt
                    className={cn(
                      "text-[10px] text-muted-foreground",
                      isAr ? "font-arabic" : "uppercase tracking-[0.12em]"
                    )}
                  >
                    {copy.visBudget[lang]}
                  </dt>
                  <dd className="font-tnum text-sm font-semibold text-foreground">
                    {copy.visBudgetValue[lang]}
                  </dd>
                </div>
                <div className="flex flex-col gap-0.5">
                  <dt
                    className={cn(
                      "text-[10px] text-muted-foreground",
                      isAr ? "font-arabic" : "uppercase tracking-[0.12em]"
                    )}
                  >
                    {copy.visTiming[lang]}
                  </dt>
                  <dd className="text-sm font-semibold text-foreground">
                    {copy.visTimingValue[lang]}
                  </dd>
                </div>
              </dl>
              <div className="mt-3 flex items-center justify-between gap-2 rounded-xl border border-teal/30 bg-teal/5 p-3">
                <div className="flex flex-col gap-0.5">
                  <span className="flex items-center gap-2">
                    <span className="font-tnum text-sm font-semibold text-foreground">
                      {copy.visMatchBadge[lang]}
                    </span>
                    <span
                      className={cn("text-xs font-medium text-foreground", isAr && "font-arabic")}
                    >
                      {copy.visMatchLine[lang]}
                    </span>
                  </span>
                  <span className={cn("text-[11px] text-muted-foreground", isAr && "font-arabic")}>
                    {copy.visMatchWhy[lang]}
                  </span>
                </div>
                <ArrowUpRight
                  className="size-4 shrink-0 text-teal"
                  aria-hidden="true"
                />
              </div>
            </div>
          </div>
        </Reveal>
      </div>
    </section>
  );
}
