"use client";

import {
  ArrowUpRight,
  Cloud,
  FileText,
  Mail,
  MessageCircle,
  Mic,
  Send,
  ShieldCheck,
} from "lucide-react";
import type { LucideIcon } from "lucide-react";

import { cn } from "cn";
import { staggerCards } from "@/lib/motion";

import { copy, INTEGRATIONS, type Bi, type IntegrationItem } from "./copy";
import { microClass, useLang } from "./lang";
import { ConfirmedChip, IllustrativeTag, VoiceNoteBubble } from "./mockups";
import { Reveal } from "./reveal";
import { SectionHeading } from "./section-heading";

/** Channel glyphs — folded in from the retired standalone Integrations section. */
const CHANNEL_ICONS: Record<IntegrationItem["icon"], LucideIcon> = {
  whatsapp: MessageCircle,
  telegram: Send,
  voice: Mic,
  docs: FileText,
  email: Mail,
  cloud: Cloud,
};

/**
 * Channel tint system — WhatsApp teal, Telegram blue, Voice amber,
 * Documents neutral, Email/Cloud muted. Tiles are static: a tinted
 * square, no float or animation.
 */
const CHANNEL_TINTS: Record<IntegrationItem["icon"], string> = {
  whatsapp: "border-emerald-600/30 bg-emerald-600/10 text-emerald-700 dark:text-emerald-400",
  telegram: "border-primary/30 bg-primary/10 text-primary",
  voice: "border-amber-500/30 bg-amber-500/10 text-amber-700 dark:text-amber-400",
  docs: "border-border bg-secondary text-secondary-foreground",
  email: "border-border bg-background text-muted-foreground",
  cloud: "border-border bg-background text-muted-foreground",
};

/** Honest channel statuses — chip + dot styling per state (copy stays in copy.ts). */
const STATUS_STYLES: Record<
  IntegrationItem["status"],
  { label: Bi; chip: string; dot: string }
> = {
  ready: {
    label: copy.statusReady,
    chip: "border-emerald-600/35 bg-emerald-600/10 text-foreground",
    dot: "bg-emerald-600",
  },
  beta: {
    label: copy.statusBeta,
    chip: "border-border bg-muted text-muted-foreground",
    dot: "bg-muted-foreground",
  },
  soon: {
    label: copy.statusSoon,
    chip: "border-border bg-muted text-muted-foreground",
    dot: "bg-muted-foreground/40",
  },
};

function StatusChip({ status }: { status: IntegrationItem["status"] }) {
  const { lang, isAr } = useLang();
  const meta = STATUS_STYLES[status];
  return (
    <span
      className={cn(
        "inline-flex items-center gap-1.5 whitespace-nowrap rounded-full border px-2.5 py-0.5 text-[10px] font-medium",
        isAr && "font-arabic",
        meta.chip
      )}
    >
      <span aria-hidden="true" className={cn("size-1.5 rounded-full", meta.dot)} />
      {meta.label[lang]}
    </span>
  );
}

/**
 * PRODUCT SHOWCASE — compact journey strip, merged with the former
 * Integrations section (both pitched channels; one section is enough).
 * The transformation demo leads — what arrives / what you get / you
 * confirm first — and the channel identity closes it as the "inputs"
 * framing: a compact #channels strip of everything NEXORA listens on,
 * with statuses stated exactly as they are. Every string is bilingual
 * via ./copy; sample data is tagged (IllustrativeTag).
 */
export function Showcase() {
  const { lang, isAr } = useLang();

  return (
    <section
      id="showcase"
      aria-labelledby="showcase-title"
      className="relative scroll-mt-24"
    >
      <div className="mx-auto w-full max-w-[1280px] px-4 py-16 sm:px-6 md:px-8 md:py-24">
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
            <div className="flex h-full flex-col gap-3 rounded-2xl bg-card p-5 sm:p-6">
              <div className="flex items-center justify-between gap-2">
                <h3 className={cn("text-sm font-semibold text-foreground", isAr && "font-arabic")}>
                  {copy.showcaseCardATitle[lang]}
                </h3>
                <IllustrativeTag />
              </div>
              <p className={cn("text-sm leading-relaxed text-muted-foreground", isAr && "font-arabic")}>
                {copy.showcaseCardADesc[lang]}
              </p>
              <div
                role="img"
                aria-label={`${copy.visChatGroup[lang]} · ${copy.visVoiceLabel[lang]} ${copy.visVoiceTime[lang]} — ${copy.aiUnderstood[lang]}`}
                className="mt-auto flex flex-col gap-3 rounded-2xl border border-border bg-background p-3.5"
              >
                <div className="flex items-center gap-2">
                  <span
                    aria-hidden="true"
                    className="flex size-7 items-center justify-center rounded-full border border-border bg-background font-arabic text-[11px] font-semibold text-muted-foreground"
                  >
                    {isAr ? "س" : "P"}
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

          {/* Flow conduit: dashed hairline with a static teal marker —
              vertical on mobile, inline (logical) on desktop. No animation;
              the hairline itself is direction-neutral. */}
          <li
            aria-hidden="true"
            className="relative flex items-center justify-center md:flex-col"
          >
            <div className="relative h-10 border-s border-dashed border-foreground/25 md:h-14">
              <span className="absolute left-1/2 h-1.5 w-1.5 -translate-x-1/2 rounded-full bg-emerald-600" />
            </div>
          </li>

          {/* (b) What you get — the opportunity card */}
          <Reveal as="li" delay={staggerCards(1)}>
            <div className="flex h-full flex-col gap-3 rounded-2xl bg-card p-5 sm:p-6">
              <div className="flex items-center justify-between gap-2">
                <h3 className={cn("text-sm font-semibold text-foreground", isAr && "font-arabic")}>
                  {copy.showcaseCardBTitle[lang]}
                </h3>
                <IllustrativeTag />
              </div>
              <p className={cn("text-sm leading-relaxed text-muted-foreground", isAr && "font-arabic")}>
                {copy.showcaseCardBDesc[lang]}
              </p>
              <div
                role="img"
                aria-label={`${copy.visOppName[lang]} — ${copy.visBudget[lang]} ${copy.visBudgetValue[lang]}, ${copy.visTiming[lang]} ${copy.visTimingValue[lang]} · ${copy.visMatchLine[lang]}`}
                className="mt-auto flex flex-col gap-3"
              >
                <div className="rounded-2xl border border-border bg-background p-3.5">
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
                <div className="flex items-center justify-between gap-2 rounded-2xl border border-emerald-600/30 bg-emerald-600/5 p-3">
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
                  <ArrowUpRight className="size-4 shrink-0 text-emerald-700 dark:text-emerald-400" aria-hidden="true" />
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
            <ShieldCheck className="size-3.5 shrink-0 text-emerald-700 dark:text-emerald-400" aria-hidden="true" />
            <span>{copy.showcaseNote[lang]}</span>
          </p>
        </Reveal>

        {/* Channel inputs strip — the standalone Integrations section folded
            in. The demo above shows one input (a voice note); this compact
            #channels strip is the honest map of everything NEXORA listens on,
            statuses stated exactly as they are (Beta / Ready / Coming soon).
            The nav + footer "Channels" links anchor here. Channel one-liners
            ride along as native title tooltips. */}
        <Reveal delay={staggerCards(3)}>
          <div
            id="channels"
            aria-labelledby="channels-strip-title"
            className="mt-12 scroll-mt-24 rounded-2xl border border-border bg-card p-5 sm:p-6"
          >
            <div className="flex flex-wrap items-baseline justify-between gap-x-6 gap-y-1">
              <h3
                id="channels-strip-title"
                className={cn("text-sm font-semibold text-foreground", isAr && "font-arabic")}
              >
                {copy.channelsTitle[lang]}
              </h3>
              <p
                className={cn(
                  "text-xs leading-relaxed text-muted-foreground",
                  isAr && "font-arabic"
                )}
              >
                {copy.channelsDesc[lang]}
              </p>
            </div>
            <ul className="mt-5 grid grid-cols-2 gap-2.5 sm:grid-cols-3">
              {INTEGRATIONS.map((item) => {
                const Icon = CHANNEL_ICONS[item.icon];
                const tint = CHANNEL_TINTS[item.icon];
                return (
                  <li
                    key={item.name.en}
                    title={item.line[lang]}
                    className="flex items-center gap-2.5 rounded-xl border border-border bg-background px-3 py-2.5"
                  >
                    <span
                      aria-hidden="true"
                      className={cn(
                        "flex size-8 shrink-0 items-center justify-center rounded-lg border [&_svg]:size-4",
                        tint
                      )}
                    >
                      <Icon />
                    </span>
                    <span className="flex min-w-0 flex-col items-start gap-1">
                      <span
                        className={cn(
                          "text-xs font-medium leading-snug text-foreground",
                          isAr && "font-arabic"
                        )}
                      >
                        {item.name[lang]}
                      </span>
                      <StatusChip status={item.status} />
                    </span>
                  </li>
                );
              })}
            </ul>
          </div>
        </Reveal>
      </div>
    </section>
  );
}
