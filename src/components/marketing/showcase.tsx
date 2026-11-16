"use client";

import { ArrowUpRight } from "lucide-react";

import { Badge } from "@/components/ui/badge";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { cn } from "cn";

import { Reveal } from "./reveal";
import { SectionHeading } from "./section-heading";
import { EvidenceChip, IllustrativeTag, VoiceNoteBubble } from "./mockups";

/**
 * PRODUCT SHOWCASE — two side-by-side mockups of real UI states: the Inbox
 * capture flow (voice note → transcript → extracted task) and an Opportunity
 * card (structured request + evidence chips + explainable match row).
 * Sample data is labeled "Illustrative".
 */
export function Showcase() {
  return (
    <section aria-labelledby="showcase-title" className="relative">
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-x-0 top-1/4 -z-10 h-96 bg-[radial-gradient(ellipse_50%_50%_at_50%_50%,var(--teal),transparent)] opacity-[0.07]"
      />
      <div className="mx-auto w-full max-w-6xl px-4 py-20 sm:px-6 md:px-8 md:py-28">
        <SectionHeading
          eyebrow="Inside the app"
          title="A voice note at midnight becomes a structured opportunity."
          description="No re-typing, no copy-paste between chat and CRM. The capture keeps its source, and the AI output waits for a human verdict."
          className="pb-12"
        />
        <h2 id="showcase-title" className="sr-only">
          Product showcase
        </h2>

        <div className="grid grid-cols-1 gap-4 md:grid-cols-2 md:gap-6">
          {/* (a) Inbox — voice note flow */}
          <Reveal>
            <Card className="h-full rounded-3xl border-border/80 shadow-md transition-[transform,box-shadow] duration-300 hover:-translate-y-1 hover:shadow-lg">
              <CardHeader>
                <div className="flex items-center justify-between gap-2">
                  <CardTitle className="font-mono text-[11px] tracking-[0.16em] text-muted-foreground uppercase">
                    Inbox · WhatsApp
                  </CardTitle>
                  <IllustrativeTag />
                </div>
                <CardDescription className="text-sm">
                  Capture lands with its original content preserved and a
                  source reference attached.
                </CardDescription>
              </CardHeader>
              <CardContent className="flex flex-col gap-3">
                <div className="flex items-center gap-2">
                  <span className="flex size-7 items-center justify-center rounded-full border border-border bg-background font-mono text-[10px] font-semibold text-muted-foreground">
                    س
                  </span>
                  <span className="text-xs text-muted-foreground">
                    Group · Partners — Riyadh
                  </span>
                </div>
                <VoiceNoteBubble className="max-w-[92%]" />
                <div className="flex items-start gap-2 rounded-xl border border-border/70 bg-muted/40 p-3">
                  <EvidenceChip score={87} className="mt-0.5 shrink-0" />
                  <p className="text-[11px] leading-relaxed text-muted-foreground">
                    Confidence is informational only — the fact stays
                    UNVERIFIED until reviewed.
                  </p>
                </div>
              </CardContent>
            </Card>
          </Reveal>

          {/* (b) Opportunity — structured request + match */}
          <Reveal delay={0.08}>
            <Card className="h-full rounded-3xl border-border/80 shadow-md transition-[transform,box-shadow] duration-300 hover:-translate-y-1 hover:shadow-lg">
              <CardHeader>
                <div className="flex items-center justify-between gap-2">
                  <CardTitle className="font-mono text-[11px] tracking-[0.16em] text-muted-foreground uppercase">
                    Opportunity · Buyer
                  </CardTitle>
                  <IllustrativeTag />
                </div>
                <CardDescription className="text-sm">
                  Structured requirements, evidence trail and an explainable
                  match — in one card.
                </CardDescription>
              </CardHeader>
              <CardContent className="flex flex-col gap-3">
                <div className="flex flex-col gap-1.5 rounded-xl border border-border/70 bg-background p-3.5">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-sm font-medium text-foreground">
                      Industrial equipment — Riyadh
                    </span>
                    <Badge
                      variant="outline"
                      className="h-5 rounded-full px-1.5 font-mono text-[9px] tracking-wider text-muted-foreground"
                    >
                      BUYER
                    </Badge>
                  </div>
                  <dl className="grid grid-cols-2 gap-2 pt-1">
                    <div className="flex flex-col">
                      <dt className="font-mono text-[9px] tracking-[0.14em] text-muted-foreground uppercase">
                        Budget
                      </dt>
                      <dd className="font-mono text-xs font-semibold tabular-nums text-foreground">
                        SAR 800,000
                      </dd>
                    </div>
                    <div className="flex flex-col">
                      <dt className="font-mono text-[9px] tracking-[0.14em] text-muted-foreground uppercase">
                        Location
                      </dt>
                      <dd className="font-mono text-xs font-semibold tabular-nums text-foreground">
                        Riyadh, SA
                      </dd>
                    </div>
                  </dl>
                  <div className="flex flex-wrap gap-1.5 pt-1">
                    <EvidenceChip score={87} />
                    <EvidenceChip score={64} />
                    <EvidenceChip label="VERIFIED" verified />
                  </div>
                </div>
                <div
                  className={cn(
                    "flex items-center justify-between gap-2 rounded-xl border border-teal/30 bg-teal/5 p-3.5"
                  )}
                >
                  <div className="flex flex-col gap-0.5">
                    <span className="font-mono text-sm font-semibold tabular-nums text-foreground">
                      Match 92 · Seller — Jeddah
                    </span>
                    <span className="text-[11px] text-muted-foreground">
                      Reasons: category compatibility · budget alignment ·
                      location
                    </span>
                  </div>
                  <ArrowUpRight
                    className="size-4 shrink-0 text-teal"
                    aria-hidden="true"
                  />
                </div>
                <p className="text-[11px] leading-relaxed text-muted-foreground">
                  Matches stay suggested until a principal accepts or dismisses
                  — a decision is never made silently.
                </p>
              </CardContent>
            </Card>
          </Reveal>
        </div>
      </div>
    </section>
  );
}
