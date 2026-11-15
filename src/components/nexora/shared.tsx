"use client";

import * as React from "react";
import { Avatar, AvatarFallback } from "@/components/ui/avatar";
import { Badge } from "@/components/ui/badge";
import { Skeleton } from "@/components/ui/skeleton";
import { cn } from "@/lib/utils";
import { formatMoney } from "@/lib/money";
import { AlertCircle, Inbox as InboxIcon } from "lucide-react";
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
  MATCHED: "bg-[#36B7A0]/10 text-[#1d7a6b] border-[#36B7A0]/25 dark:text-[#5fd0bd]",
  NEGOTIATION: "bg-[#f0a13c]/10 text-[#9a6212] border-[#f0a13c]/25 dark:text-[#f0b45f]",
  WON: "bg-[#36B7A0]/12 text-[#1d7a6b] border-[#36B7A0]/30 dark:text-[#5fd0bd]",
  LOST: "bg-destructive/10 text-destructive border-destructive/20",
  SETTLED: "bg-[#36B7A0]/12 text-[#1d7a6b] border-[#36B7A0]/30 dark:text-[#5fd0bd]",
  ARCHIVED: "bg-muted text-muted-foreground border-border",
  ACTIVE: "bg-primary/10 text-primary border-primary/20",
  NEW: "bg-primary/10 text-primary border-primary/20",
  PROCESSED: "bg-[#36B7A0]/10 text-[#1d7a6b] border-[#36B7A0]/25 dark:text-[#5fd0bd]",
  DONE: "bg-[#36B7A0]/10 text-[#1d7a6b] border-[#36B7A0]/25 dark:text-[#5fd0bd]",
  SUGGESTED: "bg-[#f0a13c]/10 text-[#9a6212] border-[#f0a13c]/25 dark:text-[#f0b45f]",
  UNVERIFIED: "bg-muted text-muted-foreground border-border",
  VERIFIED: "bg-[#36B7A0]/10 text-[#1d7a6b] border-[#36B7A0]/25 dark:text-[#5fd0bd]",
  DISPUTED: "bg-destructive/10 text-destructive border-destructive/20",
  OUTDATED: "bg-muted text-muted-foreground border-border",
};

const priorityStyles: Record<string, string> = {
  URGENT: "bg-destructive/10 text-destructive border-destructive/25",
  HIGH: "bg-[#f0a13c]/12 text-[#9a6212] border-[#f0a13c]/30 dark:text-[#f0b45f]",
  MEDIUM: "bg-primary/8 text-primary border-primary/20",
  LOW: "bg-muted text-muted-foreground border-border",
};

export function StatusBadge({ status, className }: { status: string; className?: string }) {
  return (
    <Badge variant="outline" className={cn("text-[11px] font-medium", statusStyles[status] ?? "", className)}>
      {status}
    </Badge>
  );
}

export function PriorityBadge({ priority, className }: { priority: string; className?: string }) {
  return (
    <Badge variant="outline" className={cn("text-[11px] font-medium", priorityStyles[priority] ?? "", className)}>
      {priority}
    </Badge>
  );
}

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
    <Badge variant="outline" className={cn("text-[11px]", ai ? "bg-[#8b5cf6]/10 text-[#6d3fc4] border-[#8b5cf6]/25 dark:text-[#b79df5]" : "bg-muted text-muted-foreground border-border")}>
      {label}
    </Badge>
  );
}

/* ---------- Score ring for matches ---------- */
export function ScoreRing({ score, size = 52 }: { score: number; size?: number }) {
  const stroke = 5;
  const r = (size - stroke) / 2;
  const c = 2 * Math.PI * r;
  const color = score >= 70 ? "#36B7A0" : score >= 45 ? "#386BFF" : "#94A3B8";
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
        {sub && <p className="text-[12.5px] text-muted-foreground mt-0.5">{sub}</p>}
      </div>
      {action}
    </div>
  );
}

/* ---------- States ---------- */
export function LoadingRows({ rows = 4 }: { rows?: number }) {
  return (
    <div className="space-y-2.5">
      {Array.from({ length: rows }).map((_, i) => (
        <Skeleton key={i} className="h-14 w-full rounded-lg" style={{ opacity: 1 - i * 0.13 }} />
      ))}
    </div>
  );
}

export function EmptyState({ title, sub, action }: { title: string; sub?: string; action?: React.ReactNode }) {
  return (
    <div className="flex flex-col items-center justify-center rounded-lg border border-dashed border-border bg-card/50 px-6 py-12 text-center">
      <div className="rounded-full bg-muted p-2.5 mb-3">
        <InboxIcon className="h-5 w-5 text-muted-foreground" />
      </div>
      <p className="text-[14px] font-medium">{title}</p>
      {sub && <p className="text-[12.5px] text-muted-foreground mt-1 max-w-sm">{sub}</p>}
      {action && <div className="mt-4">{action}</div>}
    </div>
  );
}

export function ErrorState({ message, onRetry, retryLabel }: { message: string; onRetry?: () => void; retryLabel?: string }) {
  return (
    <div className="flex flex-col items-center justify-center rounded-lg border border-destructive/30 bg-destructive/5 px-6 py-10 text-center">
      <AlertCircle className="h-5 w-5 text-destructive mb-2" />
      <p className="text-[13.5px] font-medium text-destructive">{message}</p>
      {onRetry && (
        <Button variant="outline" size="sm" className="mt-3" onClick={onRetry}>
          {retryLabel ?? "Retry"}
        </Button>
      )}
    </div>
  );
}

/* ---------- Stat tile ---------- */
export function StatTile({ label, value, hint, onClick }: { label: string; value: React.ReactNode; hint?: string; onClick?: () => void }) {
  return (
    <button
      onClick={onClick}
      className={cn(
        "text-left rounded-lg border border-border bg-card p-4 transition-colors",
        onClick && "hover:border-primary/40 hover:bg-primary/[0.03] cursor-pointer"
      )}
    >
      <p className="text-[12px] text-muted-foreground font-medium">{label}</p>
      <p className="text-[26px] font-semibold leading-tight mt-1 font-tnum">{value}</p>
      {hint && <p className="text-[11.5px] text-muted-foreground mt-1">{hint}</p>}
    </button>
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
