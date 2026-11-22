"use client";

import * as React from "react";
import Link from "next/link";
import {
  ArrowDown,
  ArrowRight,
  ArrowUpRight,
  EyeOff,
  Languages,
  Lock,
  Mic,
  ShieldCheck,
  Sparkles,
} from "lucide-react";

import { BorderBeam, DotPattern, GlowSpot } from "@/components/motion/decor";
import { Button } from "@/components/ui/button";
import { cn } from "cn";

import { copy, TRUST_CHIPS } from "./copy";
import { useLang } from "./lang";

const TRUST_ICONS = {
  "eye-off": EyeOff,
  lock: Lock,
  languages: Languages,
} as const;

/* --------------------- hero visual building blocks --------------------- */
/*
 * The hero is a standard light-mode composition: foreground text on the
 * page background, one bordered illustration panel. Sample data stays
 * tagged "Sample / نموذج".
 */

/** Voice-note waveform — muted bars with one emerald cluster. */
function Waveform({ className }: { className?: string }) {
  const bars = [10, 16, 7, 13, 18, 9, 15, 11, 6, 14, 17, 8, 12, 16, 9, 13];
  return (
    <span aria-hidden="true" className={cn("flex items-center gap-[3px]", className)}>
      {bars.map((height, index) => (
        <span
          key={index}
          className={cn(
            "w-[3px] origin-center rounded-full",
            index >= 4 && index <= 7 ? "bg-emerald-500/40" : "bg-muted-foreground/30"
          )}
          style={{ height: `${height}px` }}
        />
      ))}
    </span>
  );
}

/** WhatsApp voice note with Arabic transcript and the AI-understood chip. */
function VoiceBubble() {
  const { lang, isAr } = useLang();
  return (
    <div className="flex flex-col gap-2.5 rounded-xl border border-border bg-muted/50 p-3.5">
      <div className="flex items-center gap-2">
        <span className="flex size-6 shrink-0 items-center justify-center rounded-full bg-emerald-100 text-emerald-700 dark:bg-emerald-500/15 dark:text-emerald-400">
          <Mic className="size-3" aria-hidden="true" />
        </span>
        <span
          className={cn(
            "text-[10px] font-medium text-muted-foreground",
            isAr ? "font-arabic" : "font-mono uppercase tracking-[0.12em]"
          )}
        >
          {isAr ? copy.visVoiceLabel.ar : copy.visVoiceLabel.en} · {copy.visVoiceTime[lang]}
        </span>
        <Waveform className="ms-2.5 flex-1" />
      </div>
      <p
        lang={isAr ? "ar" : "en"}
        dir={isAr ? "rtl" : "ltr"}
        className={cn("text-start text-[13px] font-medium leading-relaxed text-foreground", isAr && "font-arabic")}
      >
        {isAr ? copy.visTranscript.ar : copy.visTranscript.en}
      </p>
      <span className="inline-flex w-fit items-center gap-1.5 rounded-full border border-border bg-background px-2 py-0.5 text-[10px] font-medium text-muted-foreground">
        <Sparkles className="size-3 text-emerald-600 dark:text-emerald-400" aria-hidden="true" />
        {isAr ? copy.aiUnderstood.ar : copy.aiUnderstood.en}
      </span>
    </div>
  );
}

/**
 * HERO — clean shadcn composition: copy block + one bordered product panel
 * showing the core story (voice note → AI → structured opportunity).
 * Entrance choreography is CSS-only (mkt-enter), reduced-motion safe.
 */
export function Hero() {
  const { lang, isAr } = useLang();

  return (
    <section
      id="product"
      aria-labelledby="hero-title"
      className="relative scroll-mt-24 px-4 pb-16 pt-6 sm:px-6 md:pb-24"
    >
      <div className="mx-auto w-full max-w-[1280px]">
        <div className="relative grid gap-10 overflow-hidden rounded-2xl border border-border bg-card px-5 py-12 sm:px-10 sm:py-16 md:grid-cols-[1.02fr_0.98fr] md:items-center md:px-12 md:py-16 lg:gap-16 lg:px-16">
          {/* Texture — a whisper dot grid, radially masked so it dissolves
              before the borders (design audit: zero texture → depth). */}
          <div aria-hidden="true" className="absolute inset-0 rounded-[inherit]">
            <DotPattern className="dots-fade" />
          </div>
          {/* Copy — badge → headline → subcopy → CTAs → trust line */}
          <div className="flex flex-col items-start gap-6">
            {/* Pill never wraps — tightened gutters below sm keep the mono
                uppercase chip on one line down to 390px. */}
            <span className="mkt-enter inline-flex h-8 items-center gap-2 rounded-full border border-border bg-muted px-3 whitespace-nowrap sm:gap-2.5 sm:px-3.5">
              <span
                aria-hidden="true"
                className="size-2 shrink-0 rounded-full bg-emerald-500/40"
              />
              <span
                className={cn(
                  "whitespace-nowrap text-muted-foreground",
                  isAr
                    ? "font-arabic text-xs font-semibold"
                    : "font-mono text-[11px] font-medium uppercase tracking-[0.16em]"
                )}
              >
                {copy.heroChip[lang]}
              </span>
            </span>

            <h1
              id="hero-title"
              className={cn(
                "mkt-enter [animation-delay:80ms] max-w-2xl text-balance text-foreground",
                isAr
                  ? "font-arabic text-[clamp(2.5rem,5vw,4rem)] font-bold leading-[1.2]"
                  : "text-[clamp(2.75rem,6.5vw,5rem)] font-semibold leading-[1.04] tracking-[-0.02em]"
              )}
            >
              {(() => {
                const title = copy.heroTitle[lang];
                const accent = copy.heroTitleAccent[lang];
                const at = title.indexOf(accent);
                if (at === -1 || accent.length === 0) return title;
                return (
                  <>
                    {title.slice(0, at)}
                    <em
                      className={cn(
                        "text-emerald-600 dark:text-emerald-400",
                        isAr ? "not-italic" : "italic"
                      )}
                    >
                      {accent}
                    </em>
                    {title.slice(at + accent.length)}
                  </>
                );
              })()}
            </h1>

            <p
              className={cn(
                "mkt-enter [animation-delay:160ms] max-w-lg text-pretty text-base leading-relaxed text-muted-foreground sm:text-lg",
                isAr && "font-arabic"
              )}
            >
              {copy.heroSub[lang]}
            </p>

            <div className="mkt-enter [animation-delay:240ms] flex flex-wrap items-center gap-3">
              <Button
                asChild
                className="press h-11 rounded-lg bg-primary px-6 text-sm font-semibold hover:bg-primary/90"
              >
                <Link href="/app" className="group/cta">
                  {copy.heroCtaPrimary[lang]}
                  <ArrowRight
                    className="size-4 transition-transform duration-200 group-hover/cta:translate-x-0.5 rtl:-scale-x-100 rtl:group-hover/cta:-translate-x-0.5"
                    aria-hidden="true"
                  />
                </Link>
              </Button>
              <Button
                asChild
                variant="outline"
                className="h-11 rounded-lg border-border px-6 text-sm font-medium text-foreground hover:bg-accent hover:text-foreground"
              >
                <a href="#how-it-works" className="group/cta">
                  {copy.heroCtaSecondary[lang]}
                  <ArrowDown
                    className="size-4 transition-transform duration-200 group-hover/cta:translate-y-0.5"
                    aria-hidden="true"
                  />
                </a>
              </Button>
            </div>

            {/* Trust promises — one quiet inline line, whisper-weight ink. */}
            <ul className="mkt-enter [animation-delay:320ms] flex flex-wrap items-center gap-x-4 gap-y-2">
              {TRUST_CHIPS.map((chip) => {
                const Icon = TRUST_ICONS[chip.icon];
                return (
                  <li
                    key={chip.icon}
                    className="inline-flex items-center gap-1.5 whitespace-nowrap text-xs font-medium text-muted-foreground"
                  >
                    <Icon className="size-3 shrink-0 text-emerald-600 dark:text-emerald-400" aria-hidden="true" />
                    <span className={cn(isAr && "font-arabic")}>{chip.label[lang]}</span>
                  </li>
                );
              })}
            </ul>
          </div>

          {/* Visual — one bordered panel: voice note → AI → opportunity.
              Depth signature (audit #10): a whisper emerald glow behind the
              panel and a slow BorderBeam traveling its border — light says
              "this is the product", not another sticker. */}
          <div className="mkt-enter relative mx-auto w-full max-w-[28rem] [animation-delay:420ms]">
            <GlowSpot className="-inset-8 rounded-[2.5rem]" />
            <div className="relative rounded-2xl border border-border bg-background p-5">
              <BorderBeam className="[--beam-color:var(--beam-accent)] [--beam-duration:9000ms]" />
            {/* Step 1 — the WhatsApp voice note arrives */}
            <div className="mb-3 flex items-center justify-between gap-3">
              <div className="flex items-center gap-2.5">
                <span className="flex items-center gap-1" aria-hidden="true">
                  <span className="size-1.5 rounded-full bg-muted-foreground/25" />
                  <span className="size-1.5 rounded-full bg-muted-foreground/25" />
                  <span className="size-1.5 rounded-full bg-emerald-500/60" />
                </span>
                <span
                  className={cn(
                    "text-[11px] font-medium text-muted-foreground",
                    isAr ? "font-arabic" : "font-mono uppercase tracking-[0.14em]"
                  )}
                >
                  {copy.visChatTitle[lang]}
                </span>
              </div>
            </div>
            <div className="flex items-center gap-2">
              <span
                aria-hidden="true"
                className="flex size-7 shrink-0 items-center justify-center rounded-full border border-border bg-muted font-arabic text-[11px] font-semibold text-muted-foreground"
              >
                {isAr ? "س" : "P"}
              </span>
              <span className={cn("text-xs text-muted-foreground", isAr && "font-arabic")}>
                {copy.visChatGroup[lang]}
              </span>
            </div>
            <div className="mt-3">
              <VoiceBubble />
            </div>

            {/* Connector — the message passes through the point of understanding */}
            <div aria-hidden="true" className="relative mx-auto flex h-10 w-px justify-center bg-border">
              <span className="absolute left-1/2 top-1/2 z-10 flex size-7 -translate-x-1/2 -translate-y-1/2 items-center justify-center rounded-full border border-border bg-background">
                <Sparkles className="size-3 text-emerald-600 dark:text-emerald-400" />
              </span>
            </div>

            {/* Step 2 — the structured opportunity, with a match */}
            <div
              role="img"
              aria-label={`${copy.visOppTitle[lang]}: ${copy.visOppName[lang]} — ${copy.visMatchLine[lang]}`}
              className="rounded-xl border border-border bg-card p-4"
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
                <SampleTag />
              </div>
              <p className="mt-1.5 text-sm font-medium text-foreground">{copy.visOppName[lang]}</p>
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
                  <dd className="tnum text-sm font-semibold text-foreground">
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
              <div className="mt-3 flex items-center justify-between gap-2 rounded-lg border border-emerald-600/25 bg-emerald-50 p-3 dark:border-emerald-500/25 dark:bg-emerald-500/10">
                <div className="flex flex-col gap-0.5">
                  <span className="flex items-center gap-2">
                    <span
                      className={cn(
                        "tnum text-sm font-semibold text-emerald-800 dark:text-emerald-300",
                        isAr && "font-arabic"
                      )}
                    >
                      {copy.visMatchBadge[lang]}
                    </span>
                    <span
                      className={cn("text-xs font-medium text-emerald-800 dark:text-emerald-300", isAr && "font-arabic")}
                    >
                      {copy.visMatchLine[lang]}
                    </span>
                  </span>
                  <span className={cn("text-xs text-emerald-700 dark:text-emerald-400", isAr && "font-arabic")}>
                    {copy.visMatchWhy[lang]}
                  </span>
                </div>
                <ArrowUpRight
                  className="size-4 shrink-0 text-emerald-600 dark:text-emerald-400"
                  aria-hidden="true"
                />
              </div>
            </div>

            {/* Human confirmation — trust is a step, not a footnote */}
            <div className="mt-3 flex items-center justify-center gap-2 text-xs font-medium text-muted-foreground">
              <ShieldCheck className="size-3.5 text-emerald-600 dark:text-emerald-400" aria-hidden="true" />
              <span className={cn(isAr && "font-arabic")}>{copy.visConfirmChip[lang]}</span>
            </div>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}

/** "Sample / نموذج" tag — quiet neutral pill. */
function SampleTag({ className }: { className?: string }) {
  const { isAr } = useLang();
  return (
    <span
      className={cn(
        "inline-flex items-center rounded-full border border-border bg-muted px-2 py-0.5 text-[10px] font-semibold text-muted-foreground",
        isAr && "font-arabic",
        className
      )}
    >
      {isAr ? copy.visSample.ar : copy.visSample.en}
    </span>
  );
}
