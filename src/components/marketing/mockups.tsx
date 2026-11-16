import { Mic, Sparkles } from "lucide-react";
import type { ReactNode } from "react";

import { cn } from "cn";

/**
 * Miniature product-UI building blocks used across the marketing sections.
 * These are real HTML/CSS mockups (not screenshots, not images) of real
 * product states. Every composition that shows invented sample data carries
 * an <IllustrativeTag /> so demo values are never mistaken for traction.
 */

export function IllustrativeTag({ className }: { className?: string }) {
  return (
    <span
      className={cn(
        "inline-flex items-center rounded-full border border-border bg-background px-2 py-0.5 font-mono text-[9px] tracking-[0.14em] text-muted-foreground uppercase",
        className
      )}
    >
      Illustrative
    </span>
  );
}

/** Evidence chip — the product's core visual language: UNVERIFIED by default. */
export function EvidenceChip({
  label = "UNVERIFIED",
  score,
  verified = false,
  className,
}: {
  label?: string;
  score?: number;
  verified?: boolean;
  className?: string;
}) {
  return (
    <span
      className={cn(
        "inline-flex items-center gap-1.5 rounded-full border px-2 py-0.5 font-mono text-[10px] tracking-wide",
        verified
          ? "border-teal/35 bg-teal/10 text-foreground"
          : "border-border bg-background text-muted-foreground",
        className
      )}
    >
      <span
        aria-hidden="true"
        className={cn(
          "size-1.5 rounded-full",
          verified ? "bg-teal" : "bg-muted-foreground/60"
        )}
      />
      {label}
      {typeof score === "number" ? (
        <span className="text-foreground/70">· {score}%</span>
      ) : null}
    </span>
  );
}

/** Small window chrome for mockup cards. */
export function MockupHeader({
  title,
  children,
}: {
  title: string;
  children?: ReactNode;
}) {
  return (
    <div className="flex items-center justify-between gap-3 border-b border-border/70 px-4 py-3">
      <div className="flex items-center gap-3">
        <span className="flex items-center gap-1.5" aria-hidden="true">
          <span className="size-2 rounded-full bg-border" />
          <span className="size-2 rounded-full bg-border" />
          <span className="size-2 rounded-full bg-teal/50" />
        </span>
        <span className="font-mono text-[11px] tracking-[0.14em] text-muted-foreground uppercase">
          {title}
        </span>
      </div>
      {children}
    </div>
  );
}

/** Tiny stat tile used in the Command Center mockup. */
export function StatTile({
  label,
  value,
  icon,
}: {
  label: string;
  value: string;
  icon: ReactNode;
}) {
  return (
    <div className="flex flex-col gap-1.5 rounded-xl border border-border/70 bg-background p-3">
      <span className="flex items-center gap-1.5 text-muted-foreground [&_svg]:size-3">
        {icon}
        <span className="text-[10px] font-medium tracking-[0.12em] uppercase">
          {label}
        </span>
      </span>
      <span className="font-mono text-xl font-semibold tabular-nums text-foreground">
        {value}
      </span>
    </div>
  );
}

/** Voice-note waveform — static bars, one accent segment. */
export function VoiceWaveform({ className }: { className?: string }) {
  const bars = [10, 16, 7, 13, 18, 9, 15, 11, 6, 14, 17, 8, 12, 16, 9, 13];
  return (
    <span
      aria-hidden="true"
      className={cn("flex items-end gap-[3px]", className)}
    >
      {bars.map((height, index) => (
        <span
          key={index}
          className={cn(
            "w-[3px] rounded-full",
            index >= 4 && index <= 7 ? "bg-teal/70" : "bg-foreground/25"
          )}
          style={{ height: `${height}px` }}
        />
      ))}
    </span>
  );
}

/** WhatsApp-style chat bubble with a voice note, transcript and task chip. */
export function VoiceNoteBubble({ className }: { className?: string }) {
  return (
    <div
      className={cn(
        "flex flex-col gap-2 rounded-2xl rounded-tl-sm border border-border/70 bg-muted/60 p-3",
        className
      )}
    >
      <div className="flex items-center gap-2">
        <span className="flex size-6 items-center justify-center rounded-full bg-teal/15 text-teal">
          <Mic className="size-3" aria-hidden="true" />
        </span>
        <span className="font-mono text-[10px] tracking-[0.12em] text-muted-foreground uppercase">
          Voice note · 0:42
        </span>
      </div>
      <VoiceWaveform />
      <p className="text-[11px] leading-relaxed text-muted-foreground">
        Auto-transcript — preserved with the original audio, Arabic and
        English.
      </p>
      <span className="inline-flex w-fit items-center gap-1.5 rounded-full border border-border bg-background px-2 py-0.5 text-[10px] font-medium text-foreground">
        <Sparkles className="size-3 text-teal" aria-hidden="true" />
        Extracted task · Confirm quantity &amp; delivery window
      </span>
    </div>
  );
}
