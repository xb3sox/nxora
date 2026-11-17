"use client";

import { ArrowUpRight, ShieldCheck } from "lucide-react";

import { cn } from "cn";
import { staggerCards } from "@/lib/motion";

import { copy } from "./copy";
import { microClass, useLang } from "./lang";
import { ConfirmedChip, IllustrativeTag, VoiceNoteBubble } from "./mockups";
import { Reveal } from "./reveal";
import { SectionHeading } from "./section-heading";

/**
 * PRODUCT SHOWCASE — compact journey strip. The full two-card mockup lived
 * in the hero composition; this section keeps its distinct message (what
 * arrives / what you get / you confirm first) as a tighter three-stop strip:
 * voice note → opportunity, with the confirm-first note underneath. Every
 * string is bilingual via ./copy; sample data is tagged (IllustrativeTag).
 */
export function Showcase() {
  const { lang, isAr } = useLang();

  return (
    <section aria-labelledby="showcase-title" className="relative">
      {/* Soft teal glow behind the strip (decorative, symmetric) */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-x-0 top-1/4 -z-10 h-96 bg-[radial-gradient(ellipse_50%_50%_at_50%_50%,var(--teal),transparent)] opacity-[0.06]"
      />
      <div className="mx-auto w-full max-w-6xl px-4 py-16 sm:px-6 md:px-8 md:py-24">
        <SectionHeading
          id="showcase-title"
          index={3}
          eyebrow={copy.showcaseEyebrow[lang]}
          title={copy.showcaseTitle[lang]}
          description={copy.showcaseDesc[lang]}
          className="pb-12"
        />

        <ol className="grid grid-cols-1 items-stretch gap-4 md:grid-cols-[1fr_auto_1fr] md:gap-6">
          {/* (a) What arrives — the voice note, kept as sent */}
          <Reveal as="li" delay={staggerCards(0)}>
            <div className="group surface-card surface-card-hover flex h-full flex-col gap-3 rounded-3xl bg-card p-5">
              <div className="flex items-center justify-between gap-2">
                <h3 className={cn("text-sm font-semibold text-foreground", isAr && "font-arabic")}>
                  {copy.showcaseCardATitle[lang]}
                </h3>
                <IllustrativeTag />
              </div>
              <p className={cn("text-[13px] leading-relaxed text-muted-foreground", isAr && "font-arabic")}>
                {copy.showcaseCardADesc[lang]}
              </p>
              <div
                role="img"
                aria-label={`${copy.visChatGroup[lang]} · ${copy.visVoiceLabel[lang]} ${copy.visVoiceTime[lang]} — ${copy.aiUnderstood[lang]}`}
                className="mt-auto flex flex-col gap-3 rounded-2xl border border-border/70 bg-background p-3.5"
              >
                <div className="flex items-center gap-2">
                  <span
                    aria-hidden="true"
                    className="flex size-7 items-center justify-center rounded-full border border-border bg-background font-arabic text-[11px] font-semibold text-muted-foreground"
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
          </Reveal>

          {/* Flow conduit: dashed hairline with a teal pulse riding through —
              vertical on mobile, inline (logical) on desktop. Directional
              pulse is top→bottom in both axes; the hairline itself is
              direction-neutral. */}
          <li
            aria-hidden="true"
            className="relative flex items-center justify-center md:flex-col"
          >
            <div className="relative h-10 border-s border-dashed border-foreground/25 md:h-14">
              <span className="animate-nx-ride-y absolute left-1/2 h-1.5 w-1.5 -translate-x-1/2 rounded-full bg-teal shadow-[0_0_8px_var(--teal)]" />
            </div>
          </li>

          {/* (b) What you get — the opportunity card */}
          <Reveal as="li" delay={staggerCards(1)}>
            <div className="group surface-card surface-card-hover flex h-full flex-col gap-3 rounded-3xl bg-card p-5">
              <div className="flex items-center justify-between gap-2">
                <h3 className={cn("text-sm font-semibold text-foreground", isAr && "font-arabic")}>
                  {copy.showcaseCardBTitle[lang]}
                </h3>
                <IllustrativeTag />
              </div>
              <p className={cn("text-[13px] leading-relaxed text-muted-foreground", isAr && "font-arabic")}>
                {copy.showcaseCardBDesc[lang]}
              </p>
              <div
                role="img"
                aria-label={`${copy.visOppName[lang]} — ${copy.visBudget[lang]} ${copy.visBudgetValue[lang]}, ${copy.visTiming[lang]} ${copy.visTimingValue[lang]} · ${copy.visMatchLine[lang]}`}
                className="mt-auto flex flex-col gap-3"
              >
                <div className="rounded-2xl border border-border/70 bg-background p-3.5">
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
                      <dd className="tnum text-sm font-semibold text-foreground">
                        {copy.visBudgetValue[lang]}
                      </dd>
                    </div>
                    <div className="flex flex-col gap-0.5">
                      <dt className={cn(microClass(isAr), "text-muted-foreground")}>
                        {copy.visTiming[lang]}
                      </dt>
                      <dd className="tnum text-sm font-semibold text-foreground">
                        {copy.visTimingValue[lang]}
                      </dd>
                    </div>
                  </dl>
                </div>
                <div className="flex items-center justify-between gap-2 rounded-2xl border border-teal/30 bg-teal/5 p-3">
                  <div className="flex flex-col gap-0.5">
                    <span className="flex flex-wrap items-baseline gap-x-2">
                      <span className="tnum text-sm font-semibold text-foreground">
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
            </div>
          </Reveal>
        </ol>

        <Reveal delay={staggerCards(2)}>
          <p
            className={cn(
              "mx-auto mt-8 flex max-w-xl items-center justify-center gap-2 text-center text-xs leading-relaxed text-muted-foreground",
              isAr && "font-arabic"
            )}
          >
            <ShieldCheck className="size-3.5 shrink-0 text-teal" aria-hidden="true" />
            <span>{copy.showcaseNote[lang]}</span>
          </p>
        </Reveal>
      </div>
    </section>
  );
}
