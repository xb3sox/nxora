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
  ShieldCheck,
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
import { IllustrativeTag, MockupHeader, VoiceNoteBubble } from "./mockups";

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

/**
 * HERO — the signature moment. Layered composition over the ambient canvas:
 * chip → headline → supporting line → CTAs → trust cues, choreographed with
 * CSS keyframe entrances (`.mkt-enter`, 420ms, 70ms steps) that play with or
 * without JS and always end visible. The product visual (voice note →
 * opportunity) floats as parallax depth layers (±6px, spring, pointer-fine
 * only). Sample data stays tagged "Sample"; nothing pretends to be traction.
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
      className="relative scroll-mt-24 overflow-hidden"
    >
      {/* Atmosphere: masked dot grid + drifting teal/blue glows over the ambient canvas */}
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
      <div
        aria-hidden="true"
        className="animate-nx-drift pointer-events-none absolute -bottom-24 end-[12%] size-80 rounded-full bg-blue/[0.07] blur-3xl"
      />

      <div className="relative mx-auto grid w-full max-w-6xl gap-14 px-4 pt-16 pb-20 sm:px-6 md:grid-cols-[1.02fr_0.98fr] md:items-center md:gap-10 md:pt-24 md:pb-28 lg:gap-16">
        {/* Copy — entrance choreography: chip → headline → line → CTAs → trust */}
        <div className="flex flex-col items-start gap-7">
          <span className="mkt-enter inline-flex h-8 items-center gap-2.5 rounded-full border border-border bg-background/70 px-3.5 backdrop-blur">
            <span aria-hidden="true" className="size-2 rounded-full bg-teal shadow-[0_0_8px_var(--teal)]" />
            <span
              className={cn(
                "text-muted-foreground",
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
              "mkt-enter [animation-delay:70ms] max-w-2xl text-balance font-semibold text-[clamp(2.5rem,5.2vw,4.5rem)]",
              isAr
                ? "font-arabic font-bold leading-[1.2]"
                : "tracking-display leading-[1.04]"
            )}
          >
            {copy.heroTitle[lang]}
          </h1>

          <p
            className={cn(
              "mkt-enter [animation-delay:140ms] max-w-xl text-lg leading-relaxed text-muted-foreground md:text-xl",
              isAr && "font-arabic"
            )}
          >
            {copy.heroSub[lang]}
          </p>

          <div className="mkt-enter [animation-delay:210ms] flex flex-wrap items-center gap-3">
            <Button
              asChild
              className="press h-11 rounded-lg px-5 text-sm font-medium shadow-sm"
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
              className="h-11 rounded-lg border border-border bg-background/60 px-5 text-sm font-medium backdrop-blur hover:bg-muted"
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

          {/* Trust chips — plain human promises, not engineering jargon */}
          <ul className="mkt-enter [animation-delay:280ms] flex flex-wrap items-center gap-2">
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
        </div>

        {/* Visual — floating layered composition with pointer parallax */}
        <div
          className="mkt-enter [animation-delay:350ms] relative mx-auto w-full max-w-[30rem]"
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
              className="h-full w-full rounded-full bg-[radial-gradient(circle_at_60%_30%,var(--teal),transparent_55%)] opacity-20 blur-2xl"
            />
          </ParallaxLayer>

          {/* Floating human-confirmation chip */}
          <ParallaxLayer
            enabled={parallax}
            x={chipX}
            y={chipY}
            className="absolute -top-5 end-6 z-10 hidden sm:block"
          >
            <div className="flex items-center gap-2 rounded-full border border-border bg-card px-3 py-1.5 text-xs font-medium shadow-md">
              <ShieldCheck className="size-3.5 text-teal" aria-hidden="true" />
              <span className={cn(isAr && "font-arabic")}>
                {copy.visConfirmChip[lang]}
              </span>
            </div>
          </ParallaxLayer>

          {/* Step 1 — the WhatsApp voice note arrives */}
          <ParallaxLayer enabled={parallax} x={chatX} y={chatY}>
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
          </ParallaxLayer>

          {/* Connector pulse — the message flows down into the product */}
          <div
            aria-hidden="true"
            className="relative mx-auto h-12 w-px bg-border"
          >
            <span className="animate-nx-ride-y absolute left-1/2 h-1.5 w-1.5 -translate-x-1/2 rounded-full bg-teal shadow-[0_0_10px_var(--teal)]" />
          </div>

          {/* Step 2 — the structured opportunity, with a match */}
          <ParallaxLayer
            enabled={parallax}
            x={oppX}
            y={oppY}
            className="md:ms-10 md:max-w-[94%]"
          >
            <div
              role="img"
              aria-label={`${copy.visOppTitle[lang]}: ${copy.visOppName[lang]} — ${copy.visMatchLine[lang]}`}
              className="rounded-3xl border border-border bg-card p-4 shadow-[0_24px_60px_-24px_var(--foreground-alpha,rgba(0,0,0,0.35))]"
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
              <div className="mt-3 flex items-center justify-between gap-2 rounded-xl border border-teal/30 bg-teal/5 p-3">
                <div className="flex flex-col gap-0.5">
                  <span className="flex items-center gap-2">
                    <span className="tnum text-sm font-semibold text-foreground">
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
          </ParallaxLayer>
        </div>
      </div>
    </section>
  );
}
