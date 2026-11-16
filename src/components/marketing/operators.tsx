"use client";

import { Check, TerminalSquare, UsersRound } from "lucide-react";

import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";

import { Reveal } from "./reveal";
import { SectionHeading } from "./section-heading";

const OPERATORS = [
  {
    icon: TerminalSquare,
    role: "The Operator",
    tagline: "Technical, evidence-driven, allergic to black boxes.",
    points: [
      "API-first capture — a per-partner webhook token, curl-ready in Settings.",
      "⌘K command palette over people, opportunities, deals and tasks.",
      "Evidence trails for every AI claim: origin, confidence, source, reviewer.",
      "An append-only commission ledger and a full audit log.",
    ],
  },
  {
    icon: UsersRound,
    role: "The Connector",
    tagline: "Relationship-driven, WhatsApp-native, allergic to data entry.",
    points: [
      "Lives where the network lives — WhatsApp groups and voice notes.",
      "Voice notes transcribed automatically, Arabic and English.",
      "Group forwards captured with deduplication — forwards never double-enter.",
      "Images and screenshots understood — the vision model extracts context, text and numbers, attached to the capture as evidence.",
      "Watched chats become structured intelligence — introductions within two hops.",
    ],
  },
] as const;

/**
 * BUILT FOR TWO KINDS OF OPERATORS — role archetypes only. The two real
 * principals are not named on the public site (UX-RESEARCH.md §9.5); the
 * copy is drawn strictly from founder statements + implemented features.
 */
export function Operators() {
  return (
    <section aria-labelledby="operators-title" className="relative">
      <div className="mx-auto w-full max-w-6xl px-4 py-20 sm:px-6 md:px-8 md:py-28">
        <SectionHeading
          eyebrow="Built for"
          title="Two kinds of operators, one system."
          description="NEXORA was designed by a working partnership — the person who builds the machine and the person who owns the relationships."
          className="pb-12"
        />
        <h2 id="operators-title" className="sr-only">
          Built for two kinds of operators
        </h2>

        <div className="grid grid-cols-1 gap-4 md:grid-cols-2 md:gap-6">
          {OPERATORS.map((operator, index) => (
            <Reveal key={operator.role} delay={index * 0.08}>
              <Card className="h-full rounded-3xl border-border/80 shadow-md transition-[transform,box-shadow] duration-300 hover:-translate-y-1 hover:shadow-lg">
                <CardHeader>
                  <div className="flex items-center gap-3">
                    <span className="flex size-10 items-center justify-center rounded-xl border border-border/70 bg-background text-foreground [&_svg]:size-4.5">
                      <operator.icon aria-hidden="true" />
                    </span>
                    <div className="flex flex-col">
                      <CardTitle className="text-lg font-semibold tracking-tight">
                        {operator.role}
                      </CardTitle>
                      <CardDescription className="text-[13px]">
                        {operator.tagline}
                      </CardDescription>
                    </div>
                  </div>
                </CardHeader>
                <CardContent>
                  <ul className="flex flex-col gap-2.5">
                    {operator.points.map((point) => (
                      <li key={point} className="flex items-start gap-2.5">
                        <Check
                          aria-hidden="true"
                          className="mt-0.5 size-4 shrink-0 text-teal"
                        />
                        <span className="text-sm leading-relaxed text-muted-foreground">
                          {point}
                        </span>
                      </li>
                    ))}
                  </ul>
                </CardContent>
              </Card>
            </Reveal>
          ))}
        </div>
      </div>
    </section>
  );
}
