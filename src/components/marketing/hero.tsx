"use client";

import Link from "next/link";
import {
  ArrowRight,
  Handshake,
  Inbox,
  ShieldCheck,
  Sparkles,
} from "lucide-react";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { cn } from "cn";

import { Reveal } from "./reveal";
import {
  EvidenceChip,
  IllustrativeTag,
  MockupHeader,
  StatTile,
} from "./mockups";

/**
 * HERO — the zero-manual-entry promise, with a miniature Command Center
 * mockup built in real HTML/CSS. Sample numbers are labeled "Illustrative":
 * they show what the UI looks like, they are not traction (UX-RESEARCH.md §9).
 */
export function Hero() {
  return (
    <section
      id="product"
      aria-labelledby="hero-title"
      className="relative scroll-mt-24 overflow-hidden"
    >
      {/* Atmospheric background: masked dot grid + drifting teal glow orbs */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 bg-[radial-gradient(var(--border)_1px,transparent_1px)] bg-[size:22px_22px] opacity-60 [mask-image:radial-gradient(ellipse_75%_65%_at_50%_20%,black,transparent)]"
      />
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 bg-[radial-gradient(ellipse_60%_50%_at_50%_0%,transparent,var(--background))] "
      />
      <div
        aria-hidden="true"
        className="animate-nx-drift pointer-events-none absolute -top-24 right-[8%] size-72 rounded-full bg-teal/20 blur-3xl"
      />
      <div
        aria-hidden="true"
        className="animate-nx-drift pointer-events-none absolute top-40 -left-20 size-80 rounded-full bg-foreground/5 blur-3xl"
      />

      <div className="relative mx-auto grid w-full max-w-6xl gap-14 px-4 pt-16 pb-20 sm:px-6 md:grid-cols-[1.05fr_0.95fr] md:items-center md:gap-10 md:pt-24 md:pb-28 lg:gap-16">
        <div className="flex flex-col items-start gap-7">
          <Reveal>
            <Badge
              variant="outline"
              className="h-7 gap-2 rounded-full border-border bg-background/70 px-3 py-1.5 text-xs font-medium text-muted-foreground backdrop-blur"
            >
              <span aria-hidden="true" className="size-1.5 rounded-full bg-teal" />
              Private network · AI-native
            </Badge>
          </Reveal>

          <Reveal delay={0.07}>
            <h1
              id="hero-title"
              className="max-w-xl text-5xl font-semibold tracking-tight text-balance sm:text-6xl lg:text-7xl"
            >
              Your network is talking.{" "}
              <span className="text-muted-foreground">
                Turn conversations into deals.
              </span>
            </h1>
          </Reveal>

          <Reveal delay={0.14}>
            <p className="max-w-xl text-lg leading-relaxed text-muted-foreground">
              NEXORA captures WhatsApp groups, voice notes and documents from
              your trusted partner network, structures them into opportunities
              with AI, and moves matched deals into a verified deal room — with
              zero manual entry.
            </p>
          </Reveal>

          <Reveal delay={0.21} className="flex flex-wrap items-center gap-3">
            <Button
              asChild
              className="h-11 rounded-lg px-5 text-sm font-medium shadow-sm"
            >
              <Link href="/app">
                Launch the app
                <ArrowRight className="size-4" aria-hidden="true" />
              </Link>
            </Button>
            <Button
              asChild
              variant="ghost"
              className="h-11 rounded-lg border border-border bg-background/60 px-5 text-sm font-medium backdrop-blur hover:bg-muted"
            >
              <a href="#how-it-works">See how it works</a>
            </Button>
          </Reveal>

          <Reveal delay={0.28}>
            <p className="flex flex-wrap items-center gap-x-3 gap-y-1 font-mono text-[11px] tracking-[0.14em] text-muted-foreground uppercase">
              <span>Evidence-first</span>
              <span aria-hidden="true" className="text-border">·</span>
              <span>Append-only ledger</span>
              <span aria-hidden="true" className="text-border">·</span>
              <span>Native RTL</span>
            </p>
          </Reveal>
        </div>

        {/* Command Center miniature — real UI chrome, illustrative data */}
        <Reveal delay={0.18} y={20}>
          <div className="relative mx-auto w-full max-w-[30rem]">
            <div
              aria-hidden="true"
              className="absolute -inset-8 -z-10 bg-[radial-gradient(circle_at_60%_30%,var(--teal),transparent_55%)] opacity-20 blur-2xl"
            />
            <div className="rounded-3xl border border-border bg-card/90 shadow-[0_24px_60px_-24px_var(--foreground-alpha,rgba(0,0,0,0.35))] backdrop-blur">
              <MockupHeader title="Command Center">
                <IllustrativeTag />
              </MockupHeader>
              <div className="flex flex-col gap-3 p-4">
                <div className="grid grid-cols-3 gap-2.5">
                  <StatTile label="Inbox" value="4" icon={<Inbox aria-hidden="true" />} />
                  <StatTile
                    label="Matches"
                    value="2"
                    icon={<Sparkles aria-hidden="true" />}
                  />
                  <StatTile
                    label="Deals"
                    value="1"
                    icon={<Handshake aria-hidden="true" />}
                  />
                </div>

                <div className="flex flex-col gap-2 rounded-xl border border-border/70 bg-background p-3">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-medium text-foreground">
                      Procurement — industrial equipment
                    </span>
                    <Badge
                      variant="outline"
                      className="h-5 rounded-full px-1.5 font-mono text-[9px] tracking-wider text-muted-foreground"
                    >
                      BUYER
                    </Badge>
                  </div>
                  <div className="flex flex-wrap items-center gap-1.5">
                    <EvidenceChip score={87} />
                    <span className="font-mono text-[10px] text-muted-foreground">
                      source · wa:msg:…7741
                    </span>
                  </div>
                </div>

                <div className="flex items-center justify-between gap-2 rounded-xl border border-teal/30 bg-teal/5 p-3">
                  <div className="flex flex-col gap-0.5">
                    <span className="font-mono text-xs font-semibold tabular-nums text-foreground">
                      Match 92
                    </span>
                    <span className="text-[11px] text-muted-foreground">
                      Buyer ↔ Seller · category, budget, location align
                    </span>
                  </div>
                  <ShieldCheck
                    className="size-4 shrink-0 text-teal"
                    aria-hidden="true"
                  />
                </div>
              </div>
            </div>

            {/* Floating verification card */}
            <div
              className={cn(
                "absolute -bottom-7 left-4 hidden items-center gap-3 rounded-xl border border-border bg-card px-3.5 py-2.5 shadow-lg sm:flex"
              )}
            >
              <span className="flex size-7 items-center justify-center rounded-lg bg-teal/15 text-teal">
                <ShieldCheck className="size-3.5" aria-hidden="true" />
              </span>
              <span className="flex flex-col">
                <span className="text-[11px] font-medium text-foreground">
                  Verified by a human
                </span>
                <span className="font-mono text-[9px] tracking-[0.12em] text-muted-foreground uppercase">
                  Evidence · reviewed
                </span>
              </span>
              <EvidenceChip label="VERIFIED" verified />
            </div>
          </div>
        </Reveal>
      </div>
    </section>
  );
}
