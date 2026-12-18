"use client";

import Link from "next/link";
import { ArrowRight } from "lucide-react";

import { Button } from "@/components/ui/button";

import { ACCESS_MAILTO, copy } from "./copy";
import { useLang } from "./lang";
import { Reveal } from "./reveal";
import { SectionHeading } from "./section-heading";

/** FINAL CTA — one sentence, one filled action, one quiet link. */
export function FinalCta() {
  const { lang } = useLang();

  return (
    <section id="get-started" aria-labelledby="cta-title" className="relative scroll-mt-24 border-t border-border">
      <div className="mx-auto flex w-full max-w-[1280px] flex-col items-center gap-8 px-4 py-20 text-center sm:px-6 md:px-8 md:py-28">
        <SectionHeading id="cta-title" title={copy.ctaTitle[lang]} description={copy.ctaSub[lang]} align="center" />
        <Reveal className="flex flex-wrap items-center justify-center gap-2">
          <Button asChild className="h-11 rounded-lg px-6 text-sm font-semibold">
            <Link href="/app">
              {copy.ctaButton[lang]}
              <ArrowRight aria-hidden="true" className="size-4 rtl:-scale-x-100" />
            </Link>
          </Button>
          <Button asChild variant="ghost" className="h-11 rounded-lg px-4 text-sm font-medium text-muted-foreground hover:text-foreground">
            <a href={ACCESS_MAILTO}>{copy.footerRequestAccess[lang]}</a>
          </Button>
        </Reveal>
      </div>
    </section>
  );
}
