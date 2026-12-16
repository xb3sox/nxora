"use client";

import { Mic, ShieldCheck, Sparkles } from "lucide-react";

import { cn } from "cn";

import { copy } from "./copy";
import { useLang } from "./lang";

/**
 * Miniature product-UI building blocks used across the marketing sections.
 * Real HTML/CSS mockups (not screenshots, not generated images) of real
 * product states. Every composition showing invented sample data carries an
 * <IllustrativeTag /> so demo values are never mistaken for traction.
 * All strings are bilingual via ./copy.
 */

/** Neutral "Sample" tag — marks demo data without resorting to jargon. */
export function IllustrativeTag({ className }: { className?: string }) {
  const { isAr } = useLang();
  return (
    <span
      className={cn(
        "inline-flex items-center rounded-full border border-border bg-background px-2 py-0.5 text-[10px] font-medium text-muted-foreground",
        isAr && "font-arabic",
        className
      )}
    >
      {isAr ? copy.visSample.ar : copy.visSample.en}
    </span>
  );
}

/** "Understood automatically" — AI processed this, human hasn't confirmed. */
function AiChip({ className }: { className?: string }) {
  const { isAr } = useLang();
  return (
    <span
      className={cn(
        "inline-flex w-fit items-center gap-1.5 rounded-full border border-border bg-background px-2 py-0.5 text-[10px] font-medium text-foreground",
        isAr && "font-arabic",
        className
      )}
    >
      <Sparkles className="size-3 text-emerald-700 dark:text-emerald-400" aria-hidden="true" />
      {isAr ? copy.aiUnderstood.ar : copy.aiUnderstood.en}
    </span>
  );
}

/** "You confirmed" — the human verdict that turns extracted data into fact. */
export function ConfirmedChip({ className }: { className?: string }) {
  const { isAr } = useLang();
  return (
    <span
      className={cn(
        "inline-flex w-fit items-center gap-1.5 rounded-full border border-emerald-600/35 bg-emerald-600/10 px-2 py-0.5 text-[10px] font-medium text-foreground",
        isAr && "font-arabic",
        className
      )}
    >
      <ShieldCheck className="size-3 text-emerald-700 dark:text-emerald-400" aria-hidden="true" />
      {isAr ? copy.youConfirmed.ar : copy.youConfirmed.en}
    </span>
  );
}

/** Static voice-note waveform — plain CSS bars, no animation. */
function VoiceWaveform({ className }: { className?: string }) {
  const bars = [10, 16, 7, 13, 18, 9, 15, 11, 6, 14, 17, 8, 12, 16, 9, 13];
  return (
    <span aria-hidden="true" className={cn("flex items-center gap-[3px]", className)}>
      {bars.map((height, index) => (
        <span
          key={index}
          className={cn(
            "w-[3px] origin-center rounded-full",
            index >= 4 && index <= 7 ? "bg-emerald-600/70" : "bg-foreground/25"
          )}
          style={{ height: `${height}px` }}
        />
      ))}
    </span>
  );
}

/**
 * WhatsApp-style chat bubble: voice note with its static waveform and
 * transcript. The transcript follows the interface language (D33 — no
 * Arabic text on the English page), rendered LTR/RTL accordingly.
 */
export function VoiceNoteBubble({ className }: { className?: string }) {
  const { lang, isAr } = useLang();
  const transcript = isAr ? copy.visTranscript.ar : copy.visTranscript.en;
  return (
    <div
      className={cn(
        "flex flex-col gap-2 rounded-2xl rounded-ss-sm border border-border bg-muted/60 p-3",
        className
      )}
    >
      <div className="flex items-center gap-2">
        <span className="flex size-6 shrink-0 items-center justify-center rounded-full bg-emerald-600/15 text-emerald-700 dark:text-emerald-400">
          <Mic className="size-3" aria-hidden="true" />
        </span>
        <span
          className={cn(
            "text-[10px] font-medium text-muted-foreground",
            isAr ? "font-arabic" : "font-mono uppercase tracking-[0.12em]"
          )}
        >
          {isAr ? copy.visVoiceLabel.ar : copy.visVoiceLabel.en} · {copy.visVoiceTime[lang]}
        </span>
        <VoiceWaveform className="ms-1 flex-1" />
      </div>
      <p
        lang={isAr ? "ar" : "en"}
        dir={isAr ? "rtl" : "ltr"}
        className={cn("text-start text-[13px] leading-relaxed text-foreground", isAr && "font-arabic")}
      >
        {transcript}
      </p>
      <AiChip />
    </div>
  );
}
