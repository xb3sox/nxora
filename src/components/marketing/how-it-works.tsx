"use client";

import { Eye, Handshake, ScanLine, Sparkles } from "lucide-react";

import { Reveal } from "./reveal";
import { SectionHeading } from "./section-heading";

const STEPS = [
  {
    n: "01",
    icon: ScanLine,
    title: "Connect",
    copy: "Link WhatsApp by scanning a QR code through the bridge, or attach a Telegram bot token. No credentials stored on your behalf.",
  },
  {
    n: "02",
    icon: Eye,
    title: "Watch",
    copy: "Choose the groups and chats worth watching. Everything else stays private and untouched.",
  },
  {
    n: "03",
    icon: Sparkles,
    title: "Extract",
    copy: "AI agents structure people, asks and offers into evidence — every claim UNVERIFIED until a human confirms it.",
  },
  {
    n: "04",
    icon: Handshake,
    title: "Act",
    copy: "Matches with explanations, introductions within two hops, tasks and deals — with the source always attached.",
  },
] as const;

/**
 * HOW IT WORKS (#how-it-works) — four numbered steps. On md+ a connector line
 * runs behind the step nodes with a single teal pulse traveling left→right;
 * the CSS animation is clamped to 0.01ms by the global prefers-reduced-motion
 * rule in globals.css, so reduced-motion users get a static line.
 */
export function HowItWorks() {
  return (
    <section
      id="how-it-works"
      aria-labelledby="how-title"
      className="relative scroll-mt-24"
    >
      <div className="mx-auto w-full max-w-6xl px-4 py-20 sm:px-6 md:px-8 md:py-28">
        <SectionHeading
          eyebrow="How it works"
          title="Capture → extract → evidence → act."
          description="The pipeline is real and deterministic. Nothing is invented between your network and your deal room."
          className="pb-14"
        />
        <h2 id="how-title" className="sr-only">
          How it works
        </h2>

        <div className="relative">
          {/* Connector line + traveling pulse (md+ only) */}
          <div
            aria-hidden="true"
            className="absolute top-6 right-[12%] left-[12%] hidden h-px bg-border md:block"
          >
            <span className="animate-nx-ride-x absolute top-1/2 h-2 w-2 -translate-y-1/2 rounded-full bg-teal shadow-[0_0_10px_var(--teal)]" />
          </div>

          <ol className="grid grid-cols-1 gap-10 sm:grid-cols-2 md:grid-cols-4 md:gap-6">
            {STEPS.map((step, index) => (
              <li key={step.n} className="relative">
                <Reveal delay={index * 0.08}>
                  <div className="flex h-full flex-col gap-3">
                    <span className="relative z-10 flex size-12 items-center justify-center rounded-2xl border border-border bg-card shadow-sm [&_svg]:size-5 [&_svg]:text-foreground">
                      <step.icon aria-hidden="true" />
                      <span
                        aria-hidden="true"
                        className="absolute -top-2 -right-2 flex size-6 items-center justify-center rounded-full border border-border bg-background font-mono text-[10px] font-semibold text-muted-foreground"
                      >
                        {step.n}
                      </span>
                    </span>
                    <h3 className="pt-1 text-base font-semibold tracking-tight text-foreground">
                      {step.title}
                    </h3>
                    <p className="max-w-[26ch] text-sm leading-relaxed text-muted-foreground">
                      {step.copy}
                    </p>
                  </div>
                </Reveal>
              </li>
            ))}
          </ol>
        </div>
      </div>
    </section>
  );
}
