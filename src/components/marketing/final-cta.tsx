"use client";

import Link from "next/link";
import { ArrowRight } from "lucide-react";

import { Button } from "@/components/ui/button";

import { Reveal } from "./reveal";

/**
 * FINAL CTA — one sentence, one action, one glow. The word "deal" is earned
 * here: everything above described built capability.
 */
export function FinalCta() {
  return (
    <section aria-labelledby="cta-title" className="relative overflow-hidden">
      <div className="mx-auto w-full max-w-6xl px-4 py-20 sm:px-6 md:px-8 md:py-28">
        <Reveal>
          <div className="relative flex flex-col items-center gap-6 overflow-hidden rounded-3xl border border-border bg-card px-6 py-16 text-center sm:px-12 md:py-20">
            <div
              aria-hidden="true"
              className="animate-nx-drift pointer-events-none absolute -top-24 left-[calc(50%-9rem)] size-72 rounded-full bg-teal/20 blur-3xl"
            />
            <div
              aria-hidden="true"
              className="pointer-events-none absolute inset-0 bg-[radial-gradient(var(--border)_1px,transparent_1px)] bg-[size:20px_20px] opacity-50 [mask-image:radial-gradient(ellipse_60%_60%_at_50%_40%,black,transparent)]"
            />
            <p className="relative font-mono text-xs font-medium tracking-[0.22em] text-muted-foreground uppercase">
              NEXORA
            </p>
            <h2
              id="cta-title"
              className="relative max-w-2xl text-3xl font-semibold tracking-tight text-balance sm:text-4xl md:text-5xl"
            >
              Every conversation is a deal waiting to be structured.
            </h2>
            <p className="relative max-w-xl text-base leading-relaxed text-muted-foreground">
              The app is live on a private deployment. The two principals sign
              in through a passwordless partner gate — no signup, no seats.
            </p>
            <Button
              asChild
              className="relative h-11 rounded-lg px-6 text-sm font-medium shadow-sm"
            >
              <Link href="/app">
                Launch the app
                <ArrowRight className="size-4" aria-hidden="true" />
              </Link>
            </Button>
            <p className="relative font-mono text-[11px] tracking-[0.16em] text-muted-foreground uppercase">
              Private deployment · Riyadh · EN / AR
            </p>
          </div>
        </Reveal>
      </div>
    </section>
  );
}
