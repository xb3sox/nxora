"use client";

import {
  AudioLines,
  FileText,
  GitMerge,
  Handshake,
  Languages,
  Mail,
  MessageCircle,
  MessageCircleQuestion,
  MessagesSquare,
  Mic,
  Send,
} from "lucide-react";
import type { LucideIcon } from "lucide-react";
import type { ReactNode } from "react";

import { cn } from "cn";
import { staggerCards } from "@/lib/motion";

import { CHANNEL_CHIPS, LEDGER_ROWS, copy } from "./copy";
import type { ChannelChipItem, LedgerRowItem } from "./copy";
import { IllustrativeTag, VoiceNoteBubble } from "./mockups";
import { microClass, useLang } from "./lang";
import { Reveal } from "./reveal";
import { SectionHeading } from "./section-heading";

/** Brand tint family used for icon tiles. */
type Tint = "teal" | "blue" | "amber" | "neutral";

const ICON_TILE: Record<Tint, string> = {
  teal: "border-emerald-600/30 bg-emerald-600/10 text-emerald-700 dark:text-emerald-400",
  blue: "border-primary/30 bg-primary/10 text-primary",
  amber: "border-amber-500/30 bg-amber-500/10 text-amber-700 dark:text-amber-400",
  neutral: "border-border bg-secondary text-secondary-foreground",
};

const TILE_TINTS: Record<"capture" | "understand" | "match" | "deals" | "ask" | "arabic", Tint> = {
  capture: "teal",
  understand: "blue",
  match: "amber",
  deals: "teal",
  ask: "neutral",
  arabic: "blue",
};

/** Channel tint system — WhatsApp teal, Telegram blue, Voice amber, Documents neutral, Email muted. */
const CHIP_TINTS: Record<ChannelChipItem["icon"], string> = {
  whatsapp: "border-emerald-600/30 bg-emerald-600/5 text-emerald-700 dark:text-emerald-400 [&_svg]:text-emerald-700 dark:text-emerald-400",
  telegram: "border-primary/30 bg-primary/5 text-primary [&_svg]:text-primary",
  voice: "border-amber-500/30 bg-amber-500/5 text-amber-700 dark:text-amber-400 [&_svg]:text-amber-700 dark:text-amber-400",
  docs: "border-border bg-secondary text-secondary-foreground [&_svg]:text-secondary-foreground",
  email: "border-border bg-background text-muted-foreground [&_svg]:text-muted-foreground",
};

/**
 * FEATURES BENTO — six tiles on an asymmetric lg:grid-cols-6 grid
 * (spans 4/2 · 2/4 · 3/3). Every tile: tinted icon tile, hairline, copy and
 * a pure HTML/CSS micro-visual (voice bubble, match connector, ledger rows,
 * Q&A bubbles, native-RTL mini card). Hover: a quiet border tint shift on
 * the tile shell (no glow, no blur). Fully bilingual; every layout
 * offset is logical (ms/me/start/end); sample data carries IllustrativeTag.
 */
export function FeaturesBento() {
  const { lang, isAr } = useLang();

  return (
    <section
      id="features"
      aria-labelledby="features-title"
      className="relative scroll-mt-24"
    >
      <div className="mx-auto w-full max-w-[1280px] px-4 py-16 sm:px-6 md:px-8 md:py-24">
        <SectionHeading
          id="features-title"
          index={1}
          eyebrow={copy.featuresEyebrow[lang]}
          title={copy.featuresTitle[lang]}
          description={copy.featuresDesc[lang]}
          className="pb-12"
        />

        <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
          {/* A — It listens where you already talk (span 5) */}
          <Reveal className="lg:col-span-5" delay={staggerCards(0)}>
            <BentoTile index={1}>
              <div className="flex h-full flex-col gap-5">
                <TileHeader
                  tint={TILE_TINTS.capture}
                  icon={<MessagesSquare aria-hidden="true" />}
                  title={copy.tileCaptureTitle[lang]}
                />
                <p className={cn("max-w-md text-sm leading-relaxed text-muted-foreground", isAr && "font-arabic")}>
                  {copy.tileCaptureCopy[lang]}
                </p>
                <div className="flex flex-wrap gap-2">
                  {CHANNEL_CHIPS.map((chip) => (
                    <ChannelChip key={chip.icon} chip={chip} />
                  ))}
                </div>
              </div>
            </BentoTile>
          </Reveal>

          {/* B — It understands (span 7) */}
          <Reveal className="lg:col-span-7" delay={staggerCards(1)}>
            <BentoTile index={2}>
              <div className="flex h-full flex-col gap-5">
                <TileHeader
                  tint={TILE_TINTS.understand}
                  icon={<AudioLines aria-hidden="true" />}
                  title={copy.tileUnderstandTitle[lang]}
                />
                <p className={cn("text-sm leading-relaxed text-muted-foreground", isAr && "font-arabic")}>
                  {copy.tileUnderstandCopy[lang]}
                </p>
                <div className="mt-auto flex flex-col items-start gap-2">
                  <IllustrativeTag />
                  <VoiceNoteBubble className="w-full max-w-md" />
                </div>
              </div>
            </BentoTile>
          </Reveal>

          {/* C — It finds the fit (span 5) */}
          <Reveal className="lg:col-span-5" delay={staggerCards(2)}>
            <BentoTile index={3}>
              <div className="flex h-full flex-col gap-4">
                <TileHeader
                  tint={TILE_TINTS.match}
                  icon={<GitMerge aria-hidden="true" />}
                  title={copy.tileMatchTitle[lang]}
                />
                <p className={cn("text-sm leading-relaxed text-muted-foreground", isAr && "font-arabic")}>
                  {copy.tileMatchCopy[lang]}
                </p>
                <div
                  role="img"
                  aria-label={`${copy.tileMatchTitle[lang]}: ${copy.tileMatchBuyer[lang]} — ${copy.tileMatchSeller[lang]}`}
                  className="mt-auto flex flex-col items-stretch pt-1"
                >
                  <MiniPartyCard label={copy.tileMatchBuyer[lang]} />
                  {/* Vertical connector with a static teal marker (decorative) */}
                  <div
                    aria-hidden="true"
                    className="relative mx-auto h-8 w-px bg-border"
                  >
                    <span className="absolute left-1/2 top-0 h-1.5 w-1.5 -translate-x-1/2 rounded-full bg-emerald-600" />
                  </div>
                  <MiniPartyCard label={copy.tileMatchSeller[lang]} />
                </div>
                <p
                  className={cn(
                    "text-xs leading-relaxed text-muted-foreground",
                    isAr && "font-arabic"
                  )}
                >
                  {copy.tileMatchWhy[lang]}
                </p>
              </div>
            </BentoTile>
          </Reveal>

          {/* D — Deals stay organized to the end (span 7) */}
          <Reveal className="lg:col-span-7" delay={staggerCards(3)}>
            <BentoTile index={4}>
              <div className="flex flex-col gap-5">
                <TileHeader
                  tint={TILE_TINTS.deals}
                  icon={<Handshake aria-hidden="true" />}
                  title={copy.tileDealsTitle[lang]}
                />
                <p className={cn("max-w-lg text-sm leading-relaxed text-muted-foreground", isAr && "font-arabic")}>
                  {copy.tileDealsCopy[lang]}
                </p>
                <div
                  role="img"
                  aria-label={LEDGER_ROWS.map(
                    (row) => `${row.kind[lang]} · ${row.amount[lang]}`
                  ).join(" — ")}
                  className="mt-auto flex flex-col overflow-hidden rounded-xl border border-border bg-background"
                >
                  {LEDGER_ROWS.map((row) => (
                    <LedgerRow key={row.kind.en} row={row} />
                  ))}
                </div>
                <IllustrativeTag className="self-start" />
              </div>
            </BentoTile>
          </Reveal>

          {/* E — Ask your network anything (span 6) */}
          <Reveal className="lg:col-span-6" delay={staggerCards(4)}>
            <BentoTile index={5}>
              <div className="flex h-full flex-col gap-5">
                <TileHeader
                  tint={TILE_TINTS.ask}
                  icon={<MessageCircleQuestion aria-hidden="true" />}
                  title={copy.tileAskTitle[lang]}
                />
                <p className={cn("text-sm leading-relaxed text-muted-foreground", isAr && "font-arabic")}>
                  {copy.tileAskCopy[lang]}
                </p>
                <div className="mt-auto flex flex-col gap-2">
                  <div
                    className={cn(
                      "max-w-[90%] self-start rounded-2xl rounded-ss-sm border border-border bg-muted/60 px-3.5 py-2.5 text-sm leading-relaxed text-foreground",
                      isAr && "font-arabic"
                    )}
                  >
                    {copy.tileAskQ[lang]}
                  </div>
                  <div className="max-w-[90%] self-end rounded-2xl rounded-se-sm border border-emerald-600/30 bg-emerald-600/5 px-3.5 py-2.5 text-sm leading-relaxed text-foreground">
                    <span className={cn(isAr && "font-arabic")}>
                      {copy.tileAskA[lang]}
                    </span>
                  </div>
                </div>
              </div>
            </BentoTile>
          </Reveal>

          {/* F — Built Arabic-first (span 6) */}
          <Reveal className="lg:col-span-6" delay={staggerCards(5)}>
            <BentoTile index={6}>
              <div className="flex h-full flex-col gap-5">
                <TileHeader
                  tint={TILE_TINTS.arabic}
                  icon={<Languages aria-hidden="true" />}
                  title={copy.tileArabicTitle[lang]}
                />
                <p className={cn("text-sm leading-relaxed text-muted-foreground", isAr && "font-arabic")}>
                  {copy.tileArabicCopy[lang]}
                </p>
                {/* Miniature card follows the interface language (D33 — no
                    Arabic text on the English page); RTL proof lives on the
                    Arabic page. */}
                <div
                  dir={isAr ? "rtl" : "ltr"}
                  lang={isAr ? "ar" : "en"}
                  role="img"
                  aria-label={`${copy.tileArabicCardA[lang]} — ${copy.tileArabicPrivate[lang]} · ${copy.tileArabicCardB[lang]}: 3`}
                  className={cn("mt-auto flex flex-col gap-2 rounded-xl border border-border bg-background p-3 text-start", isAr && "font-arabic")}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-sm font-semibold text-foreground">
                      {copy.tileArabicCardA[lang]}
                    </span>
                    <span className="rounded-full border border-border px-2 py-0.5 text-[10px] font-medium text-muted-foreground">
                      {copy.tileArabicPrivate[lang]}
                    </span>
                  </div>
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs text-muted-foreground">
                      {copy.tileArabicCardB[lang]}
                    </span>
                    <span className="tnum text-xs font-semibold text-foreground">
                      3
                    </span>
                  </div>
                </div>
              </div>
            </BentoTile>
          </Reveal>
        </div>
      </div>
    </section>
  );
}

/** Rounded tile shell: card surface with a quiet accent border tint on hover. */
function BentoTile({
  children,
  index,
}: {
  children: ReactNode;
  index: number;
}) {
  return (
    <div className="group relative h-full overflow-hidden rounded-2xl border border-border bg-card p-5 transition-colors duration-300 group-hover:border-emerald-600/40 sm:p-6">
      <span
        aria-hidden="true"
        className="tnum pointer-events-none absolute end-5 top-5 font-mono text-[11px] font-medium text-muted-foreground/50 transition-colors duration-500 group-hover:text-foreground/40 sm:end-6 sm:top-6"
      >
        {String(index).padStart(2, "0")}
      </span>
      <div className="relative">{children}</div>
    </div>
  );
}

/** Tinted icon square + tile title. tracking-tight is English-only (breaks Arabic). */
function TileHeader({ icon, title, tint }: { icon: ReactNode; title: string; tint: Tint }) {
  const { isAr } = useLang();
  return (
    <div className="flex items-center gap-3">
      <span
        className={cn(
          "flex size-10 shrink-0 items-center justify-center rounded-xl border [&_svg]:size-4.5",
          ICON_TILE[tint]
        )}
      >
        {icon}
      </span>
      <h3
        className={cn(
          "text-base font-semibold text-foreground",
          !isAr && "tracking-tight",
          isAr && "font-arabic"
        )}
      >
        {title}
      </h3>
    </div>
  );
}

const CHIP_ICONS: Record<ChannelChipItem["icon"], LucideIcon> = {
  whatsapp: MessageCircle,
  telegram: Send,
  voice: Mic,
  docs: FileText,
  email: Mail,
};

/** Rounded-full channel chip with the channel tint system. */
function ChannelChip({ chip }: { chip: ChannelChipItem }) {
  const { lang, isAr } = useLang();
  const Icon = CHIP_ICONS[chip.icon];
  return (
    <span
      className={cn(
        "inline-flex items-center gap-1.5 rounded-full border px-3 py-1.5 text-xs font-medium [&_svg]:size-3.5",
        isAr && "font-arabic",
        CHIP_TINTS[chip.icon]
      )}
    >
      <Icon aria-hidden="true" />
      {chip.label[lang]}
    </span>
  );
}

/** One side of the match visual — buyer above, seller below. */
function MiniPartyCard({ label }: { label: string }) {
  const { isAr } = useLang();
  return (
    <div className="flex items-center justify-between gap-2 rounded-xl border border-border bg-background px-3 py-2.5">
      <span
        className={cn("text-xs font-medium text-foreground", isAr && "font-arabic")}
      >
        {label}
      </span>
      <span aria-hidden="true" className="size-1.5 rounded-full bg-emerald-600/60" />
    </div>
  );
}

/** One ledger line: kind · note · amount, teal-tinted when settled. */
function LedgerRow({ row }: { row: LedgerRowItem }) {
  const { lang, isAr } = useLang();
  return (
    <div
      className={cn(
        "flex items-center justify-between gap-3 border-b border-border px-3.5 py-2.5 last:border-b-0",
        row.accent && "bg-emerald-600/5"
      )}
    >
      <span className="flex min-w-0 items-center gap-2.5">
        <span
          aria-hidden="true"
          className={cn(
            "size-1.5 shrink-0 rounded-full",
            row.accent ? "bg-emerald-600" : "bg-muted-foreground/50"
          )}
        />
        <span className={cn(microClass(isAr), "shrink-0")}>
          {row.kind[lang]}
        </span>
        <span
          className={cn(
            "hidden text-[11px] text-muted-foreground sm:inline",
            isAr && "font-arabic"
          )}
        >
          {row.note[lang]}
        </span>
      </span>
      <span className="tnum text-xs font-semibold text-foreground">
        {row.amount[lang]}
      </span>
    </div>
  );
}
