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

/** Honest channel statuses — chip + dot styling per state (copy stays in copy.ts). */
const STATUS_STYLES: Record<
  IntegrationItem["status"],
  { label: Bi; chip: string; dot: string }
> = {
  ready: {
    label: copy.statusReady,
    chip: "border-teal/35 bg-teal/10 text-foreground",
    dot: "bg-teal",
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
 * CHANNELS (#channels) — the honest channel map. WhatsApp linking is Beta,
 * the official enterprise path is Coming Soon; statuses are stated exactly
 * as they are, with no overclaims. All strings bilingual via ./copy.
 */
export function Integrations() {
  const { lang, isAr } = useLang();

  return (
    <section
      id="channels"
      aria-labelledby="integrations-title"
      className="relative scroll-mt-24"
    >
      <div className="mx-auto w-full max-w-6xl px-4 py-20 sm:px-6 md:px-8 md:py-28">
        <h2 id="integrations-title" className="sr-only">
          {copy.navChannels[lang]}
        </h2>
        <SectionHeading
          eyebrow={copy.channelsEyebrow[lang]}
          title={copy.channelsTitle[lang]}
          description={copy.channelsDesc[lang]}
          className="pb-12"
        />

        <ul className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {INTEGRATIONS.map((item, index) => {
            const Icon = CHANNEL_ICONS[item.icon];
            return (
              <Reveal key={item.name.en} as="li" delay={(index % 3) * 0.07}>
                <div className="flex h-full flex-col gap-4 rounded-2xl border border-border bg-card p-5 transition-[transform,box-shadow] duration-300 hover:-translate-y-1 hover:shadow-lg">
                  <div className="flex items-center justify-between gap-2">
                    <span className="flex size-10 shrink-0 items-center justify-center rounded-xl border border-border/70 bg-background text-foreground [&_svg]:size-4.5">
                      <Icon aria-hidden="true" />
                    </span>
                    <StatusChip status={item.status} />
                  </div>
                  <div className="flex flex-col gap-1.5">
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
