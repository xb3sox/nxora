"use client";

import { Reveal } from "./reveal";
import { SectionHeading } from "./section-heading";

/**
 * CAPABILITY STATS — real product facts presented as "what's inside",
 * never as traction (UX-RESEARCH.md §9.2). Each number is verifiable in
 * the repository: 5 webhook channels, 10 product modules, 7 weighted
 * matching criteria, ≤2-hop introduction paths, 10 mandatory release gates.
 */
const STATS = [
  { value: "5", label: "Capture channels", note: "Manual, WhatsApp, voice, email, document." },
  { value: "10", label: "Product modules", note: "Command Center through Settings — all implemented." },
  { value: "7", label: "Matching criteria", note: "Weighted, deterministic, fully explainable." },
  { value: "≤2", label: "Hops to an introduction", note: "Who can introduce me — found, not guessed." },
  { value: "10", label: "Release gates", note: "Mandatory, machine-run, human-approved." },
] as const;

export function CapabilityStats() {
  return (
    <section aria-labelledby="stats-title" className="relative border-y border-border bg-muted/30">
      <div className="mx-auto w-full max-w-6xl px-4 py-20 sm:px-6 md:px-8 md:py-24">
        <SectionHeading
          eyebrow="What's inside"
          title="Capability, stated plainly."
          description="No traction numbers, no customer logos — none exist and none are claimed. These are facts of the system as it ships today."
          className="pb-12"
        />
        <h2 id="stats-title" className="sr-only">
          Capability facts
        </h2>

        <ul className="grid grid-cols-2 gap-x-6 gap-y-10 sm:grid-cols-3 lg:grid-cols-5">
          {STATS.map((stat, index) => (
            <Reveal
              key={stat.label}
              delay={index * 0.06}
              className="flex flex-col gap-2"
              as="li"
            >
              <span className="font-mono text-4xl font-semibold tracking-tight tabular-nums text-foreground sm:text-5xl">
                {stat.value}
              </span>
              <h3 className="text-sm font-medium text-foreground">
                {stat.label}
              </h3>
              <p className="text-xs leading-relaxed text-muted-foreground">
                {stat.note}
              </p>
            </Reveal>
          ))}
        </ul>
      </div>
    </section>
  );
}
