"use client";

import {
  Cloud,
  FileText,
  Mail,
  MessageCircle,
  Mic,
  Send,
} from "lucide-react";
import type { LucideIcon } from "lucide-react";

import { cn } from "cn";
import { staggerCards } from "@/lib/motion";

import { copy, INTEGRATIONS, type Bi, type IntegrationItem } from "./copy";
import { useLang } from "./lang";
import { Reveal } from "./reveal";
import { SectionHeading } from "./section-heading";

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
 * Documents violet, Email/Cloud muted. Icon tiles float gently (4px,
 * staggered); reduced-motion turns the float off entirely.
 */
const CHANNEL_TINTS: Record<IntegrationItem["icon"], { tile: string; glow: string }> = {
  whatsapp: { tile: "border-emerald-600/30 bg-emerald-600/10 text-emerald-700 dark:text-emerald-400", glow: "bg-emerald-600/10" },
  telegram: { tile: "border-primary/30 bg-primary/10 text-primary", glow: "bg-primary/10" },
  voice: { tile: "border-amber-500/30 bg-amber-500/10 text-amber-700 dark:text-amber-400", glow: "bg-amber-500/10" },
  docs: { tile: "border-violet-600/30 bg-violet-600/10 text-violet-700 dark:text-violet-400", glow: "bg-violet-600/10" },
  email: { tile: "border-border/70 bg-background text-muted-foreground", glow: "bg-foreground/5" },
  cloud: { tile: "border-border/70 bg-background text-muted-foreground", glow: "bg-foreground/5" },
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
 * CHANNELS (#channels) — the honest channel map as refined tiles. WhatsApp
 * linking is Beta, the official enterprise path is Coming Soon; statuses are
 * stated exactly as they are, with no overclaims. All strings bilingual.
 */
export function Integrations() {
  const { lang, isAr } = useLang();

  return (
    <section
      id="channels"
      aria-labelledby="integrations-title"
      className="relative scroll-mt-24"
    >
      <div className="mx-auto w-full max-w-6xl px-4 py-16 sm:px-6 md:px-8 md:py-24">
        <SectionHeading
          id="integrations-title"
          index={4}
          eyebrow={copy.channelsEyebrow[lang]}
          title={copy.channelsTitle[lang]}
          description={copy.channelsDesc[lang]}
          className="pb-12"
        />

        <ul className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {INTEGRATIONS.map((item, index) => {
            const Icon = CHANNEL_ICONS[item.icon];
            const tint = CHANNEL_TINTS[item.icon];
            return (
              <Reveal key={item.name.en} as="li" delay={staggerCards(index % 3)}>
                <div className="group relative flex h-full flex-col gap-4 overflow-hidden rounded-2xl bg-card p-5">
                  <div
                    aria-hidden="true"
                    className={cn(
                      "pointer-events-none absolute -top-16 start-1/2 h-32 w-56 -translate-x-1/2 rounded-full opacity-0 blur-2xl transition-opacity duration-500 group-hover:opacity-100",
                      tint.glow
                    )}
                  />
                  <div className="relative flex items-center justify-between gap-2">
                    <span
                      className={cn(
                        " flex size-10 shrink-0 items-center justify-center rounded-xl border [&_svg]:size-4.5",
                        tint.tile
                      )}
                      style={{ animationDelay: `${(index % 3) * 0.45}s` }}
                    >
                      <Icon aria-hidden="true" />
                    </span>
                    <StatusChip status={item.status} />
                  </div>
                  <div className="relative flex flex-col gap-1.5">
                    <h3
                      className={cn("text-sm font-semibold text-foreground", isAr && "font-arabic")}
                    >
                      {item.name[lang]}
                    </h3>
                    <p
                      className={cn(
                        "text-[13px] leading-relaxed text-muted-foreground",
                        isAr && "font-arabic"
                      )}
                    >
                      {item.line[lang]}
                    </p>
                  </div>
                </div>
              </Reveal>
            );
          })}
        </ul>
      </div>
    </section>
  );
}
