"use client";

import * as React from "react";
import { cn } from "@/lib/utils";
import { useNexora } from "@/lib/store";
import { localDigits } from "@/lib/i18n";
import type { Lang } from "@/lib/i18n";
import { relativeTime } from "@/components/nexora/shared";
import {
  CheckCircle2,
  CircleDashed,
  CircleHelp,
  CircleOff,
  OctagonAlert,
  Loader2,
  ShieldX,
  ShieldQuestion,
  MinusCircle,
} from "lucide-react";
import type { MilestoneStatus, GateStatus, Criticality, ProductStatus } from "./types";

/* ============ bilingual label helper (EN/AR) ============ */

type BiLabel = { en: string; ar: string };

const RESULT_LABELS: Record<string, BiLabel> = {
  PASS: { en: "Pass", ar: "ناجح" },
  FAIL: { en: "Fail", ar: "فاشل" },
  SKIP: { en: "Skipped", ar: "تم التخطي" },
  ERROR: { en: "Error", ar: "خطأ" },
  WARN: { en: "Warn", ar: "تحذير" },
};

/** Probe/evidence result label — dictionary-backed, falls back to the raw value. */
export function resultLabel(result: string, lang: Lang): string {
  return RESULT_LABELS[result]?.[lang] ?? result;
}

/* ============ status color system (single source of truth) ============ */

export const MILESTONE_STATUS_META: Record<
  MilestoneStatus,
  { label: BiLabel; dot: string; text: string; chip: string; bar: string }
> = {
  COMPLETE_VERIFIED: {
    label: { en: "Complete & verified", ar: "مكتمل ومُتحقَّق" },
    dot: "bg-emerald-500",
    text: "text-emerald-600 dark:text-emerald-400",
    chip: "bg-emerald-500/10 text-emerald-700 dark:text-emerald-300 ring-1 ring-emerald-500/20",
    bar: "bg-emerald-500",
  },
  IMPLEMENTED_UNVERIFIED: {
    label: { en: "Implemented, unverified", ar: "منفَّذ غير مُتحقَّق" },
    dot: "bg-amber-500",
    text: "text-amber-600 dark:text-amber-400",
    chip: "bg-amber-500/10 text-amber-700 dark:text-amber-300 ring-1 ring-amber-500/25",
    bar: "bg-amber-500",
  },
  IN_PROGRESS: {
    label: { en: "In progress", ar: "قيد التنفيذ" },
    dot: "bg-primary",
    text: "text-primary",
    chip: "bg-primary/10 text-primary ring-1 ring-primary/25",
    bar: "bg-primary",
  },
  BLOCKED: {
    label: { en: "Blocked", ar: "معطَّل" },
    dot: "bg-red-500",
    text: "text-red-600 dark:text-red-400",
    chip: "bg-red-500/10 text-red-700 dark:text-red-300 ring-1 ring-red-500/25",
    bar: "bg-red-500",
  },
  NOT_STARTED: {
    label: { en: "Not started", ar: "لم يبدأ" },
    dot: "bg-muted-foreground/50",
    text: "text-muted-foreground",
    chip: "bg-muted text-muted-foreground ring-1 ring-border",
    bar: "bg-muted-foreground/50",
  },
  UNKNOWN: {
    label: { en: "Unknown", ar: "غير معروف" },
    dot: "bg-muted-foreground/60",
    text: "text-muted-foreground",
    chip: "bg-muted text-muted-foreground ring-1 ring-border",
    bar: "bg-muted-foreground/60",
  },
  NOT_APPLICABLE: {
    label: { en: "Not applicable", ar: "لا ينطبق" },
    dot: "bg-muted-foreground/30",
    text: "text-muted-foreground/70",
    chip: "bg-muted/60 text-muted-foreground/70 ring-1 ring-border/60",
    bar: "bg-muted-foreground/30",
  },
};

export const GATE_STATUS_META: Record<
  GateStatus,
  { label: BiLabel; icon: React.ComponentType<{ className?: string }>; text: string; chip: string }
> = {
  PASS: {
    label: { en: "Pass", ar: "ناجح" },
    icon: CheckCircle2,
    text: "text-emerald-600 dark:text-emerald-400",
    chip: "bg-emerald-500/10 text-emerald-700 dark:text-emerald-300 ring-1 ring-emerald-500/20",
  },
  FAIL: {
    label: { en: "Fail", ar: "فاشل" },
    icon: ShieldX,
    text: "text-red-600 dark:text-red-400",
    chip: "bg-red-500/10 text-red-700 dark:text-red-300 ring-1 ring-red-500/25",
  },
  PARTIAL: {
    label: { en: "Partial", ar: "جزئي" },
    icon: ShieldQuestion,
    text: "text-amber-600 dark:text-amber-400",
    chip: "bg-amber-500/10 text-amber-700 dark:text-amber-300 ring-1 ring-amber-500/25",
  },
  UNVERIFIED: {
    label: { en: "Unverified", ar: "غير مُتحقَّق" },
    icon: ShieldQuestion,
    text: "text-muted-foreground",
    chip: "bg-muted text-muted-foreground ring-1 ring-border",
  },
  NOT_APPLICABLE: {
    label: { en: "N/A", ar: "لا ينطبق" },
    icon: MinusCircle,
    text: "text-muted-foreground/70",
    chip: "bg-muted/60 text-muted-foreground/70 ring-1 ring-border/60",
  },
};

export const CRITICALITY_META: Record<
  Criticality,
  { label: BiLabel; dot: string; chip: string }
> = {
  CRITICAL: {
    label: { en: "Critical", ar: "حرج" },
    dot: "bg-red-600",
    chip: "bg-red-600/10 text-red-700 dark:text-red-300 ring-1 ring-red-600/30",
  },
  HIGH: {
    label: { en: "High", ar: "مرتفع" },
    dot: "bg-orange-500",
    chip: "bg-orange-500/10 text-orange-700 dark:text-orange-300 ring-1 ring-orange-500/30",
  },
  MEDIUM: {
    label: { en: "Medium", ar: "متوسط" },
    dot: "bg-amber-500",
    chip: "bg-amber-500/10 text-amber-700 dark:text-amber-300 ring-1 ring-amber-500/30",
  },
  LOW: {
    label: { en: "Low", ar: "منخفض" },
    dot: "bg-muted-foreground/60",
    chip: "bg-muted text-muted-foreground ring-1 ring-border",
  },
};

export function milestoneStatusIcon(status: MilestoneStatus, className = "h-3.5 w-3.5") {
  switch (status) {
    case "COMPLETE_VERIFIED":
      return <CheckCircle2 className={cn(className, "text-emerald-500")} />;
    case "IMPLEMENTED_UNVERIFIED":
      return <CircleDashed className={cn(className, "text-amber-500")} />;
    case "IN_PROGRESS":
      return <Loader2 className={cn(className, "text-primary motion-safe:animate-spin [animation-duration:2.5s]")} />;
    case "BLOCKED":
      return <OctagonAlert className={cn(className, "text-red-500")} />;
    case "UNKNOWN":
      return <CircleHelp className={cn(className, "text-muted-foreground/70")} />;
    case "NOT_APPLICABLE":
      return <CircleOff className={cn(className, "text-muted-foreground/50")} />;
    default:
      return <CircleDashed className={cn(className, "text-muted-foreground/70")} />;
  }
}

/* ============ segmented delivery bar ============ */

export function SegmentedBar({
  verified,
  implemented,
  progressing,
  blocked,
  unknown,
  className,
  height = "h-1.5",
}: {
  verified: number;
  implemented: number;
  progressing: number;
  blocked: number;
  unknown: number;
  className?: string;
  height?: string;
}) {
  const { lang } = useNexora();
  const ar = lang === "ar";
  const total = verified + implemented + progressing + blocked + unknown;
  if (total <= 0) return <div className={cn(height, "rounded-full bg-muted", className)} />;
  const pct = (n: number) => `${(n / total) * 100}%`;
  // Segments always render so width changes animate on data refresh (~420ms);
  // empty segments collapse to 0 width. Reduced motion snaps instantly.
  const segments: { n: number; cls: string; title: string }[] = [
    { n: verified, cls: "bg-emerald-500", title: ar ? `مُتحقَّق: ${localDigits("ar", verified)}` : `Verified: ${verified}` },
    { n: implemented, cls: "bg-amber-500", title: ar ? `منفَّذ غير مُتحقَّق: ${localDigits("ar", implemented)}` : `Implemented, unverified: ${implemented}` },
    { n: progressing, cls: "bg-muted-foreground/80", title: ar ? `قيد التنفيذ: ${localDigits("ar", progressing)}` : `In progress: ${progressing}` },
    { n: blocked, cls: "bg-red-500", title: ar ? `معطَّل: ${localDigits("ar", blocked)}` : `Blocked: ${blocked}` },
    { n: unknown, cls: "bg-border", title: ar ? `غير معروف/لم يبدأ: ${localDigits("ar", unknown)}` : `Unknown/not started: ${unknown}` },
  ];
  return (
    <div
      className={cn("flex w-full overflow-hidden rounded-full bg-muted", height, className)}
      role="progressbar"
      aria-label={
        ar
          ? `مُتحقَّق ${localDigits("ar", verified)}، منفَّذ غير مُتحقَّق ${localDigits("ar", implemented)}، المتبقي ${localDigits("ar", progressing + blocked + unknown)}`
          : `Verified ${verified}, implemented unverified ${implemented}, remaining ${progressing + blocked + unknown}`
      }
    >
      {segments.map((s, i) => (
        <div
          key={i}
          className={cn(
            "transition-[width] duration-[420ms] ease-out motion-reduce:transition-none",
            s.cls
          )}
          style={{ width: pct(s.n) }}
          title={s.n > 0 ? s.title : undefined}
        />
      ))}
    </div>
  );
}

/* ============ time ago — delegates to the shared locale-aware helper ============ */

export function timeAgo(iso: string | Date | null | undefined, lang: Lang): string {
  if (iso == null || iso === "") return lang === "ar" ? "أبدًا" : "never";
  const d = typeof iso === "string" ? new Date(iso) : iso;
  if (Number.isNaN(d.getTime())) return lang === "ar" ? "غير معروف" : "unknown";
  return relativeTime(d, lang);
}

/* ============ Arabic counted-noun agreement ============
   1 → singular, 2–10 → plural (few), 11+ → singular (many).
   Native grammar for count lines (٤٣ مرحلة، ٥ معطّلات، ١٥ حدثًا…). */

export function arNoun(n: number, one: string, few: string, many: string): string {
  if (n === 1) return one;
  if (n >= 2 && n <= 10) return few;
  return many;
}

/* ============ product status — one bilingual wording for widget + panel ============ */

export function productStatusLabel(status: ProductStatus, lang: Lang): string {
  if (status === "PRODUCTION_READY") return lang === "ar" ? "جاهز للإنتاج" : "Production ready";
  if (status === "AWAITING_APPROVAL") return lang === "ar" ? "بانتظار الموافقة" : "Awaiting approval";
  return lang === "ar" ? "غير جاهز للإنتاج" : "Not production ready";
}

/** Lowercased status word for the widget's title/aria strings. */
export function productStatusWord(status: ProductStatus, lang: Lang): string {
  if (status === "PRODUCTION_READY") return lang === "ar" ? "جاهز للإنتاج" : "production ready";
  if (status === "AWAITING_APPROVAL") return lang === "ar" ? "بانتظار الموافقة" : "awaiting approval";
  return lang === "ar" ? "غير جاهز للإنتاج" : "not production ready";
}

/* ============ lang-aware micro-heading — AR drops uppercase + tracking (they break ligatures) ============ */

export function mcEyebrowClass(lang: Lang): string {
  return lang === "ar"
    ? "font-arabic text-[11px] font-semibold text-muted-foreground"
    : "text-[11px] font-semibold uppercase tracking-[0.08em] text-muted-foreground";
}

/* ============ small section heading ============ */

export function SectionHeading({ children, right }: { children: React.ReactNode; right?: React.ReactNode }) {
  const { lang } = useNexora();
  return (
    <div className="flex items-center justify-between gap-2 pt-1">
      <h3 className={mcEyebrowClass(lang)}>
        {children}
      </h3>
      {right}
    </div>
  );
}

/* ============ verification status chip for probe results ============ */

export function ProbeChip({ result }: { result: string }) {
  const { lang } = useNexora();
  const map: Record<string, string> = {
    PASS: "bg-emerald-500/10 text-emerald-700 dark:text-emerald-300 ring-1 ring-emerald-500/20",
    FAIL: "bg-red-500/10 text-red-700 dark:text-red-300 ring-1 ring-red-500/25",
    SKIP: "bg-muted text-muted-foreground ring-1 ring-border",
    ERROR: "bg-red-500/10 text-red-700 dark:text-red-300 ring-1 ring-red-500/25",
  };
  return (
    <span className={cn(
      "inline-flex items-center rounded px-1.5 py-0.5 text-[10px] font-semibold",
      lang === "ar" ? "font-arabic" : "uppercase tracking-wide",
      map[result] ?? map.SKIP
    )}>
      {resultLabel(result, lang)}
    </span>
  );
}
