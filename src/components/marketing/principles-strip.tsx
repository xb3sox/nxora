"use client";

import { Languages, Lock, ShieldCheck, Zap } from "lucide-react";

import { Reveal } from "./reveal";

const PRINCIPLES = [
  {
    icon: Lock,
    title: "Privacy-first",
    line: "Your database, your deployment, enforced server-side.",
  },
  {
    icon: ShieldCheck,
    title: "Evidence-backed",
    line: "AI output starts UNVERIFIED — a human confirms every fact.",
  },
  {
    icon: Languages,
    title: "Arabic-first RTL",
    line: "One bilingual dictionary, true right-to-left layout.",
  },
  {
    icon: Zap,
    title: "Zero manual entry",
    line: "Capture once from any channel; structure happens automatically.",
  },
] as const;

/** Four working principles in one quiet strip. No icons-only theatrics. */
export function PrinciplesStrip() {
  return (
    <section aria-label="Principles" className="relative">
      <div className="mx-auto w-full max-w-6xl px-4 pb-4 sm:px-6 md:px-8">
        <ul className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
          {PRINCIPLES.map((principle, index) => (
            <li key={principle.title}>
              <Reveal delay={index * 0.07}>
                <div className="flex h-full items-start gap-3 rounded-2xl border border-border bg-card/60 p-4 backdrop-blur">
                  <span className="flex size-9 shrink-0 items-center justify-center rounded-lg border border-border/70 bg-background text-foreground [&_svg]:size-4">
                    <principle.icon aria-hidden="true" />
                  </span>
                  <span className="flex flex-col gap-1">
                    <span className="text-sm font-medium text-foreground">
                      {principle.title}
                    </span>
                    <span className="text-xs leading-relaxed text-muted-foreground">
                      {principle.line}
                    </span>
                  </span>
                </div>
              </Reveal>
            </li>
          ))}
        </ul>
      </div>
    </section>
  );
}
