"use client";

import Link from "next/link";
import { ArrowRight, ArrowUpRight } from "lucide-react";

import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";

import { ACCESS_MAILTO, copy } from "./copy";
import { useLang } from "./lang";
import { Reveal } from "./reveal";

/**
 * FINAL CTA — the closing moment, mirroring the hero: one bordered card,
 * one sentence, one action. Standard theme tokens hold in both site themes.
 * Secondary link routes to the partners' real contact inbox.
 */
export function FinalCta() {
  const { lang, isAr } = useLang();

  return (
    <section aria-labelledby="cta-title" className="relative overflow-hidden">
      <div className="mx-auto w-full max-w-6xl px-4 py-16 sm:px-6 md:px-8 md:py-24">
        <Reveal>
          <div className="flex flex-col items-center gap-6 rounded-3xl border border-border bg-card px-6 py-16 text-center sm:px-12 md:py-20">
            <span
              className={cn(
                "text-muted-foreground",
                isAr
                  ? "font-arabic text-xs font-semibold"
                  : "font-mono text-[11px] font-medium uppercase tracking-[0.16em]"
              )}
            >
              {copy.ctaNote[lang]}
            </span>

            <h2
              id="cta-title"
              className={cn(
                "mx-auto max-w-2xl text-balance text-foreground",
                isAr
                  ? "font-arabic text-3xl font-bold leading-[1.3] sm:text-4xl md:text-[2.9rem]"
                  : "text-4xl font-semibold leading-[1.1] tracking-tight sm:text-5xl md:text-[3.4rem] md:leading-[1.08]"
              )}
            >
              {copy.ctaTitle[lang]}
            </h2>
            <p
              className={cn(
                "mx-auto max-w-xl text-base leading-relaxed text-muted-foreground sm:text-lg",
                isAr && "font-arabic"
              )}
            >
              {copy.ctaSub[lang]}
            </p>

            <div className="flex flex-wrap items-center justify-center gap-4">
              <Button
                asChild
                className="press h-12 rounded-lg bg-primary px-6 text-sm font-semibold hover:bg-primary/90"
              >
                <Link href="/app" className="group/cta">
                  {copy.ctaButton[lang]}
                  <ArrowRight
                    aria-hidden="true"
                    className="size-4 transition-transform duration-200 group-hover/cta:translate-x-0.5 rtl:-scale-x-100 rtl:group-hover/cta:-translate-x-0.5"
                  />
                </Link>
              </Button>
              <a
                href={ACCESS_MAILTO}
                className="group/link inline-flex min-h-11 items-center gap-1.5 rounded-lg px-2 text-sm font-medium text-muted-foreground underline-offset-4 transition-colors outline-none hover:text-foreground hover:underline focus-visible:ring-2 focus-visible:ring-ring/50"
              >
                {copy.footerRequestAccess[lang]}
                <ArrowUpRight
                  aria-hidden="true"
                  className="size-4 transition-transform duration-200 group-hover/link:-translate-y-0.5 group-hover/link:translate-x-0.5"
                />
              </a>
            </div>
          </div>
        </Reveal>
      </div>
    </section>
  );
}
