"use client";

import Link from "next/link";
import { ArrowRight, Check } from "lucide-react";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardFooter,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Separator } from "@/components/ui/separator";
import { cn } from "cn";
import { staggerCards } from "@/lib/motion";

import { ACCESS_MAILTO, TIERS, copy } from "./copy";
import { useLang } from "./lang";
import { Reveal } from "./reveal";
import { SectionHeading } from "./section-heading";

/**
 * PRICING (#pricing) — three tiers, honest economics: NEXORA runs as a
 * private network and beta access is free for invited partners, so prices
 * say exactly that. No seat pricing, no invented checkout.
 */
export function Pricing() {
  const { lang, isAr } = useLang();

  return (
    <section
      id="pricing"
      aria-labelledby="pricing-title"
      className="relative scroll-mt-24"
    >
      <div className="mx-auto w-full max-w-6xl px-4 py-16 sm:px-6 md:px-8 md:py-24">
        <SectionHeading
          id="pricing-title"
          index={8}
          eyebrow={copy.pricingEyebrow[lang]}
          title={copy.pricingTitle[lang]}
          description={copy.pricingDesc[lang]}
          className="pb-12"
        />

        <div className="grid grid-cols-1 gap-4 md:grid-cols-3 md:gap-5">
          {TIERS.map((tier, index) => (
            <Reveal key={tier.id} delay={staggerCards(index)} className="h-full">
              <Card
                className={cn(
                  "h-full rounded-3xl",
                  tier.featured
                    ? "border-teal/40 shadow-[0_0_0_1px_var(--teal),0_16px_48px_-24px_var(--teal)]"
                    : "surface-card"
                )}
              >
                <CardHeader>
                  <div className="flex items-center justify-between gap-2">
                    <CardTitle
                      className={cn(
                        "text-base font-semibold",
                        !isAr && "tracking-tight",
                        isAr && "font-arabic"
                      )}
                    >
                      {tier.name[lang]}
                    </CardTitle>
                    {tier.featured ? (
                      <Badge
                        className={cn(
                          "rounded-full border border-teal/40 bg-teal/10 px-2.5 text-[10px] font-semibold text-teal-strong",
                          !isAr && "uppercase tracking-[0.08em]",
                          isAr && "font-arabic"
                        )}
                      >
                        {copy.pricingRecommended[lang]}
                      </Badge>
                    ) : null}
                  </div>
                  <CardDescription
                    className={cn("text-[13px] leading-relaxed", isAr && "font-arabic")}
                  >
                    {tier.desc[lang]}
                  </CardDescription>
                </CardHeader>
                <CardContent className="flex flex-1 flex-col gap-4">
                  <span
                    className={cn("text-lg font-semibold text-foreground", isAr && "font-arabic")}
                  >
                    {tier.price[lang]}
                  </span>
                  <Separator />
                  <ul className="flex flex-col gap-2.5">
                    {tier.features.map((feature) => (
                      <li key={feature.en} className="flex items-start gap-2.5">
                        <Check
                          aria-hidden="true"
                          className="mt-0.5 size-4 shrink-0 text-teal"
                        />
                        <span
                          className={cn(
                            "text-[13px] leading-relaxed text-muted-foreground",
                            isAr && "font-arabic"
                          )}
                        >
                          {feature[lang]}
                        </span>
                      </li>
                    ))}
                  </ul>
                </CardContent>
                <CardFooter className="bg-transparent">
                  <Button
                    asChild
                    variant={tier.featured ? "default" : "outline"}
                    className="press h-11 w-full rounded-lg text-sm font-medium"
                  >
                    {/* Private network: featured tier opens the app, the org
                        tier routes to the partners' real contact inbox. */}
                    <Link
                      href={tier.featured ? "/app" : ACCESS_MAILTO}
                      className="group/cta"
                    >
                      {tier.cta[lang]}
                      <ArrowRight
                        aria-hidden="true"
                        className="size-4 transition-transform duration-200 group-hover/cta:translate-x-0.5 rtl:-scale-x-100 rtl:group-hover/cta:-translate-x-0.5"
                      />
                    </Link>
                  </Button>
                </CardFooter>
              </Card>
            </Reveal>
          ))}
        </div>

        <Reveal delay={staggerCards(3)}>
          <p
            className={cn(
              "pt-6 text-center text-xs text-muted-foreground",
              isAr && "font-arabic"
            )}
          >
            {copy.pricingFootnote[lang]}
          </p>
        </Reveal>
      </div>
    </section>
  );
}
