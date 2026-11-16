"use client";

import * as React from "react";
import { Avatar, AvatarFallback } from "@/components/ui/avatar";
import { Badge } from "@/components/ui/badge";
import { Skeleton } from "@/components/ui/skeleton";
import { cn } from "@/lib/utils";
import { formatMoney } from "@/lib/money";
import { useNexora } from "@/lib/store";
import { AlertTriangle, Inbox as InboxIcon, Loader2, RotateCcw } from "lucide-react";
import { Button } from "@/components/ui/button";

/* ---------- Money (tabular numerals, decimal-safe display) ---------- */
export function Money({ cents, currency, className }: { cents: number; currency?: string; className?: string }) {
  return (
    <span className={cn("font-tnum", className)}>
      {formatMoney(cents, currency)}
    </span>
  );
}

/* ---------- Avatar with deterministic hue ---------- */
export function UserAvatar({ name, hue = 220, size = 28 }: { name: string; hue?: number; size?: number }) {
  const initials = name
    .split(" ")
    .map((p) => p[0])
    .slice(0, 2)
    .join("")
    .toUpperCase();
  return (
    <Avatar style={{ width: size, height: size }} className="shrink-0">
      <AvatarFallback
        style={{
          background: `hsl(${hue} 62% 46%)`,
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
  return (
    <Badge variant="outline" className={cn("text-[11px] font-medium", statusStyles[status] ?? "", className)}>
      {label}
    </Badge>
  );
}

export function PriorityBadge({ priority, className }: { priority: string; className?: string }) {
  const { lang } = useNexora();
  const label = priorityLabels[priority]?.[lang] ?? priority;
  return (
    <Badge variant="outline" className={cn("text-[11px] font-medium", priorityStyles[priority] ?? "", className)}>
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

/* ---------- Score ring for matches ---------- */
export function ScoreRing({ score, size = 52 }: { score: number; size?: number }) {
  const stroke = 5;
  const r = (size - stroke) / 2;
  const c = 2 * Math.PI * r;
  const color = score >= 70 ? "var(--teal)" : score >= 45 ? "var(--blue)" : "var(--muted-foreground)";
  return (
    <svg width={size} height={size} className="shrink-0 -rotate-90">
      <circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke="var(--border)" strokeWidth={stroke} />
      <circle
        cx={size / 2}
        cy={size / 2}
        r={r}
        fill="none"
        stroke={color}
        strokeWidth={stroke}
        strokeDasharray={`${(c * score) / 100} ${c}`}
        strokeLinecap="round"
      />
      <text
        x="50%"
        y="50%"
        dominantBaseline="central"
        textAnchor="middle"
        className="fill-foreground font-tnum font-semibold"
        fontSize={size * 0.26}
        style={{ transformOrigin: "center", transform: "rotate(90deg)" }}
      >
        {score}
      </text>
    </svg>
  );
}

/* ---------- Section headers ---------- */
export function SectionTitle({ title, sub, action }: { title: string; sub?: string; action?: React.ReactNode }) {
  return (
    <div className="flex items-start justify-between gap-3">
      <div>
        <h2 className="text-[15px] font-semibold tracking-tight">{title}</h2>
        {sub && <p className="text-[12.5px] text-muted-foreground mt-0.5 max-w-xl">{sub}</p>}
      </div>
      {action}
    </div>
  );
}

/* ---------- States ---------- */
export function LoadingRows({ rows = 4 }: { rows?: number }) {
  return (
    <div className="space-y-2.5" role="status" aria-label="Loading">
      {Array.from({ length: rows }).map((_, i) => (
        <Skeleton key={i} className="h-14 w-full rounded-lg" style={{ opacity: 1 - i * 0.13 }} />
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
    <div className="flex flex-col items-center justify-center rounded-xl border border-dashed border-border bg-card/60 px-6 py-12 text-center">
      <div className="rounded-xl bg-gradient-to-b from-muted to-muted/40 ring-1 ring-border/60 p-3 mb-3 shadow-inner">
        <DisplayIcon className="h-5 w-5 text-muted-foreground/80" aria-hidden />
      </div>
      <p className="text-[14px] font-medium">{title}</p>
      {sub && <p className="text-[12.5px] text-muted-foreground mt-1 max-w-sm leading-relaxed">{sub}</p>}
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
      className="flex flex-col items-center justify-center rounded-xl border border-destructive/25 bg-destructive/[0.04] px-6 py-10 text-center"
    >
      <div className="rounded-full bg-destructive/10 p-2.5 mb-3">
        <AlertTriangle className="h-5 w-5 text-destructive" aria-hidden />
      </div>
      <p className="text-[13.5px] font-medium text-destructive">{title}</p>
      <p className="text-[12.5px] text-muted-foreground mt-1 max-w-sm">{message}</p>
      {onRetry && (
        <Button variant="outline" size="sm" className="mt-4 gap-1.5" onClick={onRetry}>
          <RotateCcw className="h-3.5 w-3.5" />
          {retryLabel ?? "Retry"}
        </Button>
      )}
    </div>
  );
}

/* ---------- Stat tile ---------- */
export function StatTile({
  label,
  value,
  hint,
  onClick,
  icon: Icon,
  loading,
}: {
  label: string;
  value: React.ReactNode;
  hint?: string;
  onClick?: () => void;
  icon?: React.ComponentType<{ className?: string }>;
  loading?: boolean;
}) {
  return (
    <button
      onClick={onClick}
      className={cn(
        "group text-start rounded-xl border border-border bg-card p-4 transition-all",
        onClick && "hover:border-primary/40 hover:bg-primary/[0.03] hover:shadow-sm cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/50"
      )}
    >
      <div className="flex items-center justify-between gap-2">
        <p className="text-[12px] text-muted-foreground font-medium">{label}</p>
        {Icon && (
          <span className="rounded-md bg-muted p-1.5 text-muted-foreground group-hover:bg-primary/10 group-hover:text-primary transition-colors">
            <Icon className="h-3.5 w-3.5" aria-hidden />
          </span>
        )}
      </div>
      {loading ? (
        <Skeleton className="h-8 w-16 mt-1.5 rounded-md" />
      ) : (
        <p className="text-[26px] font-semibold leading-tight mt-1 font-tnum">{value}</p>
      )}
      {hint && <p className="text-[11.5px] text-muted-foreground mt-1">{hint}</p>}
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
              "flex items-center gap-1.5 rounded-md px-3 h-7 text-[12.5px] font-medium transition-all",
              active
                ? "bg-card text-foreground shadow-sm ring-1 ring-border"
                : "text-muted-foreground hover:text-foreground"
            )}
          >
            {Icon && <Icon className={cn("h-3.5 w-3.5", active ? "text-primary" : "opacity-70")} aria-hidden />}
            {opt.label}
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
      <p className="text-[11.5px] uppercase tracking-wide text-muted-foreground font-medium mb-1">{label}</p>
      <div className="text-[13.5px]">{children}</div>
    </div>
  );
}
