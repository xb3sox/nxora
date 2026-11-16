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
  Sparkles,
} from "lucide-react";
import type { LucideIcon } from "lucide-react";
import type { ReactNode } from "react";

import { cn } from "cn";

import { CHANNEL_CHIPS, LEDGER_ROWS, copy } from "./copy";
import type { ChannelChipItem, LedgerRowItem } from "./copy";
import { IllustrativeTag, VoiceNoteBubble } from "./mockups";
import { microClass, useLang } from "./lang";
import { Reveal } from "./reveal";
import { SectionHeading } from "./section-heading";

/**
 * FEATURES BENTO — six tiles on an asymmetric lg:grid-cols-6 grid
 * (spans 4/2 · 2/4 · 3/3). Fully bilingual (EN LTR / AR RTL): every
 * user-facing string comes from ./copy, every layout offset is logical
 * (ms/me/start/end), and every mini-visual is coded HTML/CSS with a
 * bilingual role="img" label. Sample data carries <IllustrativeTag />.
 */
export function FeaturesBento() {
  const { lang, isAr } = useLang();

  return (
    <section aria-labelledby="features-title" className="relative">
      <div className="mx-auto w-full max-w-6xl px-4 py-20 sm:px-6 md:px-8 md:py-28">
        <SectionHeading
          eyebrow={copy.featuresEyebrow[lang]}
          title={copy.featuresTitle[lang]}
          description={copy.featuresDesc[lang]}
          className="pb-12"
        />
        <h2 id="features-title" className="sr-only">
          {copy.navProduct[lang]}
        </h2>

        <div className="grid grid-cols-1 gap-4 lg:grid-cols-6">
          {/* A — It listens where you already talk (span 4) */}
          <Reveal className="lg:col-span-4">
            <BentoTile>
              <div className="flex flex-col gap-5">
                <TileHeader
                  icon={<MessagesSquare aria-hidden="true" />}
                  title={copy.tileCaptureTitle[lang]}
                />
                <p className="max-w-md text-sm leading-relaxed text-muted-foreground">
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

          {/* B — It understands (span 2) */}
          <Reveal delay={0.07} className="lg:col-span-2">
            <BentoTile>
              <div className="flex h-full flex-col gap-5">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <TileHeader
                    icon={<AudioLines aria-hidden="true" />}
                    title={copy.tileUnderstandTitle[lang]}
                  />
                  <IllustrativeTag className="mt-1" />
                </div>
                <p className="text-sm leading-relaxed text-muted-foreground">
                  {copy.tileUnderstandCopy[lang]}
                </p>
                <div className="mt-auto">
                  <VoiceNoteBubble />
                </div>
              </div>
            </BentoTile>
          </Reveal>

          {/* C — It finds the fit (span 2) */}
          <Reveal delay={0.07} className="lg:col-span-2">
            <BentoTile>
              <div className="flex h-full flex-col gap-4">
                <TileHeader
                  icon={<GitMerge aria-hidden="true" />}
                  title={copy.tileMatchTitle[lang]}
                />
                <p className="text-sm leading-relaxed text-muted-foreground">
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
                    <span className="animate-nx-ride-y absolute left-1/2 top-0 h-1.5 w-1.5 -translate-x-1/2 rounded-full bg-teal shadow-[0_0_8px_var(--teal)]" />
                  </div>
                  <MiniPartyCard label={copy.tileMatchSeller[lang]} />
                </div>
                <p className="flex items-start gap-1.5 text-xs leading-relaxed text-muted-foreground">
                  <Sparkles
                    className="mt-0.5 size-3.5 shrink-0 text-teal"
                    aria-hidden="true"
                  />
                  <span className={cn(isAr && "font-arabic")}>
                    {copy.tileMatchWhy[lang]}
                  </span>
                </p>
              </div>
            </BentoTile>
          </Reveal>

          {/* D — Deals stay organized to the end (span 4) */}
          <Reveal delay={0.08} className="lg:col-span-4">
            <BentoTile>
              <div className="flex flex-col gap-5">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <TileHeader
                    icon={<Handshake aria-hidden="true" />}
                    title={copy.tileDealsTitle[lang]}
                  />
                  <IllustrativeTag className="mt-1" />
                </div>
                <p className="max-w-lg text-sm leading-relaxed text-muted-foreground">
                  {copy.tileDealsCopy[lang]}
                </p>
                <div
                  role="img"
                  aria-label={LEDGER_ROWS.map(
                    (row) => `${row.kind[lang]} · ${row.amount[lang]}`
                  ).join(" — ")}
                  className="flex flex-col overflow-hidden rounded-xl border border-border/70 bg-background"
                >
                  {LEDGER_ROWS.map((row) => (
                    <LedgerRow key={row.kind.en} row={row} />
                  ))}
                </div>
              </div>
            </BentoTile>
          </Reveal>

          {/* E — Ask your network anything (span 3) */}
          <Reveal delay={0.08} className="lg:col-span-3">
            <BentoTile>
              <div className="flex h-full flex-col gap-5">
                <TileHeader
                  icon={<MessageCircleQuestion aria-hidden="true" />}
                  title={copy.tileAskTitle[lang]}
                />
                <p className="text-sm leading-relaxed text-muted-foreground">
                  {copy.tileAskCopy[lang]}
                </p>
                <div className="mt-auto flex flex-col gap-2">
                  <div className="max-w-[90%] self-start rounded-2xl rounded-ss-sm border border-border/70 bg-muted/60 px-3.5 py-2.5 text-sm leading-relaxed text-foreground">
                    {copy.tileAskQ[lang]}
                  </div>
                  <div className="flex max-w-[90%] items-start gap-2 self-end rounded-2xl rounded-se-sm border border-teal/30 bg-teal/5 px-3.5 py-2.5 text-sm leading-relaxed text-foreground">
                    <Sparkles
                      className="mt-0.5 size-3.5 shrink-0 text-teal"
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

          {/* F — Built Arabic-first (span 3) */}
          <Reveal delay={0.09} className="lg:col-span-3">
            <BentoTile>
              <div className="flex h-full flex-col gap-5">
                <TileHeader
                  icon={<Languages aria-hidden="true" />}
                  title={copy.tileArabicTitle[lang]}
                />
                <p className="text-sm leading-relaxed text-muted-foreground">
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
                    <span className="font-tnum text-xs font-semibold text-foreground">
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

/** Rounded tile shell with the shared hover lift. */
function BentoTile({ children }: { children: ReactNode }) {
  return (
    <div
      className={cn(
        "h-full rounded-3xl border border-border bg-card p-6",
        "transition-[transform,box-shadow] duration-300 hover:-translate-y-1 hover:shadow-lg"
      )}
    >
      {children}
    </div>
  );
}

/** Icon square + tile title. tracking-tight is English-only (breaks Arabic). */
function TileHeader({ icon, title }: { icon: ReactNode; title: string }) {
  const { isAr } = useLang();
  return (
    <div className="flex items-center gap-3">
      <span className="flex size-9 shrink-0 items-center justify-center rounded-lg border border-border/70 bg-background text-foreground [&_svg]:size-4">
        {icon}
      </span>
      <h3
        className={cn(
          "text-base font-semibold text-foreground",
          !isAr && "tracking-tight"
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

/** Rounded-full channel chip with a teal icon. */
function ChannelChip({ chip }: { chip: ChannelChipItem }) {
  const { lang } = useLang();
  const Icon = CHIP_ICONS[chip.icon];
  return (
    <span className="inline-flex items-center gap-1.5 rounded-full border border-border bg-background px-3 py-1.5 text-xs font-medium text-foreground [&_svg]:size-3.5 [&_svg]:text-teal">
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
      <span aria-hidden="true" className="size-1.5 rounded-full bg-teal/60" />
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
        row.accent && "bg-teal/5"
      )}
    >
      <span className="flex min-w-0 items-center gap-2.5">
        <span
          aria-hidden="true"
          className={cn(
            "size-1.5 shrink-0 rounded-full",
            row.accent ? "bg-teal" : "bg-muted-foreground/50"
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
      <span className="font-tnum text-xs font-semibold text-foreground">
        {row.amount[lang]}
      </span>
    </div>
  );
}
