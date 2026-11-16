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

import { TIERS, copy } from "./copy";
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
      <div className="mx-auto w-full max-w-6xl px-4 py-20 sm:px-6 md:px-8 md:py-28">
        <SectionHeading
          eyebrow={copy.pricingEyebrow[lang]}
          title={copy.pricingTitle[lang]}
          description={copy.pricingDesc[lang]}
          className="pb-12"
        />
        <h2 id="pricing-title" className="sr-only">
          {copy.navPricing[lang]}
        </h2>

        <div className="grid grid-cols-1 gap-4 md:grid-cols-3 md:gap-5">
          {TIERS.map((tier, index) => (
            <Reveal key={tier.id} delay={index * 0.08} className="h-full">
              <Card
                className={cn(
                  "h-full rounded-3xl transition-[transform,box-shadow] duration-300 hover:-translate-y-1 hover:shadow-lg",
                  tier.featured
                    ? "border-teal/40 shadow-[0_0_0_1px_var(--teal),0_16px_48px_-24px_var(--teal)]"
                    : "border-border/80 shadow-md"
                )}
              >
                <CardHeader>
                  <div className="flex items-center justify-between gap-2">
                    <CardTitle
                      className={cn(
                        "text-base font-semibold",
                        !isAr && "tracking-tight"
                      )}
                    >
                      {tier.name[lang]}
                    </CardTitle>
                    {tier.featured ? (
                      <Badge
                        className={cn(
                          "rounded-full px-2.5 text-[10px] font-semibold",
                          !isAr && "uppercase tracking-[0.08em]"
                        )}
                      >
                        {copy.pricingRecommended[lang]}
                      </Badge>
                    ) : null}
                  </div>
                  <CardDescription className="text-[13px] leading-relaxed">
                    {tier.desc[lang]}
                  </CardDescription>
                </CardHeader>
                <CardContent className="flex flex-1 flex-col gap-4">
                  <span className="text-lg font-semibold text-foreground">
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
                        <span className="text-[13px] leading-relaxed text-muted-foreground">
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
                    className="h-11 w-full rounded-lg text-sm font-medium"
                  >
                    {/* Private network: featured tier opens the app, the org
                        tier routes to the partners' real contact inbox. */}
                    <Link
                      href={
                        tier.featured
                          ? "/app"
                          : "mailto:basem@nexora.sa?cc=ibrahem@nexora.sa&subject=NEXORA%20access%20request"
                      }
                    >
                      {tier.cta[lang]}
                      <ArrowRight
                        aria-hidden="true"
                        className="size-4 rtl:-scale-x-100"
                      />
                    </Link>
                  </Button>
                </CardFooter>
              </Card>
            </Reveal>
          ))}
        </div>

        <Reveal delay={0.1}>
          <p className="pt-6 text-center text-xs text-muted-foreground">
            {copy.pricingFootnote[lang]}
          </p>
        </Reveal>
      </div>
    </section>
  );
}
