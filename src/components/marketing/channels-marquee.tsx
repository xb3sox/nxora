"use client";

import {
  FileText,
  Image as ImageIcon,
  Link2,
  Mail,
  MessageCircle,
  Mic,
  Send,
  Sparkles,
} from "lucide-react";
import type { LucideIcon } from "lucide-react";

import { cn } from "cn";

import { copy, MARQUEE_ITEMS, type MarqueeItem } from "./copy";
import { microClass, useLang, type Lang } from "./lang";

/** Channel glyphs for the marquee pills — same house mapping as Showcase. */
const MARQUEE_ICONS: Record<MarqueeItem["icon"], LucideIcon> = {
  whatsapp: MessageCircle,
  telegram: Send,
  voice: Mic,
  docs: FileText,
  email: Mail,
  shots: ImageIcon,
  links: Link2,
  more: Sparkles,
};

/* One pill set is ~1.1k px, so each half of the track repeats it this many
   times — the half must stay wider than the widest viewport for a gapless
   loop. Only the very first set is exposed to screen readers; every repeat
   (and the whole duplicated half) is aria-hidden. */
const REPEAT = 4;

/** One set of channel pills — a <ul> so the strip reads as a single list. */
function PillSet({
  lang,
  isAr,
  hidden,
}: {
  lang: Lang;
  isAr: boolean;
  hidden?: boolean;
}) {
  return (
    <ul
      aria-hidden={hidden || undefined}
      className="flex items-center gap-3 pe-3"
    >
      {MARQUEE_ITEMS.map((item) => {
        const Icon = MARQUEE_ICONS[item.icon];
        return (
          <li
            key={item.icon}
            className={cn(
              "flex items-center gap-2 whitespace-nowrap rounded-full border border-border bg-background px-3.5 py-1.5",
              item.accent && "border-emerald-600/30 bg-emerald-600/5"
            )}
          >
            <Icon
              aria-hidden="true"
              className={cn(
                "size-3.5 shrink-0",
                item.accent
                  ? "text-emerald-600 dark:text-emerald-400"
                  : "text-muted-foreground"
              )}
            />
            <span
              className={cn(
                "text-xs font-medium",
                item.accent
                  ? "text-emerald-700 dark:text-emerald-400"
                  : "text-foreground",
                isAr && "font-arabic"
              )}
            >
              {item.label[lang]}
            </span>
          </li>
        );
      })}
    </ul>
  );
}

/**
 * CHANNELS MARQUEE — slim full-bleed strip between the hero and the features
 * bento, whispering the inputs NEXORA listens on. Magic UI Marquee lineage:
 * a flex w-max track holding the pill row twice, translated one half-width
 * per loop by a pure CSS keyframe (see .marquee-track in globals.css) — zero
 * JS per frame. RTL mirrors the keyframes; reduced motion swaps the clip for
 * a hidden-scrollbar horizontal scroll. Hover pauses the drift. The edges
 * dissolve via a symmetric mask (.marquee-fade).
 */
export function ChannelsMarquee() {
  const { lang, isAr } = useLang();

  return (
    <section
      data-marquee
      aria-label={copy.marqueeLabel[lang]}
      className="border-y border-border bg-muted/30"
    >
      <div className="py-6 md:py-8">
        {/* Decorative micro label — quiet, not a heading. */}
        <p className={cn("text-center text-muted-foreground", microClass(isAr))}>
          {copy.marqueeLabel[lang]}
        </p>

        <div className="marquee-viewport marquee-fade group mt-4">
          <div className="marquee-track flex w-max group-hover:[animation-play-state:paused]">
            {/* Half one — the readable set, then hidden repeats. */}
            <div className="flex w-max items-center">
              <PillSet lang={lang} isAr={isAr} />
              {Array.from({ length: REPEAT - 1 }, (_, index) => (
                <PillSet key={index} lang={lang} isAr={isAr} hidden />
              ))}
            </div>
            {/* Half two — the aria-hidden duplicate that closes the loop. */}
            <div aria-hidden="true" className="flex w-max items-center">
              {Array.from({ length: REPEAT }, (_, index) => (
                <PillSet key={index} lang={lang} isAr={isAr} hidden />
              ))}
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
