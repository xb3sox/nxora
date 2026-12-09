"use client";

import * as React from "react";
import { motion } from "framer-motion";
import { Avatar, AvatarFallback } from "@/components/ui/avatar";
import { Badge } from "@/components/ui/badge";
import { cn } from "@/lib/utils";
import { formatMoney } from "@/lib/money";
import { localDigits, makeT } from "@/lib/i18n";
import { useNexora } from "@/lib/store";
import { SPRINGS, useMotionSafe } from "@/lib/motion";
import { CountUp, ProgressRing, Shimmer } from "./motion-primitives";
import {
  AlertTriangle, Bot, FileText, Inbox as InboxIcon, Loader2, Mail, Mic,
  RotateCcw, Send, MessageCircle, CalendarX, Clock,
} from "lucide-react";
import { Button } from "@/components/ui/button";

/* =====================================================================
   CHANNEL SYSTEM — single source of truth for capture channels.
   Every view (Inbox rows, Command Center captures, Quick Capture) renders
   channels through this map: one icon, one label. Tiles are deliberately
   NEUTRAL — the icon carries the channel identity, color is reserved for
   status. No arbitrary per-channel hues.
   ===================================================================== */

export type ChannelKey = "MANUAL" | "WHATSAPP" | "TELEGRAM" | "VOICE" | "EMAIL" | "DOCUMENT";

interface ChannelSpec {
  icon: React.ComponentType<{ className?: string }>;
  label: { en: string; ar: string };
  tile: string;
  text: string;
}

const CHANNELS: Record<ChannelKey, ChannelSpec> = {
  WHATSAPP: {
    icon: MessageCircle,
    label: { en: "WhatsApp", ar: "واتساب" },
    tile: "bg-muted text-muted-foreground",
    text: "text-muted-foreground",
  },
  TELEGRAM: {
    icon: Send,
    label: { en: "Telegram", ar: "تيليجرام" },
    tile: "bg-muted text-muted-foreground",
    text: "text-muted-foreground",
  },
  VOICE: {
    icon: Mic,
    label: { en: "Voice note", ar: "رسالة صوتية" },
    tile: "bg-muted text-muted-foreground",
    text: "text-muted-foreground",
  },
  EMAIL: {
    icon: Mail,
    label: { en: "Email", ar: "بريد إلكتروني" },
    tile: "bg-muted text-muted-foreground",
    text: "text-muted-foreground",
  },
  DOCUMENT: {
    icon: FileText,
    label: { en: "Document", ar: "مستند" },
    tile: "bg-muted text-muted-foreground",
    text: "text-muted-foreground",
  },
  MANUAL: {
    icon: Bot,
    label: { en: "Manual", ar: "إدخال يدوي" },
    tile: "bg-muted text-muted-foreground",
    text: "text-muted-foreground",
  },
};

export function channelSpec(channel: string): ChannelSpec {
  return CHANNELS[channel as ChannelKey] ?? CHANNELS.MANUAL;
}

/** Channel tile — the single visual identity per channel (icon + tint). */
export function ChannelTile({ channel, size = 32, className }: { channel: string; size?: number; className?: string }) {
  const spec = channelSpec(channel);
  const Icon = spec.icon;
  return (
    <span
      aria-hidden
      style={{ width: size, height: size }}
      className={cn("grid shrink-0 place-items-center rounded-lg", spec.tile, className)}
    >
      <Icon className="h-4 w-4" />
    </span>
  );
}

/* =====================================================================
   Time + identity helpers — one implementation, one set of thresholds.
   ===================================================================== */

/** Deterministic hue from a name, constrained to a curated palette —
 *  stable per name, never muddy in-between colors. */
const AVATAR_PALETTE = [206, 160, 24, 262, 335, 178, 45, 232, 130, 8];

export function hueFromString(name: string): number {
  let hash = 0;
  for (let i = 0; i < name.length; i += 1) hash = (hash * 31 + name.charCodeAt(i)) >>> 0;
  return AVATAR_PALETTE[hash % AVATAR_PALETTE.length];
}

/**
 * Relative time, locale-aware, consistent thresholds everywhere:
 * moments → minutes → hours → days → full date after 30 days.
 * Symmetric: past ("2 hours ago") AND future ("in 2 days" / "tomorrow") —
 * due dates are future-dated, and a future-blind formatter collapsed them
 * all to "just now".
 */
export function relativeTime(date: string | Date, lang: "en" | "ar"): string {
  const d = typeof date === "string" ? new Date(date) : date;
  const diff = Date.now() - d.getTime(); // positive = past, negative = future
  const rtf = new Intl.RelativeTimeFormat(lang === "ar" ? "ar-SA" : "en", { numeric: "auto" });
  const min = 60_000, hour = 3_600_000, day = 86_400_000;
  const a = Math.abs(diff);
  if (a < min) return lang === "ar" ? "الآن" : "just now";
  // Past rounds DOWN ("2 hours ago" = it happened ≥2h ago); future rounds UP
  // ("in 2 days" countdown) — the rounding a due-date chip was verified with.
  const round = (n: number) => (diff >= 0 ? -Math.floor(n) : Math.ceil(n));
  if (a < hour) return rtf.format(round(a / min), "minute");
  if (a < day) return rtf.format(round(a / hour), "hour");
  if (a < 30 * day) return rtf.format(round(a / day), "day");
  // calendar:"gregory" — every other date site in the app pins the Gregorian
  // calendar for ar-SA; without it this fallback can surface Hijri dates.
  return new Intl.DateTimeFormat(lang === "ar" ? "ar-SA" : "en", { day: "numeric", month: "short", year: "numeric", calendar: "gregory" }).format(d);
}

/* ---------- Money (tabular numerals, hierarchical currency styling) ---------- */
export function Money({
  cents,
  currency,
  className,
  hero,
}: {
  cents: number;
  currency?: string;
  className?: string;
  /** Hero tier for card/stat anchors: muted symbol (never < 9px) + amount at 1.5×
   *  the inherited size. Money is ALWAYS static — it never counts up. */
  hero?: boolean;
}) {
  const { lang } = useNexora();
  const text = formatMoney(cents, currency, lang === "ar" ? "ar" : "en").trim();
  // Split the leading currency symbol from the amount (digit-aware, Arabic-Indic safe).
  const match = /^(\P{Nd}+)([\s\S]*)$/u.exec(text);
  if (!match) {
    return <span className={cn("tnum", className)}>{text}</span>;
  }
  const symbol = match[1].trim();
  const amount = match[2].trim();
  if (hero) {
    return (
      <span className={cn("tnum inline-flex items-baseline gap-1.5", className)}>
        <span className="text-[max(0.5em,9px)] font-semibold tracking-wide text-muted-foreground">{symbol}</span>
        <span className="text-[1.5em] font-semibold leading-none tracking-tight">{amount}</span>
      </span>
    );
  }
  return (
    <span className={cn("tnum inline-flex items-baseline gap-1", className)}>
      <span className="text-[0.82em] font-medium text-muted-foreground">{symbol}</span>
      <span className="font-semibold tracking-tight">{amount}</span>
    </span>
  );
}

/* ---------- Avatar with deterministic curated hue — flat color, no gradient ---------- */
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
          // 36% lightness keeps white initials ≥4.5:1 on every curated hue
          // (44% measured ~3.3–3.6:1 on the yellow/green end of the palette).
          background: `hsl(${hue} 38% 36%)`,
          color: "white",
          fontSize: size * 0.38,
        }}
        className="font-semibold"
      >
        {initials}
      </AvatarFallback>
    </Avatar>
  );
}

/* ---------- Status / priority / category badges ----------
   Premium-audit grammar (P0-3): statuses render as DOT + COLORED TEXT on a
   transparent pill — no tinted backgrounds, no borders. Color is carried by
   the dot and the text; the pill shape stays only for spacing. Filled chips
   are reserved for genuine exceptions (see DueChip overdue). One accent per
   semantic class, never a competing wall of pills. */
const statusStyles: Record<string, string> = {
  OPEN: "text-foreground",
  MATCHED: "text-emerald-700 dark:text-emerald-400",
  NEGOTIATION: "text-amber-700 dark:text-amber-400",
  WON: "text-emerald-700 dark:text-emerald-400",
  LOST: "text-destructive",
  SETTLED: "text-emerald-700 dark:text-emerald-400",
  ARCHIVED: "text-muted-foreground",
  ACTIVE: "text-foreground",
  NEW: "text-foreground",
  PROCESSING: "text-foreground",
  PROCESSED: "text-emerald-700 dark:text-emerald-400",
  DONE: "text-emerald-700 dark:text-emerald-400",
  SUGGESTED: "text-amber-700 dark:text-amber-400",
  UNVERIFIED: "text-muted-foreground",
  VERIFIED: "text-emerald-700 dark:text-emerald-400",
  DISPUTED: "text-destructive",
  OUTDATED: "text-muted-foreground",
  ACCEPTED: "text-emerald-700 dark:text-emerald-400",
  DISMISSED: "text-muted-foreground",
  /* Connector lifecycle (connections view) — same visual grammar. */
  CONNECTED: "text-emerald-700 dark:text-emerald-400",
  LINKING: "text-amber-700 dark:text-amber-400",
  DISCONNECTED: "text-muted-foreground",
  ERROR: "text-destructive",
  /* Introduction lifecycle (network view) — same visual grammar. */
  REQUESTED: "text-amber-700 dark:text-amber-400",
  MADE: "text-foreground",
  DECLINED: "text-destructive",
  /* Ledger entry types (deal room) — dot-free quiet text chips. */
  EXPECTED: "text-amber-700 dark:text-amber-400",
  EARNED: "text-emerald-700 dark:text-emerald-400",
  PAYMENT: "text-foreground font-semibold",
  ADJUSTMENT: "text-muted-foreground",
  NOTE: "text-muted-foreground",
  AGREEMENT: "text-emerald-700 dark:text-emerald-400",
};

const priorityStyles: Record<string, string> = {
  URGENT: "text-destructive",
  HIGH: "text-amber-700 dark:text-amber-400",
  MEDIUM: "text-foreground",
  LOW: "text-muted-foreground",
};

/** Status dot + tinted halo — consistent across light/dark. */
const statusDots: Record<string, { dot: string; halo: string; pulse?: boolean }> = {
  OPEN: { dot: "bg-primary", halo: "ring-primary/25" },
  MATCHED: { dot: "bg-emerald-600", halo: "ring-emerald-600/25" },
  NEGOTIATION: { dot: "bg-amber-500", halo: "ring-amber-500/25" },
  WON: { dot: "bg-emerald-600", halo: "ring-emerald-600/30" },
  LOST: { dot: "bg-destructive", halo: "ring-destructive/25" },
  SETTLED: { dot: "bg-emerald-600", halo: "ring-emerald-600/30" },
  ARCHIVED: { dot: "bg-muted-foreground/60", halo: "ring-muted-foreground/15" },
  ACTIVE: { dot: "bg-primary", halo: "ring-primary/25" },
  NEW: { dot: "bg-primary", halo: "ring-primary/25" },
  PROCESSING: { dot: "bg-primary", halo: "ring-primary/25", pulse: true },
  PROCESSED: { dot: "bg-emerald-600", halo: "ring-emerald-600/25" },
  DONE: { dot: "bg-emerald-600", halo: "ring-emerald-600/25" },
  SUGGESTED: { dot: "bg-amber-500", halo: "ring-amber-500/25" },
  UNVERIFIED: { dot: "bg-muted-foreground/60", halo: "ring-muted-foreground/15" },
  VERIFIED: { dot: "bg-emerald-600", halo: "ring-emerald-600/25" },
  DISPUTED: { dot: "bg-destructive", halo: "ring-destructive/25" },
  OUTDATED: { dot: "bg-muted-foreground/60", halo: "ring-muted-foreground/15" },
  ACCEPTED: { dot: "bg-emerald-600", halo: "ring-emerald-600/25" },
  DISMISSED: { dot: "bg-muted-foreground/60", halo: "ring-muted-foreground/15" },
  CONNECTED: { dot: "bg-emerald-600", halo: "ring-emerald-600/25" },
  LINKING: { dot: "bg-amber-500", halo: "ring-amber-500/25", pulse: true },
  DISCONNECTED: { dot: "bg-muted-foreground/60", halo: "ring-muted-foreground/15" },
  ERROR: { dot: "bg-destructive", halo: "ring-destructive/25" },
  REQUESTED: { dot: "bg-amber-500", halo: "ring-amber-500/25" },
  MADE: { dot: "bg-primary", halo: "ring-primary/25" },
  DECLINED: { dot: "bg-destructive", halo: "ring-destructive/25" },
  /* Ledger types render dot-free statement chips — no statusDots entries. */
};

const priorityDots: Record<string, { dot: string; halo: string }> = {
  URGENT: { dot: "bg-destructive", halo: "ring-destructive/25" },
  HIGH: { dot: "bg-amber-500", halo: "ring-amber-500/30" },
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
  CONNECTED: { en: "Connected", ar: "مُتصل" },
  LINKING: { en: "Linking", ar: "جارٍ الربط" },
  DISCONNECTED: { en: "Disconnected", ar: "غير متصل" },
  ERROR: { en: "Error", ar: "خطأ" },
  REQUESTED: { en: "Requested", ar: "مطلوب" },
  MADE: { en: "Made", ar: "تمّ" },
  DECLINED: { en: "Declined", ar: "مرفوض" },
  /* Ledger entry types (deal room). */
  EXPECTED: { en: "Expected", ar: "متوقعة" },
  EARNED: { en: "Earned", ar: "مكتسبة" },
  PAYMENT: { en: "Payment", ar: "دفعة" },
  ADJUSTMENT: { en: "Adjustment", ar: "تسوية" },
  NOTE: { en: "Note", ar: "ملاحظة" },
  AGREEMENT: { en: "Agreement", ar: "اتفاق" },
};

/** Governance verb tone (audit trail, `entity.verb` keys): create → positive,
 *  update → caution, delete → destructive — one vocabulary with statusStyles. */
export function actionTone(action: string): string {
  if (/\.(DELETE|REMOVE|WIPE|DISCONNECT)$/i.test(action) || /^(DELETE|REMOVE|WIPE)/i.test(action)) {
    return "border-destructive/25 bg-destructive/10 text-destructive";
  }
  if (/\.(CREATE|ADD|POST|APPEND|LINK|PROVISIONED)$/i.test(action) || /^(CREATE|ADD|POST|APPEND|LINK)/i.test(action)) {
    return "border-emerald-600/25 bg-emerald-600/10 text-emerald-700 dark:text-emerald-400";
  }
  if (
    /\.(UPDATE|PATCH|SET|ROTATE|SWITCH|SHARE|UNSHARE|VERIFY|EXTRACT|STATUS|REQUEST|ACCEPTED|DISMISSED)$/i.test(action) ||
    /^(UPDATE|PATCH|SET|ROTATE|SWITCH)/i.test(action)
  ) {
    return "border-amber-500/25 bg-amber-500/10 text-amber-700 dark:text-amber-400";
  }
  return "border-border bg-muted text-muted-foreground";
}

const priorityLabels: Record<string, { en: string; ar: string }> = {
  URGENT: { en: "Urgent", ar: "عاجلة" },
  HIGH: { en: "High", ar: "عالية" },
  MEDIUM: { en: "Medium", ar: "متوسطة" },
  LOW: { en: "Low", ar: "منخفضة" },
};

export function StatusBadge({
  status,
  className,
  icon: Icon,
}: {
  status: string;
  className?: string;
  /** Optional leading glyph (e.g. Handshake on AGREEMENT ledger chips). */
  icon?: React.ComponentType<{ className?: string }>;
}) {
  const { lang } = useNexora();
  const label = statusLabels[status]?.[lang] ?? status;
  const dot = statusDots[status];
  return (
    <Badge
      variant="outline"
      className={cn(
        "gap-1.5 border-transparent bg-transparent px-1.5 text-[11px] font-medium",
        statusStyles[status] ?? "",
        className
      )}
    >
      {Icon && <Icon className="h-3 w-3 shrink-0" aria-hidden />}
      {dot && (
        <span
          aria-hidden
          className={cn(
            "size-1.5 shrink-0 rounded-full ring-2",
            dot.dot,
            dot.halo,
            dot.pulse && "motion-safe:animate-pulse"
          )}
        />
      )}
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
      className={cn(
        "gap-1.5 border-transparent bg-transparent px-1.5 text-[11px] font-medium",
        priorityStyles[priority] ?? "",
        className
      )}
    >
      {dot && <span aria-hidden className={cn("size-1.5 shrink-0 rounded-full ring-2", dot.dot, dot.halo)} />}
      {label}
    </Badge>
  );
}

/* ---------- Due chip — one recipe everywhere: overdue / due soon / later ---------- */
export function DueChip({
  iso,
  lang,
  fallback,
}: {
  iso: string | null | undefined;
  lang: "en" | "ar";
  /** Optional muted text shown when there is no due date (e.g. "—"). */
  fallback?: string;
}) {
  if (!iso) {
    return fallback ? <span className="text-[11px] text-muted-foreground">{fallback}</span> : null;
  }
  const dueTime = new Date(iso).getTime();
  const overdue = dueTime < Date.now();
  const soon = !overdue && dueTime - Date.now() < 3 * 24 * 3600_000;
  /* Urgency is earned by exception: ONLY overdue gets a filled destructive
     chip. Due-soon reads as quiet amber text + clock; later is muted text.
     (Killed the wall of repeating amber pills the premium audit flagged.) */
  return (
    <span
      title={new Date(iso).toLocaleDateString(lang === "ar" ? "ar-SA" : "en-US", {
        calendar: "gregory",
        month: "short",
        day: "numeric",
      })}
      className={cn(
        "tnum inline-flex shrink-0 items-center gap-1 rounded-full px-1.5 py-0.5 text-[11px] font-medium",
        overdue
          ? "border border-destructive/25 bg-destructive/10 text-destructive-solid dark:text-destructive"
          : soon
            ? "text-amber-700 dark:text-amber-400"
            : "text-muted-foreground"
      )}
    >
      {overdue ? <CalendarX className="h-3 w-3" aria-hidden /> : <Clock className="h-3 w-3" aria-hidden />}
      {relativeTime(iso, lang)}
    </span>
  );
}

export { statusLabels, priorityLabels, statusDots };

/** Neutral meta chip — the ONE recipe for non-semantic tags (categories, tags,
 *  sources). Color stays reserved for status; tone via className when truly needed. */
export function Chip({
  children,
  className,
  title,
}: {
  children: React.ReactNode;
  className?: string;
  title?: string;
}) {
  return (
    <span
      title={title}
      className={cn(
        "inline-flex shrink-0 items-center rounded-full border border-border bg-muted px-2 py-0.5 text-[11px] font-medium text-muted-foreground",
        className
      )}
    >
      {children}
    </span>
  );
}

export function VisibilityBadge({ visibility, label }: { visibility: "PRIVATE" | "SHARED" | string; label: string }) {
  const isPrivate = visibility === "PRIVATE";
  return (
    <Badge
      variant="outline"
      className={cn(
        "text-[11px] font-medium gap-1",
        isPrivate ? "bg-muted text-muted-foreground border-border" : "bg-primary/10 text-primary border-primary/20"
      )}
    >
      {label}
    </Badge>
  );
}

export function OriginBadge({ origin, label }: { origin: string; label: string }) {
  const ai = origin === "AI_EXTRACTED";
  return (
    <Badge variant="outline" className={cn("text-[11px]", ai ? "bg-secondary text-secondary-foreground border-foreground/15" : "bg-muted text-muted-foreground border-border")}>
      {label}
    </Badge>
  );
}

/* ---------- Score ring for matches (spring-drawn, token colors) ---------- */
export function ScoreRing({ score, size = 52 }: { score: number; size?: number }) {
  const { lang } = useNexora();
  // Semantic match tones defined in globals.css (--match-strong/-medium/-weak);
  // no raw hex values in component code.
  const color = score >= 70 ? "var(--match-strong)" : score >= 45 ? "var(--match-medium)" : "var(--match-weak)";
  return (
    <ProgressRing
      value={score}
      size={size}
      strokeWidth={5}
      color={color}
      label={lang === "ar" ? `درجة التوافق ${localDigits(lang, score)} من ${localDigits(lang, 100)}` : `Match score ${score} of 100`}
    >
      <span className="tnum font-mono font-semibold text-foreground" style={{ fontSize: size * 0.26 }}>
        {localDigits(lang, score)}
      </span>
    </ProgressRing>
  );
}

/* =====================================================================
   Page container — the ONE standard view frame. Every view renders its
   content inside this so all inner pages share the exact same width,
   gutters and rhythm. ONE frame product-wide (D33): the app shell,
   every view and the marketing site all cap at 1280px — the frame
   never jumps between navigations. Narrow reading columns (chat,
   forms, long-form text) constrain their INNER content
   (e.g. max-w-3xl mx-auto), never the page frame.
   ===================================================================== */
export function PageContainer({
  children,
  className,
}: {
  children: React.ReactNode;
  className?: string;
}) {
  return (
    <div className={cn("mx-auto w-full max-w-[1280px] p-4 md:p-6", className)}>
      {children}
    </div>
  );
}

/* =====================================================================
   Lang-aware eyebrow (micro-label tier) — the ONE recipe.
   EN: the ViewHeader spec (11px/500, uppercase, 0.14em tracking).
   AR: no case, no letter-spacing (tracking breaks Arabic ligatures) —
   clean 11.5px semibold. `eyebrowClass` for the few non-<p> sites.
   ===================================================================== */
export function eyebrowClass(lang: "en" | "ar"): string {
  return lang === "ar"
    ? "font-arabic text-[11.5px] font-semibold text-muted-foreground"
    : "text-[11px] font-medium uppercase tracking-[0.14em] text-muted-foreground";
}

export function Eyebrow({
  children,
  className,
  as = "p",
}: {
  children: React.ReactNode;
  className?: string;
  as?: "p" | "span";
}) {
  const { lang } = useNexora();
  const Tag = as;
  return <Tag className={cn(eyebrowClass(lang), className)}>{children}</Tag>;
}

/* =====================================================================
   Page header — the ONE standard view header (eyebrow + title + sub + action).
   Views render this instead of hand-rolled h1 blocks.
   ===================================================================== */
export function ViewHeader({
  eyebrow,
  title,
  sub,
  action,
  status,
}: {
  eyebrow?: string;
  title: string;
  sub?: string;
  action?: React.ReactNode;
  /** Live status chip (e.g. AI session state) — sits before the action. */
  status?: React.ReactNode;
}) {
  return (
    <header className="animate-fade-in flex flex-wrap items-end justify-between gap-3 pb-1 pt-2">
      <div className="min-w-0">
        {eyebrow && <Eyebrow className="mb-1.5">{eyebrow}</Eyebrow>}
        <h1 className="truncate text-[22px] font-semibold tracking-tight">{title}</h1>
        {sub && <p className="mt-1 max-w-2xl text-[13px] leading-relaxed text-muted-foreground">{sub}</p>}
      </div>
      {(status != null || action != null) && (
        <div className="flex shrink-0 items-center gap-2">
          {status}
          {action != null && action}
        </div>
      )}
    </header>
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
  /** Micro-header above the h2 — lang-aware via <Eyebrow>. */
  eyebrow?: string;
  action?: React.ReactNode;
  className?: string;
}) {
  return (
    <div className={cn("flex items-center justify-between gap-3", className)}>
      <div className="min-w-0">
        {eyebrow && <Eyebrow className="mb-1">{eyebrow}</Eyebrow>}
        <h2 className="text-[14.5px] font-semibold tracking-tight">{title}</h2>
        {sub && <p className="mt-0.5 max-w-xl text-[13px] leading-relaxed text-muted-foreground">{sub}</p>}
      </div>
      {action != null && <div className="shrink-0">{action}</div>}
    </div>
  );
}

/* ---------- States ---------- */
export function LoadingRows({ rows = 4, grouped = false }: { rows?: number; grouped?: boolean }) {
  const { lang } = useNexora();
  /* `grouped` mirrors the one-card list recipe (divide-y rows inside an
     elevated container — Follow-ups/Inbox): the skeleton previews the exact
     container the loaded rows will paint, so the load→data swap is not a
     layout shape change. */
  if (grouped) {
    return (
      <div
        className="overflow-hidden rounded-xl border border-border bg-card elev-1 divide-y divide-border"
        role="status"
        aria-label={lang === "ar" ? "جارٍ التحميل" : "Loading"}
        aria-busy="true"
      >
        {Array.from({ length: rows }).map((_, i) => (
          <Shimmer key={i} className="h-[86px] w-full rounded-none" style={{ opacity: 1 - i * 0.12 }} />
        ))}
      </div>
    );
  }
  return (
    <div className="space-y-2.5" role="status" aria-label={lang === "ar" ? "جارٍ التحميل" : "Loading"} aria-busy="true">
      {Array.from({ length: rows }).map((_, i) => (
        <Shimmer key={i} className="h-14 w-full rounded-lg" style={{ opacity: 1 - i * 0.13 }} />
      ))}
    </div>
  );
}

/** Card-grid loading state — pass the view's own grid classes via className.
 *  `cardClassName` sizes the skeleton tile so it previews the loaded card's
 *  exact height (e.g. "h-36") — no layout shift on the load→data swap. */
export function LoadingCards({
  count = 4,
  className = "grid gap-3 sm:grid-cols-2",
  cardClassName = "h-28 w-full rounded-xl",
}: {
  count?: number;
  className?: string;
  cardClassName?: string;
}) {
  const { lang } = useNexora();
  return (
    <div className={className} role="status" aria-label={lang === "ar" ? "جارٍ التحميل" : "Loading"} aria-busy="true">
      {Array.from({ length: count }).map((_, i) => (
        <Shimmer key={i} className={cardClassName} style={{ opacity: 1 - i * 0.09 }} />
      ))}
    </div>
  );
}

export function InlineSpinner({ className }: { className?: string }) {
  return <Loader2 className={cn("h-4 w-4 animate-spin", className)} aria-hidden />;
}

/**
 * Cursor-pagination footer (register #9). The caller renders it only while a
 * next page exists (`nextCursor`). Shows an honest "loaded of total" caption
 * when `total` is known, a Load-more button with an in-flight spinner state,
 * and keeps the 44px mobile touch standard.
 */
export function LoadMore({
  onClick,
  loading = false,
  label,
  loaded,
  total,
  className,
}: {
  onClick: () => void;
  loading?: boolean;
  label: string;
  /** Loaded row count — caption shown only together with `total`. */
  loaded?: number;
  total?: number;
  className?: string;
}) {
  const { lang } = useNexora();
  if (loading) {
    return (
      <div className={cn("flex justify-center py-2", className)} role="status" aria-live="polite">
        <InlineSpinner className="text-muted-foreground" />
      </div>
    );
  }
  const caption =
    typeof loaded === "number" && typeof total === "number" && total > loaded
      ? lang === "ar"
        ? `${localDigits("ar", loaded)} من ${localDigits("ar", total)}`
        : `${loaded} of ${total}`
      : null;
  return (
    <div className={cn("flex flex-col items-center gap-1.5 py-2", className)}>
      {caption && <p className="tnum text-[11px] text-muted-foreground">{caption}</p>}
      <Button
        type="button"
        variant="ghost"
        size="sm"
        className="h-11 px-5 text-[13px] text-muted-foreground"
        onClick={onClick}
      >
        {label}
      </Button>
    </div>
  );
}

export function EmptyState({
  title,
  sub,
  action,
  icon: Icon,
  compact,
  primary,
}: {
  title: string;
  sub?: string;
  /** Free-form action slot (filters, secondary sub-panels). */
  action?: React.ReactNode;
  icon?: React.ComponentType<{ className?: string }>;
  /** Compact tier for inline slots (filtered lists, sub-panels). */
  compact?: boolean;
  /** A view's empty state (#25): ONE primary action, rendered here so every
   *  view starts the same way — one line of copy (`title`), one button. */
  primary?: {
    label: string;
    onClick: () => void;
    icon?: React.ComponentType<{ className?: string }>;
    disabled?: boolean;
  };
}) {
  const DisplayIcon = Icon ?? InboxIcon;
  const PrimaryIcon = primary?.icon;
  return (
    <div
      className={cn(
        "animate-fade-in relative flex flex-col items-center justify-center rounded-xl border border-dashed border-border bg-card/60 px-6 text-center",
        compact ? "py-6" : "py-12"
      )}
    >
      {/* Whisper halo behind the icon — empty states breathe, not apologize
          (design audit #12: empty-state glow). Painted below the content. */}
      <span
        aria-hidden
        className={cn(
          "glow-halo pointer-events-none absolute rounded-full",
          compact ? "top-3 size-16" : "top-6 size-24"
        )}
      />
      <div
        className={cn("relative grid place-items-center rounded-full bg-muted text-muted-foreground", compact ? "mb-2 size-9" : "mb-3 size-12")}
        aria-hidden
      >
        <DisplayIcon className={compact ? "h-4 w-4" : "h-5 w-5"} />
      </div>
      <p className={cn("relative font-medium", compact ? "text-[13px]" : "text-[14px]")}>{title}</p>
      {sub && <p className="relative mt-1 max-w-sm text-[13px] leading-relaxed text-muted-foreground">{sub}</p>}
      {primary && (
        <Button
          size="sm"
          className="press relative mt-4 h-11 gap-1.5 px-4 text-[13px] sm:h-9"
          onClick={primary.onClick}
          disabled={primary.disabled}
          data-testid="empty-primary"
        >
          {PrimaryIcon && <PrimaryIcon className="h-3.5 w-3.5" aria-hidden />}
          {primary.label}
        </Button>
      )}
      {action && <div className="relative mt-4">{action}</div>}
    </div>
  );
}

export function ErrorState({
  message,
  onRetry,
  retryLabel,
  title,
}: {
  message: string;
  onRetry?: () => void;
  retryLabel?: string;
  title?: string;
}) {
  const { lang } = useNexora();
  const t = makeT(lang);
  return (
    <div
      role="alert"
      className="animate-fade-in flex flex-col items-center justify-center rounded-xl border border-destructive/20 bg-destructive/[0.045] px-6 py-10 text-center"
    >
      <div className="mb-3 grid size-11 place-items-center rounded-full bg-destructive/10">
        <AlertTriangle className="h-5 w-5 text-destructive" aria-hidden />
      </div>
      <p className="text-[14px] font-semibold text-foreground">{title ?? t("errorTitle")}</p>
      <p className="mt-1 max-w-sm text-[13px] leading-relaxed text-muted-foreground">{message}</p>
      {onRetry && (
        <Button variant="outline" size="sm" className="press mt-4 gap-1.5" onClick={onRetry}>
          <RotateCcw className="h-3.5 w-3.5" />
          {retryLabel ?? t("retry")}
        </Button>
      )}
    </div>
  );
}

/* ---------- Stat tile ---------- */
type TileTone = "neutral" | "positive" | "attention" | "contrast";

/** Flat, light tinted chips — standard status-chip pattern, no gradients. */
const tileIconTones: Record<TileTone, string> = {
  neutral: "bg-primary/10 text-primary",
  positive: "bg-emerald-600/10 text-emerald-700 dark:text-emerald-400",
  attention: "bg-amber-500/10 text-amber-700 dark:text-amber-400",
  contrast: "bg-secondary text-secondary-foreground ring-1 ring-inset ring-foreground/10",
};

export function StatTile({
  label,
  value,
  hint,
  onClick,
  icon: Icon,
  loading,
  tone = "neutral",
  sparkline,
}: {
  label: string;
  value: React.ReactNode;
  hint?: string;
  onClick?: () => void;
  icon?: React.ComponentType<{ className?: string }>;
  loading?: boolean;
  /** Explicit semantic tone for the icon chip. */
  tone?: TileTone;
  /** Optional bottom slot (e.g. a tiny sparkline). */
  sparkline?: React.ReactNode;
}) {
  const { lang } = useNexora();
  const toneClasses = tileIconTones[tone];
  const content = (
    <>
      <div className="flex items-center justify-between gap-2">
        <p className="text-[12px] font-medium text-muted-foreground">{label}</p>
        {Icon && (
          <span className={cn("grid size-8 shrink-0 place-items-center rounded-lg", toneClasses)}>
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
    </>
  );
  // A static tile renders as a div — never a focusable no-op button.
  if (!onClick) {
    return <div className="rounded-xl border border-border bg-card elev-1 p-4">{content}</div>;
  }
  return (
    <button
      onClick={onClick}
      className="group text-start h-full w-full rounded-xl border border-border bg-card elev-1 p-4 transition-colors duration-150 hover:border-primary/40 hover:bg-accent/40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/50"
    >
      {content}
    </button>
  );
}

/* ---------- Accessible segmented control (radiogroup semantics) ---------- */
export function Segmented<T extends string>({
  value,
  onChange,
  options,
  className,
  ariaLabel,
}: {
  value: T;
  onChange: (v: T) => void;
  options: Array<{ value: T; label: string; icon?: React.ComponentType<{ className?: string }>; count?: number }>;
  className?: string;
  ariaLabel?: string;
}) {
  const { lang } = useNexora();
  const layoutId = React.useId();
  const safe = useMotionSafe();
  const refs = React.useRef<Array<HTMLButtonElement | null>>([]);

  // Radiogroup keyboard model: arrows move in visual order (RTL-aware),
  // Home/End jump to first/last. Selection follows focus.
  const onKeyDown = (e: React.KeyboardEvent) => {
    const delta = e.key === "ArrowDown" || (document.documentElement.dir === "rtl" ? e.key === "ArrowLeft" : e.key === "ArrowRight") ? 1
      : e.key === "ArrowUp" || (document.documentElement.dir === "rtl" ? e.key === "ArrowRight" : e.key === "ArrowLeft") ? -1
      : null;
    let next: number | null = null;
    if (delta !== null) {
      e.preventDefault();
      next = (options.findIndex((o) => o.value === value) + delta + options.length) % options.length;
    } else if (e.key === "Home") {
      e.preventDefault();
      next = 0;
    } else if (e.key === "End") {
      e.preventDefault();
      next = options.length - 1;
    }
    if (next !== null) {
      onChange(options[next].value);
      refs.current[next]?.focus();
    }
  };

  return (
    <div
      role="radiogroup"
      aria-label={ariaLabel}
      onKeyDown={onKeyDown}
      className={cn("inline-flex min-w-0 items-center gap-1 rounded-lg border border-border bg-muted/60 p-1 max-w-full overflow-x-auto nexora-scroll", className)}
    >
      {options.map((opt, i) => {
        const Icon = opt.icon;
        const active = value === opt.value;
        return (
          <button
            key={opt.value}
            ref={(el) => { refs.current[i] = el; }}
            type="button"
            role="radio"
            aria-checked={active}
            tabIndex={active ? 0 : -1}
            onClick={() => onChange(opt.value)}
            className={cn(
              "relative flex h-10 items-center gap-1.5 rounded-md px-3.5 text-[13px] font-medium transition-colors hover:bg-foreground/[0.05] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/50 sm:h-7 sm:px-3 sm:text-[13px]",
              active ? "text-foreground" : "text-muted-foreground hover:text-foreground"
            )}
          >
            {active &&
              (safe ? (
                <motion.span
                  layoutId={layoutId}
                  className="absolute inset-0 rounded-md bg-card ring-1 ring-border elev-1"
                  transition={{ type: "spring", stiffness: SPRINGS.snappy.stiffness, damping: SPRINGS.snappy.damping }}
                />
              ) : (
                <span className="absolute inset-0 rounded-md bg-card ring-1 ring-border elev-1" />
              ))}
            <span className="relative z-10 flex items-center gap-1.5">
              {Icon && <Icon className={cn("h-3.5 w-3.5", active ? "text-primary" : "opacity-70")} aria-hidden />}
              {opt.label}
              {/* Counts render whenever the caller provides one. Callers that
                  want zero-suppression pass `undefined` (the established
                  pattern); an explicit 0 renders stepped-down — absence of a
                  count reads as "unknown", a visible 0 reads as "none".
                  Chip anatomy: fixed 20px height + min-width so 1→2 digit
                  (and EN→AR-Indic) changes never shift the tab's layout. */}
              {opt.count != null && (
                <span
                  className={cn(
                    "tnum grid h-5 min-w-5 place-items-center rounded-full px-1 text-[11px] leading-none",
                    opt.count === 0
                      ? "font-medium text-muted-foreground"
                      : "font-semibold",
                    opt.count > 0 && (active
                      ? "bg-primary/10 text-primary"
                      : "bg-foreground/[0.06] text-foreground/75")
                  )}
                >
                  {localDigits(lang, opt.count)}
                </span>
              )}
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
      <Eyebrow className="mb-1">{label}</Eyebrow>
      <div className="text-[13.5px]">{children}</div>
    </div>
  );
}

/* ---------- Form section eyebrow — hairline-underlined micro-header ---------- */
export function FormSection({ eyebrow, children }: { eyebrow: string; children: React.ReactNode }) {
  return (
    <section>
      <Eyebrow className="border-b border-border pb-1.5">{eyebrow}</Eyebrow>
      <div className="mt-3 space-y-3">{children}</div>
    </section>
  );
}
