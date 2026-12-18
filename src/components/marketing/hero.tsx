"use client";

import Link from "next/link";
import { ArrowRight, ChevronRight } from "lucide-react";

import { Button } from "@/components/ui/button";
import { cn } from "cn";

import { copy } from "./copy";
import { useLang } from "./lang";

/** Sample rows in the simplified app's list pattern: dot · title · meta · amount. */
const SAMPLE_ROWS = [
  { title: copy.heroRow1Title, meta: copy.heroRow1Meta, amount: copy.heroRow1Amount, matched: true },
  { title: copy.heroRow2Title, meta: copy.heroRow2Meta, amount: copy.heroRow2Amount, matched: true },
  { title: copy.heroRow3Title, meta: copy.heroRow3Meta, amount: copy.heroRow3Amount, matched: false },
] as const;

/**
 * HERO — one headline, one sentence, one filled CTA, one quiet link and a
 * single product visual: three rows from the app's Opportunities list.
 */
export function Hero() {
  const { lang, isAr } = useLang();

  return (
    <section aria-labelledby="hero-title" className="relative">
      <div className="mx-auto grid w-full max-w-[1280px] items-center gap-12 px-4 py-16 sm:px-6 md:px-8 md:py-24 lg:grid-cols-[minmax(0,1fr)_minmax(0,28rem)] lg:gap-20 lg:py-28">
        <div className="mkt-enter flex flex-col items-start gap-6">
          <h1
            id="hero-title"
            className={cn(
              "max-w-xl text-balance text-foreground",
              isAr
                ? "font-arabic text-[clamp(2.25rem,5vw,3.5rem)] font-bold leading-[1.25]"
                : "text-[clamp(2.5rem,5.5vw,4.25rem)] font-semibold leading-[1.06] tracking-[-0.02em]"
            )}
          >
            {copy.heroTitle[lang]}
          </h1>
          <p
            className={cn(
              "max-w-md text-pretty text-base leading-relaxed text-muted-foreground sm:text-lg",
              isAr && "font-arabic"
            )}
          >
            {copy.heroSub[lang]}
          </p>
          <div className="flex flex-wrap items-center gap-2 pt-2">
            <Button asChild className="h-11 rounded-lg px-6 text-sm font-semibold">
              <Link href="/app">
                {copy.heroCtaPrimary[lang]}
                <ArrowRight aria-hidden="true" className="size-4 rtl:-scale-x-100" />
              </Link>
            </Button>
            <Button
              asChild
              variant="ghost"
              className="h-11 rounded-lg px-4 text-sm font-medium text-muted-foreground hover:text-foreground"
            >
              <a href="#product">{copy.heroCtaSecondary[lang]}</a>
            </Button>
          </div>
        </div>

        <div
          role="img"
          aria-label={copy.heroVisualLabel[lang]}
          className="mkt-enter w-full overflow-hidden rounded-xl border border-border bg-card [animation-delay:120ms]"
        >
          <div className="flex items-center justify-between gap-3 border-b border-border px-4 py-3">
            <span className={cn("text-sm font-medium text-foreground", isAr && "font-arabic")}>
              {copy.heroVisualTitle[lang]}
            </span>
            <span className={cn("text-xs text-muted-foreground", isAr && "font-arabic")}>
              {copy.visSample[lang]}
            </span>
          </div>
          <ul className="divide-y divide-border" aria-hidden="true">
            {SAMPLE_ROWS.map((row) => (
              <li key={row.title.en} className="flex items-center gap-3 px-4 py-3.5">
                <span
                  className={cn(
                    "size-2 shrink-0 rounded-full",
                    row.matched ? "bg-emerald-600" : "bg-foreground"
                  )}
                />
                <div className="min-w-0 flex-1">
                  <p className={cn("truncate text-sm font-medium text-foreground", isAr && "font-arabic")}>
                    {row.title[lang]}
                  </p>
                  <p className={cn("truncate text-xs text-muted-foreground", isAr && "font-arabic")}>
                    {row.meta[lang]}
                  </p>
                </div>
                <span className={cn("tnum shrink-0 text-xs text-foreground", isAr && "font-arabic")}>
                  {row.amount[lang]}
                </span>
                <ChevronRight className="size-4 shrink-0 text-muted-foreground rtl:-scale-x-100" />
              </li>
            ))}
          </ul>
        </div>
      </div>
    </section>
  );
}
