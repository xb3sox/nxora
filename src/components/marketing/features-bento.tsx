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
  ShieldCheck,
  Sparkles,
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

/** Brand tint family used for icon tiles and hover glows. */
type Tint = "teal" | "blue" | "amber" | "violet";

const ICON_TILE: Record<Tint, string> = {
  teal: "border-emerald-600/30 bg-emerald-600/10 text-emerald-700 dark:text-emerald-400",
  blue: "border-primary/30 bg-primary/10 text-primary",
  amber: "border-amber-500/30 bg-amber-500/10 text-amber-700 dark:text-amber-400",
  violet: "border-violet-600/30 bg-violet-600/10 text-violet-700 dark:text-violet-400",
};

const GLOW: Record<Tint, string> = {
  teal: "bg-emerald-600/10",
  blue: "bg-primary/10",
  amber: "bg-amber-500/10",
  violet: "bg-violet-600/10",
};

const TILE_TINTS: Record<"capture" | "understand" | "match" | "deals" | "ask" | "arabic", Tint> = {
  capture: "teal",
  understand: "blue",
  match: "amber",
  deals: "teal",
  ask: "violet",
  arabic: "blue",
};

/** Channel tint system — WhatsApp teal, Telegram blue, Voice amber, Documents violet, Email muted. */
const CHIP_TINTS: Record<ChannelChipItem["icon"], string> = {
  whatsapp: "border-emerald-600/30 bg-emerald-600/5 text-emerald-700 dark:text-emerald-400 [&_svg]:text-emerald-700 dark:text-emerald-400",
  telegram: "border-primary/30 bg-primary/5 text-primary [&_svg]:text-primary",
  voice: "border-amber-500/30 bg-amber-500/5 text-amber-700 dark:text-amber-400 [&_svg]:text-amber-700 dark:text-amber-400",
  docs: "border-violet-600/30 bg-violet-600/5 text-violet-700 dark:text-violet-400 [&_svg]:text-violet-700 dark:text-violet-400",
  email: "border-border bg-background text-muted-foreground [&_svg]:text-muted-foreground",
};

/**
 * FEATURES BENTO — six tiles on an asymmetric lg:grid-cols-6 grid
 * (spans 4/2 · 2/4 · 3/3). Every tile: tinted icon tile, hairline, copy and
 * a pure HTML/CSS micro-visual (voice bubble, match connector, ledger rows,
 * Q&A bubbles, native-RTL mini card). Hover: lift + border brighten + inner
 * glow via the shared surface utilities. Fully bilingual; every layout
 * offset is logical (ms/me/start/end); sample data carries IllustrativeTag.
 */
export function FeaturesBento() {
  const { lang, isAr } = useLang();

  return (
    <section aria-labelledby="features-title" className="relative">
      <div className="mx-auto w-full max-w-6xl px-4 py-16 sm:px-6 md:px-8 md:py-24">
        <SectionHeading
          id="features-title"
          index={1}
          eyebrow={copy.featuresEyebrow[lang]}
          title={copy.featuresTitle[lang]}
          description={copy.featuresDesc[lang]}
          display
          className="pb-14"
        />

        <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
          {/* A — It listens where you already talk (span 5) */}
          <Reveal className="lg:col-span-5" delay={staggerCards(0)}>
            <BentoTile tint={TILE_TINTS.capture} index={1}>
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
                {/* The capture pipeline — the product's actual flow: arrives,
                    understood, confirmed. Icons only, no invented data. */}
                <div
                  aria-hidden="true"
                  className="mt-auto flex items-center gap-3 border-t border-border/70 pt-4 text-muted-foreground/70"
                >
                  <Mic className="size-3.5 shrink-0 text-emerald-700 dark:text-emerald-400" />
                  <span className="hairline flex-1" />
                  <Sparkles className="size-3.5 shrink-0 text-primary" />
                  <span className="hairline flex-1" />
                  <ShieldCheck className="size-3.5 shrink-0 text-emerald-700 dark:text-emerald-400" />
                </div>
              </div>
            </BentoTile>
          </Reveal>

          {/* B — It understands (span 7) */}
          <Reveal className="lg:col-span-7" delay={staggerCards(1)}>
            <BentoTile tint={TILE_TINTS.understand} index={2}>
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
            <BentoTile tint={TILE_TINTS.match} index={3}>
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
                  {/* Vertical connector with a teal pulse riding top→bottom */}
                  <div
                    aria-hidden="true"
                    className="relative mx-auto h-8 w-px bg-border"
                  >
                    <span className=" absolute left-1/2 top-0 h-1.5 w-1.5 -translate-x-1/2 rounded-full bg-emerald-600" />
                  </div>
                  <MiniPartyCard label={copy.tileMatchSeller[lang]} />
                </div>
                <p className="flex items-start gap-1.5 text-xs leading-relaxed text-muted-foreground">
                  <Sparkles
                    className="mt-0.5 size-3.5 shrink-0 text-emerald-700 dark:text-emerald-400"
                    aria-hidden="true"
                  />
                  <span className={cn(isAr && "font-arabic")}>
                    {copy.tileMatchWhy[lang]}
                  </span>
                </p>
              </div>
            </BentoTile>
          </Reveal>

          {/* D — Deals stay organized to the end (span 7) */}
          <Reveal className="lg:col-span-7" delay={staggerCards(3)}>
            <BentoTile tint={TILE_TINTS.deals} index={4}>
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
                  className="mt-auto flex flex-col overflow-hidden rounded-xl border border-border/70 bg-background"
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
            <BentoTile tint={TILE_TINTS.ask} index={5}>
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
                      "max-w-[90%] self-start rounded-2xl rounded-ss-sm border border-border/70 bg-muted/60 px-3.5 py-2.5 text-sm leading-relaxed text-foreground",
                      isAr && "font-arabic"
                    )}
                  >
                    {copy.tileAskQ[lang]}
                  </div>
                  <div className="flex max-w-[90%] items-start gap-2 self-end rounded-2xl rounded-se-sm border border-emerald-600/30 bg-emerald-600/5 px-3.5 py-2.5 text-sm leading-relaxed text-foreground">
                    <Sparkles
                      className="mt-0.5 size-3.5 shrink-0 text-emerald-700 dark:text-emerald-400"
                      aria-hidden="true"
                    />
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
            <BentoTile tint={TILE_TINTS.arabic} index={6}>
              <div className="flex h-full flex-col gap-5">
                <TileHeader
                  tint={TILE_TINTS.arabic}
                  icon={<Languages aria-hidden="true" />}
                  title={copy.tileArabicTitle[lang]}
                />
                <p className={cn("text-sm leading-relaxed text-muted-foreground", isAr && "font-arabic")}>
                  {copy.tileArabicCopy[lang]}
                </p>
                {/* Always-Arabic miniature card — proof of native RTL. Its
                    content intentionally uses the .ar values on either page. */}
                <div
                  dir="rtl"
                  lang="ar"
                  role="img"
                  aria-label={`${copy.tileArabicCardA.ar} — ${copy.tileArabicPrivate.ar} · ${copy.tileArabicCardB.ar}: 3`}
                  className="mt-auto flex flex-col gap-2 rounded-xl border border-border/70 bg-background p-3 text-start font-arabic"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-sm font-semibold text-foreground">
                      {copy.tileArabicCardA.ar}
                    </span>
                    <span className="rounded-full border border-border px-2 py-0.5 text-[10px] font-medium text-muted-foreground">
                      {copy.tileArabicPrivate.ar}
                    </span>
                  </div>
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs text-muted-foreground">
                      {copy.tileArabicCardB.ar}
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

/** Rounded tile shell: shared surface utilities + tinted hover inner glow. */
function BentoTile({
  children,
  tint,
  index,
}: {
  children: ReactNode;
  tint: Tint;
  index: number;
}) {
  return (
    <div className="group relative h-full overflow-hidden rounded-3xl bg-card p-6 sm:p-7">
      <div
        aria-hidden="true"
        className={cn(
          "pointer-events-none absolute -top-20 start-1/2 h-40 w-72 -translate-x-1/2 rounded-full opacity-0 blur-3xl transition-opacity duration-500 group-hover:opacity-100",
          GLOW[tint]
        )}
      />
      <span
        aria-hidden="true"
        className="tnum pointer-events-none absolute end-6 top-6 font-mono text-[11px] font-medium text-muted-foreground/50 transition-colors duration-500 group-hover:text-foreground/40 sm:end-7 sm:top-7"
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
          "flex size-9 shrink-0 items-center justify-center rounded-lg border [&_svg]:size-4",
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
    <div className="flex items-center justify-between gap-2 rounded-xl border border-border/70 bg-background px-3 py-2.5">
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
        "flex items-center justify-between gap-3 border-b border-border/60 px-3.5 py-2.5 last:border-b-0",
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
