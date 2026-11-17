"use client";

import * as React from "react";
import { cn } from "@/lib/utils";
import {
  CheckCircle2,
  CircleDashed,
  CircleHelp,
  CircleOff,
  OctagonAlert,
  Loader2,
  ShieldCheck,
  ShieldX,
  ShieldQuestion,
  MinusCircle,
} from "lucide-react";
import type { MilestoneStatus, GateStatus, Criticality } from "./types";

/* ============ status color system (single source of truth) ============ */

export const MILESTONE_STATUS_META: Record<
  MilestoneStatus,
  { label: string; dot: string; text: string; chip: string; bar: string }
> = {
  COMPLETE_VERIFIED: {
    label: "Complete & verified",
    dot: "bg-emerald-500",
    text: "text-emerald-600 dark:text-emerald-400",
    chip: "bg-emerald-500/10 text-emerald-700 dark:text-emerald-300 ring-1 ring-emerald-500/20",
    bar: "bg-emerald-500",
  },
  IMPLEMENTED_UNVERIFIED: {
    label: "Implemented, unverified",
    dot: "bg-amber-500",
    text: "text-amber-600 dark:text-amber-400",
    chip: "bg-amber-500/10 text-amber-700 dark:text-amber-300 ring-1 ring-amber-500/25",
    bar: "bg-amber-500",
  },
  IN_PROGRESS: {
    label: "In progress",
    dot: "bg-cyan-500",
    text: "text-cyan-700 dark:text-cyan-300",
    chip: "bg-cyan-500/10 text-cyan-700 dark:text-cyan-300 ring-1 ring-cyan-500/25",
    bar: "bg-cyan-500",
  },
  BLOCKED: {
    label: "Blocked",
    dot: "bg-red-500",
    text: "text-red-600 dark:text-red-400",
    chip: "bg-red-500/10 text-red-700 dark:text-red-300 ring-1 ring-red-500/25",
    bar: "bg-red-500",
  },
  NOT_STARTED: {
    label: "Not started",
    dot: "bg-zinc-400 dark:bg-zinc-500",
    text: "text-zinc-500 dark:text-zinc-400",
    chip: "bg-zinc-500/10 text-zinc-600 dark:text-zinc-300 ring-1 ring-zinc-500/20",
    bar: "bg-zinc-400 dark:bg-zinc-500",
  },
  UNKNOWN: {
    label: "Unknown",
    dot: "bg-zinc-400",
    text: "text-zinc-500 dark:text-zinc-400",
    chip: "bg-zinc-500/10 text-zinc-500 dark:text-zinc-400 ring-1 ring-zinc-500/20",
    bar: "bg-zinc-400 dark:bg-zinc-500",
  },
  NOT_APPLICABLE: {
    label: "Not applicable",
    dot: "bg-zinc-300 dark:bg-zinc-600",
    text: "text-zinc-400 dark:text-zinc-500",
    chip: "bg-zinc-500/5 text-zinc-400 dark:text-zinc-500 ring-1 ring-zinc-400/15",
    bar: "bg-zinc-300 dark:bg-zinc-600",
  },
};

export const GATE_STATUS_META: Record<
  GateStatus,
  { label: string; icon: React.ComponentType<{ className?: string }>; text: string; chip: string }
> = {
  PASS: {
    label: "Pass",
    icon: CheckCircle2,
    text: "text-emerald-600 dark:text-emerald-400",
    chip: "bg-emerald-500/10 text-emerald-700 dark:text-emerald-300 ring-1 ring-emerald-500/20",
  },
  FAIL: {
    label: "Fail",
    icon: ShieldX,
    text: "text-red-600 dark:text-red-400",
    chip: "bg-red-500/10 text-red-700 dark:text-red-300 ring-1 ring-red-500/25",
  },
  PARTIAL: {
    label: "Partial",
    icon: ShieldQuestion,
    text: "text-amber-600 dark:text-amber-400",
    chip: "bg-amber-500/10 text-amber-700 dark:text-amber-300 ring-1 ring-amber-500/25",
  },
  UNVERIFIED: {
    label: "Unverified",
    icon: ShieldQuestion,
    text: "text-zinc-500 dark:text-zinc-400",
    chip: "bg-zinc-500/10 text-zinc-600 dark:text-zinc-300 ring-1 ring-zinc-500/20",
  },
  NOT_APPLICABLE: {
    label: "N/A",
    icon: MinusCircle,
    text: "text-zinc-400",
    chip: "bg-zinc-500/5 text-zinc-400 ring-1 ring-zinc-400/15",
  },
};

export const CRITICALITY_META: Record<
  Criticality,
  { label: string; dot: string; chip: string }
> = {
  CRITICAL: {
    label: "Critical",
    dot: "bg-red-600",
    chip: "bg-red-600/10 text-red-700 dark:text-red-300 ring-1 ring-red-600/30",
  },
  HIGH: {
    label: "High",
    dot: "bg-orange-500",
    chip: "bg-orange-500/10 text-orange-700 dark:text-orange-300 ring-1 ring-orange-500/30",
  },
  MEDIUM: {
    label: "Medium",
    dot: "bg-amber-500",
    chip: "bg-amber-500/10 text-amber-700 dark:text-amber-300 ring-1 ring-amber-500/30",
  },
  LOW: {
    label: "Low",
    dot: "bg-zinc-400",
    chip: "bg-zinc-500/10 text-zinc-600 dark:text-zinc-300 ring-1 ring-zinc-500/25",
  },
};

export function milestoneStatusIcon(status: MilestoneStatus, className = "h-3.5 w-3.5") {
  switch (status) {
    case "COMPLETE_VERIFIED":
      return <CheckCircle2 className={cn(className, "text-emerald-500")} />;
    case "IMPLEMENTED_UNVERIFIED":
      return <CircleDashed className={cn(className, "text-amber-500")} />;
    case "IN_PROGRESS":
      return <Loader2 className={cn(className, "text-cyan-500 animate-spin [animation-duration:2.5s] motion-reduce:animate-none")} />;
    case "BLOCKED":
      return <OctagonAlert className={cn(className, "text-red-500")} />;
    case "UNKNOWN":
      return <CircleHelp className={cn(className, "text-zinc-400")} />;
    case "NOT_APPLICABLE":
      return <CircleOff className={cn(className, "text-zinc-300")} />;
    default:
      return <CircleDashed className={cn(className, "text-zinc-400")} />;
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
  const total = verified + implemented + progressing + blocked + unknown;
  if (total <= 0) return <div className={cn(height, "rounded-full bg-muted", className)} />;
  const pct = (n: number) => `${(n / total) * 100}%`;
  // Segments always render so width changes animate on data refresh (~420ms);
  // empty segments collapse to 0 width. Reduced motion snaps instantly.
  const segments: { n: number; cls: string; title: string }[] = [
    { n: verified, cls: "bg-emerald-500", title: `Verified: ${verified}` },
    { n: implemented, cls: "bg-amber-500", title: `Implemented, unverified: ${implemented}` },
    { n: progressing, cls: "bg-cyan-500", title: `In progress: ${progressing}` },
    { n: blocked, cls: "bg-red-500", title: `Blocked: ${blocked}` },
    { n: unknown, cls: "bg-zinc-400 dark:bg-zinc-500", title: `Unknown/not started: ${unknown}` },
  ];
  return (
    <div
      className={cn("flex w-full overflow-hidden rounded-full bg-muted", height, className)}
      role="progressbar"
      aria-label={`Verified ${verified}, implemented unverified ${implemented}, remaining ${progressing + blocked + unknown}`}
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

/* ============ time ago ============ */

export function timeAgo(iso: string | Date | null | undefined): string {
  if (!iso) return "never";
  const t = typeof iso === "string" ? new Date(iso).getTime() : iso.getTime();
  if (Number.isNaN(t)) return "unknown";
  const diff = Date.now() - t;
  if (diff < 60_000) return "just now";
  const m = Math.floor(diff / 60_000);
  if (m < 60) return `${m}m ago`;
  const h = Math.floor(m / 60);
  if (h < 24) return `${h}h ago`;
  const d = Math.floor(h / 24);
  if (d < 30) return `${d}d ago`;
  return `${Math.floor(d / 30)}mo ago`;
}

/* ============ small section heading ============ */

export function SectionHeading({ children, right }: { children: React.ReactNode; right?: React.ReactNode }) {
  return (
    <div className="flex items-center justify-between gap-2 pt-1">
      <h3 className="text-[10.5px] font-semibold uppercase tracking-[0.14em] text-muted-foreground">
        {children}
      </h3>
      {right}
    </div>
  );
}

/* ============ verification status chip for probe results ============ */

export function ProbeChip({ result }: { result: string }) {
  const map: Record<string, string> = {
    PASS: "bg-emerald-500/10 text-emerald-700 dark:text-emerald-300 ring-1 ring-emerald-500/20",
    FAIL: "bg-red-500/10 text-red-700 dark:text-red-300 ring-1 ring-red-500/25",
    SKIP: "bg-zinc-500/10 text-zinc-500 ring-1 ring-zinc-500/20",
    ERROR: "bg-red-500/10 text-red-700 dark:text-red-300 ring-1 ring-red-500/25",
  };
  return (
    <span className={cn("inline-flex items-center rounded px-1.5 py-0.5 text-[10px] font-semibold uppercase tracking-wide", map[result] ?? map.SKIP)}>
      {result}
    </span>
  );
}

export function ShieldOk({ className }: { className?: string }) {
  return <ShieldCheck className={cn("h-4 w-4 text-emerald-500", className)} />;
}
