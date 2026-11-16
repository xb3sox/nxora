"use client";

import {
  Accordion,
  AccordionContent,
  AccordionItem,
  AccordionTrigger,
} from "@/components/ui/accordion";

import { FAQ_ITEMS } from "./faq-data";
import { Reveal } from "./reveal";
import { SectionHeading } from "./section-heading";

/**
 * FAQ (#faq) — six answers, each traceable to repository evidence
 * (UX-RESEARCH.md §2). The exact same strings power the FAQPage JSON-LD
 * in src/app/page.tsx via ./faq-data — single source of truth.
 */
export function Faq() {
  return (
    <section
      id="faq"
      aria-labelledby="faq-title"
      className="relative scroll-mt-24"
    >
      <div className="mx-auto w-full max-w-3xl px-4 py-20 sm:px-6 md:px-8 md:py-28">
        <SectionHeading
          eyebrow="FAQ"
          title="Questions, answered plainly."
          description="The same honesty we enforce inside the product applies to this page."
          align="center"
          className="pb-12"
        />
        <h2 id="faq-title" className="sr-only">
          Frequently asked questions
        </h2>

        <Reveal>
          <Accordion
            type="single"
            collapsible
            className="w-full rounded-2xl border border-border bg-card px-5 sm:px-6"
          >
            {FAQ_ITEMS.map((item, index) => (
              <AccordionItem key={item.question} value={`faq-${index}`}>
                <AccordionTrigger className="min-h-11 py-4 text-left text-[15px] font-medium hover:no-underline">
                  {item.question}
                </AccordionTrigger>
                <AccordionContent className="pb-5 text-sm leading-relaxed text-muted-foreground">
                  {item.answer}
                </AccordionContent>
              </AccordionItem>
            ))}
          </Accordion>
        </Reveal>
      </div>
    </section>
  );
}
