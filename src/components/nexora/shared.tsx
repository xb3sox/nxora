"use client";

import * as React from "react";
import { motion } from "framer-motion";
import { Avatar, AvatarFallback } from "@/components/ui/avatar";
import { Badge } from "@/components/ui/badge";
import { cn } from "@/lib/utils";
import { formatMoney } from "@/lib/money";
import { useNexora } from "@/lib/store";
import { SPRINGS, useMotionSafe } from "@/lib/motion";
import { CountUp, ProgressRing, Shimmer } from "./motion-primitives";
import { AlertTriangle, Inbox as InboxIcon, Loader2, RotateCcw } from "lucide-react";
import { Button } from "@/components/ui/button";

/* ---------- Money (tabular numerals, hierarchical currency styling) ---------- */
export function Money({ cents, currency, className }: { cents: number; currency?: string; className?: string }) {
  const text = formatMoney(cents, currency).trim();
  // Split the leading currency symbol from the amount (digit-aware, Arabic-Indic safe).
  const match = /^(\P{Nd}+)([\s\S]*)$/u.exec(text);
  if (!match) {
    return <span className={cn("tnum", className)}>{text}</span>;
  }
  const symbol = match[1].trim();
  const amount = match[2].trim();
  return (
    <span className={cn("tnum inline-flex items-baseline gap-1", className)}>
      <span className="text-[0.82em] font-medium text-muted-foreground">{symbol}</span>
      <span className="font-semibold tracking-tight">{amount}</span>
    </span>
  );
}

/* ---------- Avatar with deterministic hue, soft gradient + hairline ---------- */
export function UserAvatar({ name, hue = 220, size = 28 }: { name: string; hue?: number; size?: number }) {
  const initials = name
    .split(" ")
    .map((p) => p[0])
    .slice(0, 2)
    .join("")
    .toUpperCase();
  return (
    <Avatar style={{ width: size, height: size }} className="shrink-0 ring-1 ring-foreground/10">
      <AvatarFallback
        style={{
          background: `linear-gradient(140deg, hsl(${hue} 62% 50%) 0%, hsl(${(hue + 26) % 360} 56% 38%) 100%)`,
          color: "white",
          fontSize: size * 0.38,
          boxShadow: "inset 0 1px 0 rgb(255 255 255 / 0.18)",
        }}
        className="font-semibold"
      >
        {initials}
      </AvatarFallback>
    </Avatar>
  );
}

/* ---------- Status / priority / category badges ---------- */
const statusStyles: Record<string, string> = {
  OPEN: "bg-primary/10 text-primary border-primary/20",
  MATCHED: "bg-teal/10 text-teal-strong border-teal/25",
  NEGOTIATION: "bg-amber/10 text-amber-strong border-amber/25",
  WON: "bg-teal/10 text-teal-strong border-teal/30",
  LOST: "bg-destructive/10 text-destructive border-destructive/20",
  SETTLED: "bg-teal/10 text-teal-strong border-teal/30",
  ARCHIVED: "bg-muted text-muted-foreground border-border",
  ACTIVE: "bg-primary/10 text-primary border-primary/20",
  NEW: "bg-primary/10 text-primary border-primary/20",
  PROCESSING: "bg-primary/10 text-primary border-primary/20",
  PROCESSED: "bg-teal/10 text-teal-strong border-teal/25",
  DONE: "bg-teal/10 text-teal-strong border-teal/25",
  SUGGESTED: "bg-amber/10 text-amber-strong border-amber/25",
  UNVERIFIED: "bg-muted text-muted-foreground border-border",
  VERIFIED: "bg-teal/10 text-teal-strong border-teal/25",
  DISPUTED: "bg-destructive/10 text-destructive border-destructive/20",
  OUTDATED: "bg-muted text-muted-foreground border-border",
};

const priorityStyles: Record<string, string> = {
  URGENT: "bg-destructive/10 text-destructive border-destructive/25",
  HIGH: "bg-amber/12 text-amber-strong border-amber/30",
  MEDIUM: "bg-primary/8 text-primary border-primary/20",
  LOW: "bg-muted text-muted-foreground border-border",
};

/** Status dot + tinted halo — consistent across light/dark. */
const statusDots: Record<string, { dot: string; halo: string }> = {
  OPEN: { dot: "bg-primary", halo: "ring-primary/25" },
  MATCHED: { dot: "bg-teal", halo: "ring-teal/25" },
  NEGOTIATION: { dot: "bg-amber", halo: "ring-amber/25" },
  WON: { dot: "bg-teal", halo: "ring-teal/30" },
  LOST: { dot: "bg-destructive", halo: "ring-destructive/25" },
  SETTLED: { dot: "bg-teal", halo: "ring-teal/30" },
  ARCHIVED: { dot: "bg-muted-foreground/60", halo: "ring-muted-foreground/15" },
  ACTIVE: { dot: "bg-primary", halo: "ring-primary/25" },
  NEW: { dot: "bg-primary", halo: "ring-primary/25" },
  PROCESSING: { dot: "bg-primary", halo: "ring-primary/25" },
  PROCESSED: { dot: "bg-teal", halo: "ring-teal/25" },
  DONE: { dot: "bg-teal", halo: "ring-teal/25" },
  SUGGESTED: { dot: "bg-amber", halo: "ring-amber/25" },
  UNVERIFIED: { dot: "bg-muted-foreground/60", halo: "ring-muted-foreground/15" },
  VERIFIED: { dot: "bg-teal", halo: "ring-teal/25" },
  DISPUTED: { dot: "bg-destructive", halo: "ring-destructive/25" },
  OUTDATED: { dot: "bg-muted-foreground/60", halo: "ring-muted-foreground/15" },
  ACCEPTED: { dot: "bg-teal", halo: "ring-teal/25" },
  DISMISSED: { dot: "bg-muted-foreground/60", halo: "ring-muted-foreground/15" },
};

const priorityDots: Record<string, { dot: string; halo: string }> = {
  URGENT: { dot: "bg-destructive", halo: "ring-destructive/25" },
  HIGH: { dot: "bg-amber", halo: "ring-amber/30" },
  MEDIUM: { dot: "bg-primary", halo: "ring-primary/25" },
  LOW: { dot: "bg-muted-foreground/60", halo: "ring-muted-foreground/15" },
};

/** Human, bilingual labels for workflow enums — never raw database text. */
const statusLabels: Record<string, { en: string; ar: string }> = {
  OPEN: { en: "Open", ar: "مفتوحة" },
  MATCHED: { en: "Matched", ar: "مُطابَقة" },
  NEGOTIATION: { en: "Negotiating", ar: "قيد التفاوض" },
  WON: { en: "Won", ar: "ناجحة" },
  LOST: { en: "Lost", ar: "خاسرة" },
  SETTLED: { en: "Settled", ar: "مُسوّاة" },
  ARCHIVED: { en: "Archived", ar: "مؤرشفة" },
  ACTIVE: { en: "Active", ar: "نشطة" },
  NEW: { en: "New", ar: "جديدة" },
  PROCESSING: { en: "Processing", ar: "قيد المعالجة" },
  PROCESSED: { en: "Processed", ar: "معالجة" },
  DONE: { en: "Done", ar: "منجزة" },
  SUGGESTED: { en: "Suggested", ar: "مقترحة" },
  UNVERIFIED: { en: "Unverified", ar: "غير موثّقة" },
  VERIFIED: { en: "Verified", ar: "موثّقة" },
  DISPUTED: { en: "Disputed", ar: "متنازع عليها" },
  OUTDATED: { en: "Outdated", ar: "متجاوزة" },
  ACCEPTED: { en: "Accepted", ar: "مقبولة" },
  DISMISSED: { en: "Dismissed", ar: "متجاهلة" },
};

const priorityLabels: Record<string, { en: string; ar: string }> = {
  URGENT: { en: "Urgent", ar: "عاجلة" },
  HIGH: { en: "High", ar: "عالية" },
  MEDIUM: { en: "Medium", ar: "متوسطة" },
  LOW: { en: "Low", ar: "منخفضة" },
};

export function StatusBadge({ status, className }: { status: string; className?: string }) {
  const { lang } = useNexora();
  const label = statusLabels[status]?.[lang] ?? status;
  const dot = statusDots[status];
  return (
    <Badge
      variant="outline"
      className={cn("animate-scale-in text-[11px] font-medium gap-1.5", statusStyles[status] ?? "", className)}
    >
      {dot && <span aria-hidden className={cn("size-1.5 shrink-0 rounded-full ring-2", dot.dot, dot.halo)} />}
      {label}
    </Badge>
  );
}

export function PriorityBadge({ priority, className }: { priority: string; className?: string }) {
  const { lang } = useNexora();
  const label = priorityLabels[priority]?.[lang] ?? priority;
  const dot = priorityDots[priority];
  return (
    <Badge
      variant="outline"
      className={cn("animate-scale-in text-[11px] font-medium gap-1.5", priorityStyles[priority] ?? "", className)}
    >
      {dot && <span aria-hidden className={cn("size-1.5 shrink-0 rounded-full ring-2", dot.dot, dot.halo)} />}
      {label}
    </Badge>
  );
}

/** Bilingual label for any workflow enum — for filters, titles and lists. */
export function useEnumLabels() {
  const { lang } = useNexora();
  return (map: Record<string, { en: string; ar: string }>, value: string) => map[value]?.[lang] ?? value;
}

export { statusLabels, priorityLabels };

export function VisibilityBadge({ visibility, label }: { visibility: "PRIVATE" | "SHARED" | string; label: string }) {
  const isPrivate = visibility === "PRIVATE";
  return (
    <Badge
      variant="outline"
      className={cn(
        "text-[11px] font-medium gap-1",
        isPrivate ? "bg-muted text-muted-foreground border-border" : "bg-primary/8 text-primary border-primary/20"
      )}
    >
      {label}
    </Badge>
  );
}

export function OriginBadge({ origin, label }: { origin: string; label: string }) {
  const ai = origin === "AI_EXTRACTED";
  return (
    <Badge variant="outline" className={cn("text-[11px]", ai ? "bg-violet/10 text-violet-strong border-violet/25" : "bg-muted text-muted-foreground border-border")}>
      {label}
    </Badge>
  );
}

/* ---------- Score ring for matches (spring-drawn, mono tabular number) ---------- */
export function ScoreRing({ score, size = 52 }: { score: number; size?: number }) {
  const { lang } = useNexora();
  const color = score >= 70 ? "var(--teal)" : score >= 45 ? "var(--blue)" : "var(--muted-foreground)";
  return (
    <ProgressRing
      value={score}
      size={size}
      strokeWidth={5}
      color={color}
      label={lang === "ar" ? `درجة التوافق ${score} من 100` : `Match score ${score} of 100`}
    >
      <span className="tnum font-mono font-semibold text-foreground" style={{ fontSize: size * 0.26 }}>
        {score}
      </span>
    </ProgressRing>
  );
}

/* ---------- Section headers: eyebrow + title + description + action ---------- */
export function SectionTitle({
  title,
  sub,
  eyebrow,
  action,
  className,
}: {
  title: string;
  sub?: string;
  eyebrow?: string;
  action?: React.ReactNode;
  className?: string;
}) {
  return (
    <div className={cn("border-b border-border/70 pb-3", className)}>
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          {eyebrow && (
            <p className="mb-1 text-[11px] font-medium uppercase tracking-[0.14em] text-muted-foreground">{eyebrow}</p>
          )}
          <h2 className="tracking-display text-[15px] font-semibold">{title}</h2>
          {sub && <p className="mt-0.5 max-w-xl text-[12.5px] leading-relaxed text-muted-foreground">{sub}</p>}
        </div>
        {action != null && <div className="shrink-0">{action}</div>}
      </div>
    </div>
  );
}

/* ---------- States ---------- */
export function LoadingRows({ rows = 4 }: { rows?: number }) {
  return (
    <div className="space-y-2.5" role="status" aria-label="Loading" aria-busy="true">
      {Array.from({ length: rows }).map((_, i) => (
        <Shimmer key={i} className="h-14 w-full rounded-lg" style={{ opacity: 1 - i * 0.13 }} />
      ))}
    </div>
  );
}

export function InlineSpinner({ className }: { className?: string }) {
  return <Loader2 className={cn("h-4 w-4 animate-spin", className)} aria-hidden />;
}

export function EmptyState({
  title,
  sub,
  action,
  icon: Icon,
}: {
  title: string;
  sub?: string;
  action?: React.ReactNode;
  icon?: React.ComponentType<{ className?: string }>;
}) {
  const DisplayIcon = Icon ?? InboxIcon;
  return (
    <div className="animate-scale-in flex flex-col items-center justify-center rounded-xl border border-dashed border-border bg-card/60 px-6 py-12 text-center">
      <div className="relative mb-3 grid size-14 place-items-center" aria-hidden>
        <span className="absolute inset-0 rounded-full bg-muted/60 ring-1 ring-inset ring-border/60" />
        <span className="absolute inset-[6px] rounded-full bg-card shadow-sm ring-1 ring-inset ring-border/70" />
        <DisplayIcon className="relative h-5 w-5 text-muted-foreground" />
      </div>
      <p className="text-[14px] font-medium">{title}</p>
      {sub && <p className="mt-1 max-w-sm text-[12.5px] leading-relaxed text-muted-foreground">{sub}</p>}
      {action && <div className="mt-4">{action}</div>}
    </div>
  );
}

export function ErrorState({
  message,
  onRetry,
  retryLabel,
  title = "Something went wrong",
}: {
  message: string;
  onRetry?: () => void;
  retryLabel?: string;
  title?: string;
}) {
  return (
    <div
      role="alert"
      className="animate-scale-in flex flex-col items-center justify-center rounded-xl border border-destructive/20 bg-destructive/[0.045] px-6 py-10 text-center shadow-sm"
    >
      <div className="mb-3 grid size-11 place-items-center rounded-full bg-destructive/10 ring-1 ring-inset ring-destructive/20">
        <AlertTriangle className="h-5 w-5 text-destructive" aria-hidden />
      </div>
      <p className="text-[14px] font-semibold text-foreground">{title}</p>
      <p className="mt-1 max-w-sm text-[12.5px] leading-relaxed text-muted-foreground">{message}</p>
      {onRetry && (
        <Button variant="outline" size="sm" className="press mt-4 gap-1.5" onClick={onRetry}>
          <RotateCcw className="h-3.5 w-3.5" />
          {retryLabel ?? "Retry"}
        </Button>
      )}
    </div>
  );
}

/* ---------- Stat tile ---------- */
const TILE_TONES = ["blue", "teal", "amber"] as const;
type TileTone = "blue" | "teal" | "amber" | "violet";

const tileIconTones: Record<TileTone, string> = {
  blue: "from-blue/12 to-blue/[0.04] text-blue ring-blue/25",
  teal: "from-teal/12 to-teal/[0.04] text-teal-strong ring-teal/25",
  amber: "from-amber/12 to-amber/[0.04] text-amber-strong ring-amber/25",
  violet: "from-violet/12 to-violet/[0.04] text-violet-strong ring-violet/25",
};

/** Deterministic tone from the label; violet stays opt-in (AI contexts only). */
function tileToneFor(label: string, tone?: TileTone): TileTone {
  if (tone) return tone;
  let hash = 0;
  for (let i = 0; i < label.length; i += 1) hash = (hash * 31 + label.charCodeAt(i)) >>> 0;
  return TILE_TONES[hash % TILE_TONES.length];
}

export function StatTile({
  label,
  value,
  hint,
  onClick,
  icon: Icon,
  loading,
  tone,
  sparkline,
}: {
  label: string;
  value: React.ReactNode;
  hint?: string;
  onClick?: () => void;
  icon?: React.ComponentType<{ className?: string }>;
  loading?: boolean;
  /** Explicit brand tone for the icon chip; defaults to a hash of the label. */
  tone?: TileTone;
  /** Optional bottom slot (e.g. a tiny sparkline). */
  sparkline?: React.ReactNode;
}) {
  const { lang } = useNexora();
  const toneClasses = tileIconTones[tileToneFor(label, tone)];
  return (
    <button
      onClick={onClick}
      className={cn(
        "group surface-card surface-card-hover text-start rounded-xl bg-card p-4",
        onClick &&
          "cursor-pointer hover:bg-primary/[0.03] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/50"
      )}
    >
      <div className="flex items-center justify-between gap-2">
        <p className="text-[12px] font-medium text-muted-foreground">{label}</p>
        {Icon && (
          <span
            className={cn(
              "grid size-8 shrink-0 place-items-center rounded-lg bg-gradient-to-br ring-1 ring-inset transition-transform duration-200 group-hover:scale-105",
              toneClasses
            )}
          >
            <Icon className="h-3.5 w-3.5" aria-hidden />
          </span>
        )}
      </div>
      {loading ? (
        <Shimmer className="mt-2 h-8 w-16 rounded-md" />
      ) : (
        <p className="tnum mt-1 text-[26px] font-semibold leading-tight">
          {typeof value === "number" ? <CountUp value={value} locale={lang === "ar" ? "ar-SA" : "en-US"} /> : value}
        </p>
      )}
      {hint && <p className="mt-1 text-[11.5px] text-muted-foreground">{hint}</p>}
      {sparkline != null && <div className="mt-2">{sparkline}</div>}
    </button>
  );
}

/* ---------- Accessible segmented control (lightweight shadcn Tabs pattern) ---------- */
export function Segmented<T extends string>({
  value,
  onChange,
  options,
  className,
}: {
  value: T;
  onChange: (v: T) => void;
  options: Array<{ value: T; label: string; icon?: React.ComponentType<{ className?: string }> }>;
  className?: string;
}) {
  const layoutId = React.useId();
  const safe = useMotionSafe();
  return (
    <div
      role="tablist"
      className={cn("inline-flex items-center gap-0.5 rounded-lg border border-border bg-muted/60 p-0.5 max-w-full overflow-x-auto nexora-scroll", className)}
    >
      {options.map((opt) => {
        const Icon = opt.icon;
        const active = value === opt.value;
        return (
          <button
            key={opt.value}
            role="tab"
            aria-selected={active}
            onClick={() => onChange(opt.value)}
            className={cn(
              "relative flex items-center gap-1.5 rounded-md px-3 h-7 text-[12.5px] font-medium transition-colors",
              active ? "text-foreground" : "text-muted-foreground hover:text-foreground"
            )}
          >
            {active &&
              (safe ? (
                <motion.span
                  layoutId={layoutId}
                  className="absolute inset-0 rounded-md bg-card shadow-sm ring-1 ring-border"
                  transition={{ type: "spring", stiffness: SPRINGS.snappy.stiffness, damping: SPRINGS.snappy.damping }}
                />
              ) : (
                <span className="absolute inset-0 rounded-md bg-card shadow-sm ring-1 ring-border" />
              ))}
            <span className="relative z-10 flex items-center gap-1.5">
              {Icon && <Icon className={cn("h-3.5 w-3.5", active ? "text-primary" : "opacity-70")} aria-hidden />}
              {opt.label}
            </span>
          </button>
        );
      })}
    </div>
  );
}

/* ---------- Key/value row ---------- */
export function KV({ label, children, className }: { label: string; children: React.ReactNode; className?: string }) {
  return (
    <div className={className}>
      <p className="mb-1 text-[11px] font-medium uppercase tracking-[0.08em] text-muted-foreground">{label}</p>
      <div className="text-[13.5px]">{children}</div>
    </div>
  );
}
