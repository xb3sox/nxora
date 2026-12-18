"use client";

import Link from "next/link";
import { Check } from "lucide-react";

import { Button } from "@/components/ui/button";
import { cn } from "cn";

import { ACCESS_MAILTO, PRICING_FEATURES, copy } from "./copy";
import { useLang } from "./lang";
import { Reveal } from "./reveal";
import { SectionHeading } from "./section-heading";

/**
 * PRICING (#pricing) — one honest plan: beta access is free for invited
 * partners. Larger teams get a quiet "talk to us" link. No invented checkout.
 */
export function Pricing() {
  const { lang, isAr } = useLang();

  return (
    <section id="pricing" aria-labelledby="pricing-title" className="relative scroll-mt-24 border-t border-border">
      <div className="mx-auto grid w-full max-w-[1280px] gap-10 px-4 py-16 sm:px-6 md:px-8 md:py-24 lg:grid-cols-2 lg:gap-20">
        <SectionHeading id="pricing-title" title={copy.pricingTitle[lang]} description={copy.pricingDesc[lang]} />
        <Reveal>
          <div className="flex flex-col gap-6 rounded-xl border border-border bg-card p-6 sm:p-8">
            <p className={cn("text-2xl font-semibold text-foreground", isAr && "font-arabic")}>
              {copy.pricingPrice[lang]}
            </p>
            <ul className="flex flex-col gap-3">
              {PRICING_FEATURES.map((feature) => (
                <li key={feature.en} className="flex items-start gap-3">
                  <Check aria-hidden="true" className="mt-0.5 size-4 shrink-0 text-emerald-700 dark:text-emerald-400" />
                  <span className={cn("text-sm leading-relaxed text-muted-foreground", isAr && "font-arabic")}>
                    {feature[lang]}
                  </span>
                </li>
              ))}
            </ul>
            <div className="flex flex-wrap items-center gap-2">
              <Button asChild variant="outline" className="h-11 rounded-lg px-5 text-sm font-medium">
                <Link href="/app">{copy.navCta[lang]}</Link>
              </Button>
              <Button asChild variant="ghost" className="h-11 rounded-lg px-4 text-sm font-medium text-muted-foreground hover:text-foreground">
                <a href={ACCESS_MAILTO}>{copy.pricingTeams[lang]}</a>
              </Button>
            </div>
          </div>
        </Reveal>
      </div>
    </section>
  );
}
