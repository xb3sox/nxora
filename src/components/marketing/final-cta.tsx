"use client";

import Link from "next/link";
import { ArrowRight, ArrowUpRight } from "lucide-react";

import { BorderBeam, DotPattern } from "@/components/motion/decor";
import { Button } from "@/components/ui/button";

import { ACCESS_MAILTO, copy } from "./copy";
import { useLang } from "./lang";
import { Reveal } from "./reveal";
import { SectionHeading } from "./section-heading";

/**
 * FINAL CTA — the closing moment, mirroring the hero: one bordered card,
 * one sentence, one action. Standard theme tokens hold in both site themes.
 * Secondary link routes to the partners' real contact inbox.
 */
export function FinalCta() {
  const { lang } = useLang();

  return (
    <section
      id="get-started"
      aria-labelledby="cta-title"
      className="relative scroll-mt-24 overflow-hidden"
    >
      <div className="mx-auto w-full max-w-[1280px] px-4 py-16 sm:px-6 md:px-8 md:py-24">
        <Reveal>
          <div className="relative flex flex-col items-center gap-6 overflow-hidden rounded-2xl border border-border bg-card px-6 py-16 text-center sm:px-12 md:py-20">
            {/* Closing-moment texture — the hero's whisper, echoed (audit #12). */}
            <div aria-hidden="true" className="absolute inset-0 rounded-[inherit]">
              <DotPattern className="dots-fade" spacing={26} />
            </div>
            <BorderBeam className="[--beam-color:var(--beam-accent)] [--beam-duration:11000ms]" />
            <SectionHeading
              id="cta-title"
              eyebrow={copy.ctaNote[lang]}
              title={copy.ctaTitle[lang]}
              description={copy.ctaSub[lang]}
              align="center"
              display
            />

            <div className="flex flex-wrap items-center justify-center gap-4">
              <Button
                asChild
                className="press h-11 rounded-lg bg-primary px-6 text-sm font-semibold hover:bg-primary/90"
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
