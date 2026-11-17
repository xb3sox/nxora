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
import {
  motion,
  useMotionValue,
  useSpring,
  useTransform,
} from "framer-motion";
import type { MotionValue } from "framer-motion";

import { Button } from "@/components/ui/button";
import { SPRINGS, useMotionSafe } from "@/lib/motion";
import { cn } from "cn";

import { copy, TRUST_CHIPS } from "./copy";
import { useLang } from "./lang";

const TRUST_ICONS = {
  "eye-off": EyeOff,
  lock: Lock,
  languages: Languages,
} as const;

/**
 * True only for devices with a precise hover pointer — parallax never runs
 * on touch devices, before hydration, or under reduced motion.
 */
function usePointerFine(): boolean {
  const [fine, setFine] = React.useState(false);
  React.useEffect(() => {
    const query = window.matchMedia("(hover: hover) and (pointer: fine)");
    setFine(query.matches);
    const onChange = (event: MediaQueryListEvent) => setFine(event.matches);
    query.addEventListener("change", onChange);
    return () => query.removeEventListener("change", onChange);
  }, []);
  return fine;
}

interface ParallaxLayerProps {
  enabled: boolean;
  x?: MotionValue<number>;
  y?: MotionValue<number>;
  className?: string;
  children: React.ReactNode;
}

/** Transform-only depth layer; renders a plain div when parallax is off. */
function ParallaxLayer({ enabled, x, y, className, children }: ParallaxLayerProps) {
  if (!enabled) {
    return <div className={className}>{children}</div>;
  }
  return (
    <motion.div className={className} style={{ x, y }}>
      {children}
    </motion.div>
  );
}

/* --------------------- band-scoped visual building blocks --------------------- */
/*
 * The hero now lives on the `.horizon-band` signature surface, so the product
 * mockups are rebuilt as translucent white tiles (`.glass-tile`) with explicit
 * white-ink text — theme tokens would render light-theme grays on the navy
 * field. Content and bilingual copy are identical to the rest of the site;
 * sample data stays tagged "Sample / نموذج".
 */

/** "Sample" tag scoped to the band — white glass pill. */
function BandSampleTag({ className }: { className?: string }) {
  const { isAr } = useLang();
  return (
    <span
      className={cn(
        "inline-flex items-center rounded-full border border-white/25 bg-white/15 px-2 py-0.5 text-[10px] font-semibold text-white/85",
        isAr && "font-arabic",
        className
      )}
    >
      {isAr ? copy.visSample.ar : copy.visSample.en}
    </span>
  );
}

/** Voice-note waveform scoped to the band — white bars, teal accents. */
function BandWaveform({ className }: { className?: string }) {
  const bars = [10, 16, 7, 13, 18, 9, 15, 11, 6, 14, 17, 8, 12, 16, 9, 13];
  return (
    <span aria-hidden="true" className={cn("flex items-center gap-[3px]", className)}>
      {bars.map((height, index) => (
        <span
          key={index}
          className={cn(
            "w-[3px] origin-center rounded-full animate-nx-wave",
            index >= 4 && index <= 7 ? "bg-teal-soft/90" : "bg-white/30"
          )}
          style={{
            height: `${height}px`,
            animationDelay: `${(index % 8) * 0.12}s`,
          }}
        />
      ))}
    </span>
  );
}

/** Chat bubble scoped to the band: voice note + Arabic transcript + AI chip. */
function BandVoiceBubble() {
  const { isAr } = useLang();
  return (
    <div className="flex flex-col gap-2 rounded-xl border border-white/10 bg-white/[0.08] p-3.5">
      <div className="flex items-center gap-2">
        <span className="flex size-6 shrink-0 items-center justify-center rounded-full bg-teal/20 text-teal-soft">
          <Mic className="size-3" aria-hidden="true" />
        </span>
        <span
          className={cn(
            "text-[10px] font-medium text-white/70",
            isAr ? "font-arabic" : "font-mono uppercase tracking-[0.12em]"
          )}
        >
          {isAr ? copy.visVoiceLabel.ar : copy.visVoiceLabel.en} · {copy.visVoiceTime.en}
        </span>
        <BandWaveform className="ms-2.5 flex-1" />
      </div>
      <p
        lang="ar"
        dir="rtl"
        className="text-start font-arabic text-[13px] font-medium leading-relaxed text-white/95"
      >
        {copy.visTranscript.ar}
      </p>
      <span className="inline-flex w-fit items-center gap-1.5 rounded-full border border-white/15 bg-white/10 px-2 py-0.5 text-[10px] font-medium text-white/70">
        <Sparkles className="size-3 text-teal-soft" aria-hidden="true" />
        {isAr ? copy.aiUnderstood.ar : copy.aiUnderstood.en}
      </span>
    </div>
  );
}

/**
 * HERO — the signature moment. The whole composition sits on one
 * `.horizon-band` field: deep navy, teal/blue glow orbs, dot grid and grain —
 * floating over the ambient canvas. Entrance choreography (CSS keyframes,
 * fail-visible, reduced-motion safe): badge → display-serif headline →
 * subcopy → CTAs → trust chips → product visual. The visual (voice note →
 * opportunity, rebuilt as glass tiles) floats as parallax depth layers
 * (±6px, spring, pointer-fine only). Sample data stays tagged "Sample".
 */
export function Hero() {
  const { lang, isAr } = useLang();
  const motionSafe = useMotionSafe();
  const pointerFine = usePointerFine();
  const parallax = motionSafe && pointerFine;

  const pointerX = useMotionValue(0);
  const pointerY = useMotionValue(0);
  const springX = useSpring(pointerX, SPRINGS.gentle);
  const springY = useSpring(pointerY, SPRINGS.gentle);

  const glowX = useTransform(springX, (v) => v * 9);
  const glowY = useTransform(springY, (v) => v * 9);
  const chatX = useTransform(springX, (v) => v * 4);
  const chatY = useTransform(springY, (v) => v * 4);
  const oppX = useTransform(springX, (v) => v * -6);
  const oppY = useTransform(springY, (v) => v * -6);
  const chipX = useTransform(springX, (v) => v * -5);
  const chipY = useTransform(springY, (v) => v * -5);

  const onPointerMove = (event: React.MouseEvent<HTMLDivElement>) => {
    if (!parallax) return;
    const rect = event.currentTarget.getBoundingClientRect();
    pointerX.set(((event.clientX - rect.left) / rect.width - 0.5) * 2);
    pointerY.set(((event.clientY - rect.top) / rect.height - 0.5) * 2);
  };
  const onPointerLeave = () => {
    pointerX.set(0);
    pointerY.set(0);
  };

  return (
    <section
      id="product"
      aria-labelledby="hero-title"
      className="relative scroll-mt-24 px-4 pb-16 pt-6 sm:px-6 md:pb-24"
    >
      <div className="mx-auto w-full max-w-6xl">
        {/* ---- The Midnight Majlis horizon band ---- */}
        <div className="horizon-band relative overflow-hidden rounded-3xl">
          {/* Band-local atmosphere: drifting glow orbs + top sheen (decorative) */}
          <div aria-hidden="true" className="pointer-events-none absolute inset-0">
            <div className="animate-nx-drift absolute -top-32 end-[4%] size-[26rem] rounded-full bg-teal/25 blur-3xl" />
            <div
              className="animate-nx-drift absolute -bottom-44 -start-[10%] size-[30rem] rounded-full bg-blue/20 blur-3xl"
              style={{ animationDelay: "-8s" }}
            />
            <div className="absolute inset-x-10 top-0 h-px bg-gradient-to-r from-transparent via-white/30 to-transparent" />
          </div>

          <div className="relative grid gap-14 px-5 py-12 sm:px-10 sm:py-16 md:grid-cols-[1.02fr_0.98fr] md:items-center md:gap-10 md:px-12 md:py-20 lg:gap-16 lg:px-16">
            {/* Copy — entrance choreography: badge → headline → line → CTAs → trust */}
            <div className="flex flex-col items-start gap-7">
              <span className="mkt-enter inline-flex h-8 items-center gap-2.5 rounded-full border border-white/15 bg-white/10 px-3.5 backdrop-blur">
                <span
                  aria-hidden="true"
                  className="size-2 rounded-full bg-teal-soft shadow-[0_0_8px_var(--teal)]"
                />
                <span
                  className={cn(
                    "text-white/70",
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
                  "mkt-enter [animation-delay:80ms] max-w-2xl text-balance text-white",
                  isAr
                    ? "font-arabic text-[clamp(2.375rem,4.8vw,4rem)] font-bold leading-[1.2]"
                    : "font-display text-[clamp(2.875rem,6vw,5.25rem)] leading-[1.04] tracking-display"
                )}
              >
                {/* The headline with its one dressed word — an italic serif
                    accent (English) / tinted emphasis (Arabic, never slanted).
                    Falls back to the plain string if the accent is missing. */}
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
                          "text-teal-soft",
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
                  "mkt-enter [animation-delay:160ms] max-w-lg text-pretty text-base leading-relaxed text-white/75 sm:text-lg md:text-xl",
                  isAr && "font-arabic"
                )}
              >
                {copy.heroSub[lang]}
              </p>

              <div className="mkt-enter [animation-delay:240ms] flex flex-wrap items-center gap-3">
                <Button
                  asChild
                  className="press h-12 rounded-lg bg-teal px-6 text-sm font-semibold text-navy shadow-[0_8px_24px_-8px_rgb(54_183_160_/_0.55)] hover:bg-teal/90"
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
                  variant="ghost"
                  className="h-12 rounded-lg border border-white/20 bg-white/5 px-6 text-sm font-medium text-white backdrop-blur hover:bg-white/10 hover:text-white"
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

              {/* Trust promises — one quiet inline line, not a third CTA tier:
                  no pill chrome, no separator furniture, whisper-weight ink. */}
              <ul className="mkt-enter [animation-delay:320ms] flex flex-wrap items-center gap-x-4 gap-y-2">
                {TRUST_CHIPS.map((chip) => {
                  const Icon = TRUST_ICONS[chip.icon];
                  return (
                    <li
                      key={chip.icon}
                      className="inline-flex items-center gap-1.5 whitespace-nowrap text-[11px] font-medium text-white/70"
                    >
                      <Icon className="size-3 shrink-0 text-teal-soft/90" aria-hidden="true" />
                      <span className={cn(isAr && "font-arabic")}>
                        {chip.label[lang]}
                      </span>
                    </li>
                  );
                })}
              </ul>
            </div>

            {/* Visual — floating glass composition with pointer parallax.
                Entrance is staged per layer: chat tile → flow connector →
                opportunity tile → human-confirmation chip. */}
            <div
              className="relative mx-auto w-full max-w-[30rem]"
              onMouseMove={onPointerMove}
              onMouseLeave={onPointerLeave}
            >
              <ParallaxLayer
                enabled={parallax}
                x={glowX}
                y={glowY}
                className="absolute -inset-8 -z-10"
              >
                <div
                  aria-hidden="true"
                  className="h-full w-full rounded-full bg-[radial-gradient(circle_at_60%_30%,rgb(54_183_160/0.4),transparent_60%)] opacity-50 blur-2xl"
                />
              </ParallaxLayer>

              {/* Step 1 — the WhatsApp voice note arrives */}
              <ParallaxLayer enabled={parallax} x={chatX} y={chatY}>
                <div className="mkt-enter [animation-delay:420ms] glass-tile rounded-2xl p-4 shadow-[0_24px_60px_-24px_rgb(4_10_20/0.8)]">
                  <div className="mb-3 flex items-center justify-between gap-3 border-b border-white/10 pb-3">
                    <div className="flex items-center gap-3">
                      <span className="flex items-center gap-1.5" aria-hidden="true">
                        <span className="size-2 rounded-full bg-white/25" />
                        <span className="size-2 rounded-full bg-white/25" />
                        <span className="size-2 rounded-full bg-teal/60" />
                      </span>
                      <span
                        className={cn(
                          "text-[11px] font-medium text-white/75",
                          isAr
                            ? "font-arabic"
                            : "font-mono uppercase tracking-[0.14em]"
                        )}
                      >
                        {copy.visChatTitle[lang]}
                      </span>
                    </div>
                  </div>
                  <div className="flex flex-col gap-3">
                    <div className="flex items-center gap-2">
                      <span
                        aria-hidden="true"
                        className="flex size-7 shrink-0 items-center justify-center rounded-full border border-white/20 bg-white/10 font-arabic text-[11px] font-semibold text-white/70"
                      >
                        س
                      </span>
                      <span
                        className={cn("text-xs text-white/70", isAr && "font-arabic")}
                      >
                        {copy.visChatGroup[lang]}
                      </span>
                    </div>
                    <BandVoiceBubble />
                  </div>
                </div>
              </ParallaxLayer>

              {/* Flow connector — the message passes through the point of
                  understanding: a glass node on the line, pulse riding through */}
              <div
                aria-hidden="true"
                className="mkt-enter [animation-delay:540ms] relative mx-auto flex h-14 w-px justify-center bg-white/30"
              >
                <span className="animate-nx-ride-y absolute left-1/2 h-1.5 w-1.5 -translate-x-1/2 rounded-full bg-teal-soft shadow-[0_0_10px_var(--teal)]" />
                <span className="absolute left-1/2 top-1/2 z-10 flex size-7 -translate-x-1/2 -translate-y-1/2 items-center justify-center rounded-full border border-white/20 bg-navy/80 backdrop-blur">
                  <Sparkles className="size-3 text-teal-soft" />
                </span>
              </div>

              {/* Step 2 — the structured opportunity, with a match */}
              <ParallaxLayer
                enabled={parallax}
                x={oppX}
                y={oppY}
                className="relative md:ms-10 md:max-w-[94%]"
              >
                {/* Floating human-confirmation chip — anchored to the
                    opportunity it refers to, overlapping its lower corner */}
                <ParallaxLayer
                  enabled={parallax}
                  x={chipX}
                  y={chipY}
                  className="absolute -bottom-6 -start-4 z-10 hidden sm:block"
                >
                  <div className="mkt-enter [animation-delay:760ms] mkt-float flex items-center gap-2 rounded-full border border-white/20 bg-navy/80 px-3 py-1.5 text-xs font-medium text-white shadow-[0_12px_32px_-12px_rgb(4_10_20/0.9)] backdrop-blur">
                    <ShieldCheck className="size-3.5 text-teal-soft" aria-hidden="true" />
                    <span className={cn(isAr && "font-arabic")}>
                      {copy.visConfirmChip[lang]}
                    </span>
                  </div>
                </ParallaxLayer>
                <div
                  role="img"
                  aria-label={`${copy.visOppTitle[lang]}: ${copy.visOppName[lang]} — ${copy.visMatchLine[lang]}`}
                  className="mkt-enter [animation-delay:620ms] glass-tile rounded-2xl p-4 shadow-[0_24px_60px_-24px_rgb(4_10_20/0.8)]"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span
                      className={cn(
                        "text-[11px] font-medium text-white/65",
                        isAr ? "font-arabic" : "font-mono uppercase tracking-[0.14em]"
                      )}
                    >
                      {copy.visOppTitle[lang]}
                    </span>
                    <BandSampleTag />
                  </div>
                  <p className="mt-1.5 text-sm font-medium text-white">
                    {copy.visOppName[lang]}
                  </p>
                  <dl className="mt-3 grid grid-cols-2 gap-3">
                    <div className="flex flex-col gap-0.5">
                      <dt
                        className={cn(
                          "text-[10px] text-white/60",
                          isAr ? "font-arabic" : "uppercase tracking-[0.12em]"
                        )}
                      >
                        {copy.visBudget[lang]}
                      </dt>
                      <dd className="tnum text-sm font-semibold text-white">
                        {copy.visBudgetValue[lang]}
                      </dd>
                    </div>
                    <div className="flex flex-col gap-0.5">
                      <dt
                        className={cn(
                          "text-[10px] text-white/60",
                          isAr ? "font-arabic" : "uppercase tracking-[0.12em]"
                        )}
                      >
                        {copy.visTiming[lang]}
                      </dt>
                      <dd className="text-sm font-semibold text-white">
                        {copy.visTimingValue[lang]}
                      </dd>
                    </div>
                  </dl>
                  <div className="mt-3 flex items-center justify-between gap-2 rounded-xl border border-teal/30 bg-teal/15 p-3">
                    <div className="flex flex-col gap-0.5">
                      <span className="flex items-center gap-2">
                        <span className="tnum text-sm font-semibold text-white">
                          {copy.visMatchBadge[lang]}
                        </span>
                        <span
                          className={cn("text-xs font-medium text-white", isAr && "font-arabic")}
                        >
                          {copy.visMatchLine[lang]}
                        </span>
                      </span>
                      <span className={cn("text-xs text-white/70", isAr && "font-arabic")}>
                        {copy.visMatchWhy[lang]}
                      </span>
                    </div>
                    <ArrowUpRight
                      className="size-4 shrink-0 text-teal-soft"
                      aria-hidden="true"
                    />
                  </div>
                </div>
              </ParallaxLayer>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
