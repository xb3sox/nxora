"use client";

import Link from "next/link";
import { ArrowRight, ArrowUpRight } from "lucide-react";

import { Button } from "@/components/ui/button";
import { cn } from "cn";

import { ACCESS_MAILTO, copy } from "./copy";
import { useLang } from "./lang";
import { Reveal } from "./reveal";

/**
 * FINAL CTA — a full-width Midnight Navy band with a teal/blue aurora glow
 * (6–8%), dot grid, one sentence, one action. Self-contained color palette
 * (explicit white/navy text) so it holds in both site themes. Secondary
 * link routes to the partners' real contact inbox.
 */
export function FinalCta() {
  const { lang, isAr } = useLang();

  return (
    <section aria-labelledby="cta-title" className="relative overflow-hidden">
      <div className="mx-auto w-full max-w-6xl px-4 py-16 sm:px-6 md:px-8 md:py-24">
        <Reveal>
          <div className="relative flex flex-col items-center gap-6 overflow-hidden rounded-3xl border border-white/10 bg-navy px-6 py-16 text-center sm:px-12 md:py-20">
            {/* Aurora — teal + blue fields at 6–8%, slow drift */}
            <div aria-hidden="true" className="pointer-events-none absolute inset-0">
              <div className="animate-nx-drift absolute -top-24 start-[12%] size-72 rounded-full bg-teal/[0.07] blur-3xl" />
              <div className="animate-nx-drift absolute -bottom-28 end-[10%] size-80 rounded-full bg-blue/[0.08] blur-3xl" />
              <div className="absolute inset-0 bg-[radial-gradient(rgb(255_255_255/0.07)_1px,transparent_1px)] bg-[size:20px_20px] opacity-60 [mask-image:radial-gradient(ellipse_60%_60%_at_50%_40%,black,transparent)]" />
            </div>

            <span
              className={cn(
                "relative text-white/60",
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
                "relative mx-auto max-w-2xl text-3xl font-semibold text-balance text-white sm:text-4xl md:text-5xl",
                isAr
                  ? "font-arabic font-bold md:leading-[1.3]"
                  : "tracking-display md:leading-[1.15]"
              )}
            >
              {copy.ctaTitle[lang]}
            </h2>
            <p
              className={cn(
                "relative mx-auto max-w-xl text-base leading-relaxed text-white/70",
                isAr && "font-arabic"
              )}
            >
              {copy.ctaSub[lang]}
            </p>

            <div className="relative flex flex-wrap items-center justify-center gap-4">
              <Button
                asChild
                className="press h-12 rounded-lg bg-teal px-6 text-sm font-medium text-navy shadow-[0_8px_24px_-8px_rgb(54_183_160_/_0.5)] hover:bg-teal/90"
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
                className="group/link inline-flex min-h-11 items-center gap-1.5 rounded-lg px-2 text-sm font-medium text-white/70 underline-offset-4 transition-colors outline-none hover:text-white hover:underline focus-visible:ring-3 focus-visible:ring-white/40"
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
