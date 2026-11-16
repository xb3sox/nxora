"use client";

import {
  FileText,
  FileSearch,
  Handshake,
  Languages,
  MessageCircle,
  MessageSquare,
  Mic,
  Send,
  ShieldCheck,
  Sparkles,
  Webhook,
} from "lucide-react";

import { Badge } from "@/components/ui/badge";
import { cn } from "cn";

import { Reveal } from "./reveal";
import { SectionHeading } from "./section-heading";
import { EvidenceChip, IllustrativeTag } from "./mockups";

/**
 * BENTO FEATURES (#product continuation) — six tiles on an asymmetric
 * lg:grid-cols-6 grid (spans 4/2 · 2/4 · 3/3). Large tiles carry miniature
 * product mockups; small tiles carry icon + copy. All sample data is
 * labeled Illustrative; every claim traces to UX-RESEARCH.md §2.
 */
export function FeaturesBento() {
  return (
    <section aria-labelledby="features-title" className="relative">
      <div className="mx-auto w-full max-w-6xl px-4 py-20 sm:px-6 md:px-8 md:py-28">
        <SectionHeading
          eyebrow="Product"
          title="From any channel to a verified deal."
          description="Six capabilities make up the NEXORA pipeline — capture, extract, evidence, match, settle and verify. Each one is built and running today."
          className="pb-12"
        />
        <h2 id="features-title" className="sr-only">
          Product features
        </h2>

        <div className="grid grid-cols-1 gap-4 lg:grid-cols-6">
          {/* a — Universal capture (span 4) */}
          <Reveal className="lg:col-span-4">
            <BentoTile>
              <div className="flex flex-col gap-5">
                <TileHeader
                  icon={<MessageSquare aria-hidden="true" />}
                  title="Universal capture"
                />
                <p className="max-w-md text-sm leading-relaxed text-muted-foreground">
                  One token-secured webhook captures WhatsApp forwards, Telegram
                  bot messages, voice notes and PDF/DOCX documents — idempotent
                  by design, so a replay never duplicates an item.
                </p>
                <div className="flex flex-wrap gap-2">
                  <ChannelChip icon={<MessageCircle aria-hidden="true" />} label="WhatsApp" />
                  <ChannelChip icon={<Send aria-hidden="true" />} label="Telegram" />
                  <ChannelChip icon={<Mic aria-hidden="true" />} label="Voice notes" />
                  <ChannelChip icon={<FileText aria-hidden="true" />} label="PDF / DOCX" />
                  <ChannelChip icon={<Webhook aria-hidden="true" />} label="API webhook" />
                </div>
              </div>
            </BentoTile>
          </Reveal>

          {/* b — AI extraction with evidence (span 2) */}
          <Reveal delay={0.08} className="lg:col-span-2">
            <BentoTile>
              <div className="flex h-full flex-col gap-5">
                <TileHeader
                  icon={<FileSearch aria-hidden="true" />}
                  title="AI extraction with evidence"
                />
                <p className="text-sm leading-relaxed text-muted-foreground">
                  Every claim becomes evidence — UNVERIFIED by default, with an
                  informational confidence score and a link back to its source.
                </p>
                <div className="mt-auto flex flex-col gap-2">
                  <EvidenceChip score={87} />
                  <EvidenceChip label="VERIFIED" verified />
                </div>
              </div>
            </BentoTile>
          </Reveal>

          {/* c — Matching engine (span 2) */}
          <Reveal className="lg:col-span-2">
            <BentoTile>
              <div className="flex h-full flex-col gap-4">
                <TileHeader
                  icon={<Sparkles aria-hidden="true" />}
                  title="Matching engine"
                />
                <p className="text-sm leading-relaxed text-muted-foreground">
                  Deterministic scoring across seven weighted criteria. Missing
                  information surfaces as &ldquo;missing&rdquo; — never invented.
                </p>
                <div className="relative mt-auto flex flex-col items-stretch gap-0 pt-1">
                  <MiniOpportunityCard label="BUYER" place="Riyadh" />
                  <div className="relative mx-auto h-10 w-px bg-border">
                    <span
                      aria-hidden="true"
                      className="animate-nx-ride-y absolute left-1/2 h-1.5 w-1.5 -translate-x-1/2 rounded-full bg-teal shadow-[0_0_8px_var(--teal)]"
                    />
                  </div>
                  <MiniOpportunityCard label="SELLER" place="Jeddah" />
                  <span className="absolute -top-1 right-0 rounded-full border border-teal/40 bg-teal/10 px-2 py-0.5 font-mono text-[10px] font-semibold tabular-nums text-foreground">
                    Score 92
                  </span>
                </div>
              </div>
            </BentoTile>
          </Reveal>

          {/* d — Deal room & commission ledger (span 4) */}
          <Reveal delay={0.08} className="lg:col-span-4">
            <BentoTile>
              <div className="flex flex-col gap-5">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <TileHeader
                    icon={<Handshake aria-hidden="true" />}
                    title="Deal room & commission ledger"
                  />
                  <IllustrativeTag className="mt-1" />
                </div>
                <p className="max-w-lg text-sm leading-relaxed text-muted-foreground">
                  Participants with roles and agreed percentages, then an
                  append-only ledger: entries are never updated and never
                  deleted through the API. Commissions, remembered.
                </p>
                <div
                  role="img"
                  aria-label="Miniature commission ledger with three entries"
                  className="flex flex-col overflow-hidden rounded-xl border border-border/70 bg-background"
                >
                  <LedgerRow
                    kind="EXPECTED"
                    amount="SAR 48,000"
                    note="Intro fee · agreement ACTIVE"
                  />
                  <LedgerRow
                    kind="EARNED"
                    amount="SAR 48,000"
                    note="Milestone reached"
                  />
                  <LedgerRow
                    kind="PAYMENT"
                    amount="SAR 16,000"
                    note="First settlement"
                    accent
                  />
                </div>
              </div>
            </BentoTile>
          </Reveal>

          {/* e — Mission Control (span 3) */}
          <Reveal className="lg:col-span-3">
            <BentoTile>
              <div className="flex h-full flex-col gap-5">
                <TileHeader
                  icon={<ShieldCheck aria-hidden="true" />}
                  title="Mission Control"
                />
                <p className="text-sm leading-relaxed text-muted-foreground">
                  Independent machine-run verification, release gates and
                  blockers surfaced in the open. The building agent never
                  vouches for its own work.
                </p>
                <div className="mt-auto flex flex-wrap gap-2">
                  <GateChip label="10 mandatory gates" />
                  <GateChip label="Human approval locked" />
                  <GateChip label="Blockers surfaced" />
                </div>
              </div>
            </BentoTile>
          </Reveal>

          {/* f — Arabic-first RTL (span 3) */}
          <Reveal delay={0.08} className="lg:col-span-3">
            <BentoTile>
              <div className="flex h-full flex-col gap-5">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <TileHeader
                    icon={<Languages aria-hidden="true" />}
                    title="Arabic-first RTL"
                  />
                  <Badge
                    variant="outline"
                    className="h-6 rounded-full border-border px-2.5 font-mono text-[9px] tracking-[0.12em] text-muted-foreground"
                  >
                    IBM Plex Sans Arabic
                  </Badge>
                </div>
                <p className="text-sm leading-relaxed text-muted-foreground">
                  Not a translation layer: one bilingual dictionary, native
                  right-to-left layout and Arabic typography throughout.
                </p>
                <div
                  dir="rtl"
                  lang="ar"
                  role="img"
                  aria-label="Miniature right-to-left card in Arabic"
                  className="mt-auto flex flex-col gap-2 rounded-xl border border-border/70 bg-background p-3 text-right"
                >
                  <div className="flex items-center justify-between">
                    <span className="font-arabic text-sm font-semibold text-foreground">
                      غرفة الصفقات
                    </span>
                    <span className="rounded-full border border-border px-2 py-0.5 font-arabic text-[10px] text-muted-foreground">
                      خاص
                    </span>
                  </div>
                  <div className="flex items-center justify-between">
                    <span className="font-arabic text-xs text-muted-foreground">
                      فرص مفتوحة
                    </span>
                    <span className="font-mono text-xs font-semibold tabular-nums text-foreground">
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

function BentoTile({ children }: { children: React.ReactNode }) {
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

function TileHeader({ icon, title }: { icon: React.ReactNode; title: string }) {
  return (
    <div className="flex items-center gap-3">
      <span className="flex size-9 items-center justify-center rounded-lg border border-border/70 bg-background text-foreground [&_svg]:size-4">
        {icon}
      </span>
      <h3 className="text-base font-semibold tracking-tight text-foreground">
        {title}
      </h3>
    </div>
  );
}

function ChannelChip({ icon, label }: { icon: React.ReactNode; label: string }) {
  return (
    <span className="inline-flex items-center gap-1.5 rounded-full border border-border bg-background px-3 py-1.5 text-xs font-medium text-foreground [&_svg]:size-3.5 [&_svg]:text-teal">
      {icon}
      {label}
    </span>
  );
}

function MiniOpportunityCard({ label, place }: { label: string; place: string }) {
  return (
    <div className="flex items-center justify-between gap-2 rounded-xl border border-border/70 bg-background px-3 py-2.5">
      <span className="flex flex-col">
        <span className="font-mono text-[10px] tracking-[0.14em] text-muted-foreground">
          {label}
        </span>
        <span className="text-xs font-medium text-foreground">{place}</span>
      </span>
      <span className="font-mono text-[10px] text-muted-foreground">SAR · 2026</span>
    </div>
  );
}

function LedgerRow({
  kind,
  amount,
  note,
  accent = false,
}: {
  kind: string;
  amount: string;
  note: string;
  accent?: boolean;
}) {
  return (
    <div className="flex items-center justify-between gap-3 border-b border-border/60 px-3.5 py-2.5 last:border-b-0">
      <span className="flex items-center gap-2.5">
        <span
          className={cn(
            "size-1.5 rounded-full",
            accent ? "bg-teal" : "bg-muted-foreground/50"
          )}
          aria-hidden="true"
        />
        <span className="font-mono text-[11px] font-medium tracking-wider text-foreground">
          {kind}
        </span>
        <span className="hidden text-[11px] text-muted-foreground sm:inline">
          {note}
        </span>
      </span>
      <span className="font-mono text-xs font-semibold tabular-nums text-foreground">
        {amount}
      </span>
    </div>
  );
}

function GateChip({ label }: { label: string }) {
  return (
    <span className="inline-flex items-center gap-1.5 rounded-full border border-border bg-background px-2.5 py-1 font-mono text-[10px] tracking-[0.1em] text-muted-foreground uppercase">
      <span aria-hidden="true" className="size-1 rounded-full bg-teal" />
      {label}
    </span>
  );
}
