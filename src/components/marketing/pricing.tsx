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

import { Reveal } from "./reveal";
import { SectionHeading } from "./section-heading";

/**
 * PRICING (#pricing) — three deployment tiers with honest economics:
 * there is no seat pricing and no self-serve checkout in the product, so
 * every tier reads "Private deployment — pricing on request". Feature lists
 * name real modules only. "Request access" resolves to /app until a real
 * destination exists (UX-RESEARCH.md §10 Q5 — labeled open item).
 */
const TIERS = [
  {
    name: "Operator",
    price: "Private deployment",
    priceNote: "Pricing on request",
    description:
      "A single principal running a private deployment on their own database.",
    features: [
      "Command Center dashboard",
      "Inbox with zero-manual capture",
      "Opportunities with evidence workflow",
      "Nexora AI assistant",
      "Action Center tasks",
    ],
    cta: "Launch the app",
    featured: false,
  },
  {
    name: "Network",
    price: "Private deployment",
    priceNote: "Pricing on request",
    description:
      "Two principals plus the connectors around them — the full matching pipeline.",
    features: [
      "Everything in Operator, plus:",
      "Shared & private visibility, enforced server-side",
      "Deterministic matching engine with explanations",
      "Introductions within two hops",
      "Deal Room with append-only commission ledger",
    ],
    cta: "Launch the app",
    featured: true,
  },
  {
    name: "Institutional",
    price: "Custom deployment",
    priceNote: "Pricing on request",
    description:
      "Custom and on-premises deployments for organizations that need the official path.",
    features: [
      "Everything in Network, plus:",
      "On-premises / self-hosted infrastructure",
      "Official WhatsApp Cloud API integration",
      "Mission Control delivery verification",
      "Tailored integrations and support",
    ],
    cta: "Request access",
    featured: false,
  },
] as const;

export function Pricing() {
  return (
    <section
      id="pricing"
      aria-labelledby="pricing-title"
      className="relative scroll-mt-24"
    >
      <div className="mx-auto w-full max-w-6xl px-4 py-20 sm:px-6 md:px-8 md:py-28">
        <SectionHeading
          eyebrow="Pricing"
          title="Deployed privately. Priced per network."
          description="NEXORA is not a seat-based product. It is deployed privately for a small number of principals — the economics follow the deployment, not the headcount."
          className="pb-12"
        />
        <h2 id="pricing-title" className="sr-only">
          Pricing
        </h2>

        <div className="grid grid-cols-1 gap-4 md:grid-cols-3 md:gap-5">
          {TIERS.map((tier, index) => (
            <Reveal key={tier.name} delay={index * 0.08} className="h-full">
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
                    <CardTitle className="text-base font-semibold tracking-tight">
                      {tier.name}
                    </CardTitle>
                    {tier.featured ? (
                      <Badge className="rounded-full px-2.5 text-[10px] font-semibold tracking-[0.08em] uppercase">
                        Recommended
                      </Badge>
                    ) : null}
                  </div>
                  <CardDescription className="text-[13px] leading-relaxed">
                    {tier.description}
                  </CardDescription>
                </CardHeader>
                <CardContent className="flex flex-1 flex-col gap-4">
                  <div className="flex flex-col">
                    <span className="font-mono text-sm font-semibold text-foreground">
                      {tier.price}
                    </span>
                    <span className="text-xs text-muted-foreground">
                      {tier.priceNote}
                    </span>
                  </div>
                  <Separator />
                  <ul className="flex flex-col gap-2.5">
                    {tier.features.map((feature) => (
                      <li key={feature} className="flex items-start gap-2.5">
                        <Check
                          aria-hidden="true"
                          className="mt-0.5 size-4 shrink-0 text-teal"
                        />
                        <span className="text-[13px] leading-relaxed text-muted-foreground">
                          {feature}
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
                    <Link href="/app">
                      {tier.cta}
                      <ArrowRight className="size-4" aria-hidden="true" />
                    </Link>
                  </Button>
                </CardFooter>
              </Card>
            </Reveal>
          ))}
        </div>

        <Reveal delay={0.1}>
          <p className="pt-6 text-center font-mono text-[11px] tracking-[0.14em] text-muted-foreground uppercase">
            Private deployment · two principals today · Riyadh
          </p>
        </Reveal>
      </div>
    </section>
  );
}
