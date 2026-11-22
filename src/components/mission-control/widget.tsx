"use client";

import * as React from "react";
import { cn } from "@/lib/utils";
import { useNexora } from "@/lib/store";
import { localDigits, type Lang } from "@/lib/i18n";
import { Radar } from "lucide-react";
import { timeAgo, productStatusWord, arNoun } from "./shared";
import type { OverviewPayload } from "./types";

/** Localized percent — Arabic-Indic digits with the Arabic percent sign (٪),
 *  never a Latin % beside Arabic digits (panel/deal-room pattern). */
function pct(lang: Lang, n: number | string): string {
  return `${localDigits(lang, n)}${lang === "ar" ? "٪" : "%"}`;
}

/**
 * Mission Control launcher — a single compact round button, anchored to the
 * inline-end bottom corner (bottom-right in LTR, bottom-left in RTL).
 *
 * The ring shows verified delivery progress; the badge counts critical
 * blockers. Everything else lives in the panel — the launcher stays out of
 * the content's way (48px, no card, no overlap with page content).
 * Bilingual title/aria (D24): the launcher is part of the product surface.
 */
export function MissionControlWidget({
  overview,
  onOpen,
}: {
  overview: OverviewPayload | null;
  onOpen: () => void;
}) {
  const lang = useNexora((s) => s.lang);
  if (!overview) return null;

  const ar = lang === "ar";
  const { product, dimensions, blockers, gates, needsReview } = overview;
  const critical = blockers.critical;
  const verification = dimensions.verification.percent;

  const statusWord = productStatusWord(product.status, lang);

  const title = [
    ar ? `${product.name} — مركز التحكم` : `${product.name} — Mission Control`,
    statusWord,
    ar
      ? `مُتحقَّق ${pct(lang, verification)}`
      : `verified ${verification}%`,
    ar
      ? `البوابات ${localDigits(lang, gates.passed)}/${localDigits(lang, gates.mandatoryTotal)}${needsReview ? " · مراجعة" : ""}`
      : `gates ${gates.passed}/${gates.mandatoryTotal}${needsReview ? " · review" : ""}`,
    critical > 0
      ? ar
        ? `${localDigits(lang, critical)} ${arNoun(critical, "معطّل حرج", "معطّلات حرجة", "معطّلًا حرجًا")}`
        : `${critical} critical blockers`
      : ar
        ? "لا معطّلات حرجة"
        : "no critical blockers",
    ...(product.lastReconciledAt
      ? [ar ? `آخر مطابقة ${timeAgo(product.lastReconciledAt, lang)}` : `updated ${timeAgo(product.lastReconciledAt, lang)}`]
      : []),
  ].join(" · ");

  const R = 15;
  const C = 2 * Math.PI * R;
  const arc = (C * verification) / 100;

  return (
    <button
      type="button"
      onClick={onOpen}
      title={title}
      aria-label={
        ar
          ? `فتح مركز التحكم — ${statusWord}. مُتحقَّق ${pct(lang, verification)}، ${localDigits(lang, critical)} ${critical > 0 ? arNoun(critical, "معطّل حرج", "معطّلات حرجة", "معطّلًا حرجًا") : "معطّلات حرجة"}.`
          : `Open Mission Control — ${statusWord}. Verified ${verification}%, ${critical} critical blockers.`
      }
      data-testid="mc-widget"
      className="fixed bottom-[calc(3rem+env(safe-area-inset-bottom))] end-4 z-40 flex size-12 items-center justify-center rounded-full border border-border bg-card elev-2 transition-transform hover:scale-105 active:scale-95 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/60 motion-reduce:transition-none motion-reduce:hover:scale-100 motion-reduce:active:scale-100 md:end-5"
    >
      <svg viewBox="0 0 36 36" className="absolute inset-0 size-12 -rotate-90" aria-hidden="true">
        <circle cx="18" cy="18" r={R} fill="none" strokeWidth="2.5" className="stroke-muted" />
        <circle
          cx="18"
          cy="18"
          r={R}
          fill="none"
          strokeWidth="2.5"
          strokeLinecap="round"
          className={cn(
            critical > 0 ? "stroke-red-500" : product.status === "PRODUCTION_READY" ? "stroke-emerald-500" : "stroke-primary/70"
          )}
          strokeDasharray={`${arc} ${C - arc}`}
        />
      </svg>
      <Radar className="relative h-[18px] w-[18px] text-foreground/70" aria-hidden="true" />
      {critical > 0 && (
        <span
          className="absolute -end-0.5 -top-0.5 flex h-4.5 min-w-4.5 items-center justify-center rounded-full bg-red-600 px-1 text-[10px] font-bold text-white ring-2 ring-card"
          aria-hidden="true"
        >
          {localDigits(lang, critical)}
        </span>
      )}
    </button>
  );
}
