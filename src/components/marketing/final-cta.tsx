"use client";

import Link from "next/link";
import { ArrowRight } from "lucide-react";

import { Button } from "@/components/ui/button";
import { cn } from "cn";

import { copy } from "./copy";
import { useLang } from "./lang";
import { Reveal } from "./reveal";

/**
 * FINAL CTA — one sentence, one action, one glow. Same teal atmosphere as
 * the rest of the page; blob and dot grid are aria-hidden decoration.
 */
export function FinalCta() {
  const { lang, isAr } = useLang();

  return (
    <section aria-labelledby="cta-title" className="relative overflow-hidden">
      <div className="mx-auto w-full max-w-6xl px-4 py-20 sm:px-6 md:px-8 md:py-28">
        <Reveal>
          <div className="relative flex flex-col items-center gap-6 overflow-hidden rounded-3xl border border-border bg-card px-6 py-16 text-center sm:px-12 md:py-20">
            <div
              aria-hidden="true"
              className="animate-nx-drift pointer-events-none absolute -top-24 start-1/2 size-72 rounded-full bg-teal/20 blur-3xl"
            />
            <div
              aria-hidden="true"
              className="pointer-events-none absolute inset-0 bg-[radial-gradient(var(--border)_1px,transparent_1px)] bg-[size:20px_20px] opacity-50 [mask-image:radial-gradient(ellipse_60%_60%_at_50%_40%,black,transparent)]"
            />
            <h2
              id="cta-title"
              className={cn(
                "relative mx-auto max-w-2xl text-3xl font-semibold text-balance sm:text-4xl md:text-5xl",
                !isAr && "tracking-tight"
              )}
            >
              {copy.ctaTitle[lang]}
            </h2>
            <p className="relative mx-auto max-w-xl text-base leading-relaxed text-muted-foreground">
              {copy.ctaSub[lang]}
            </p>
            <Button
              asChild
              className="relative h-12 rounded-lg px-6 text-sm font-medium shadow-sm"
            >
              <Link href="/app">
                {copy.ctaButton[lang]}
                <ArrowRight
                  aria-hidden="true"
                  className="size-4 rtl:-scale-x-100"
                />
              </Link>
            </Button>
            <p className="relative mt-1 text-xs text-muted-foreground">
              {copy.ctaNote[lang]}
            </p>
          </div>
        </Reveal>
      </div>
    </section>
  );
}
