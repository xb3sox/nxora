"use client";

import {
  Accordion,
  AccordionContent,
  AccordionItem,
  AccordionTrigger,
} from "@/components/ui/accordion";

import { copy } from "./copy";
import { FAQ_HEADING, FAQ_ITEMS } from "./faq-data";
import { useLang } from "./lang";
import { Reveal } from "./reveal";
import { SectionHeading } from "./section-heading";

/**
 * FAQ (#faq) — bilingual accordion fed by ./faq-data. The same strings are
 * the single source of truth for the FAQPage JSON-LD in src/app/page.tsx.
 * Content integrity: every answer traces to implemented product behavior;
 * no marketing invention.
 */
export function Faq() {
  const { lang } = useLang();

  return (
    <section
      id="faq"
      aria-labelledby="faq-title"
      className="relative scroll-mt-24"
    >
      <div className="mx-auto w-full max-w-3xl px-4 py-20 sm:px-6 md:px-8 md:py-28">
        <SectionHeading
          eyebrow={FAQ_HEADING.eyebrow[lang]}
          title={FAQ_HEADING.title[lang]}
          description={FAQ_HEADING.description[lang]}
          align="center"
          className="pb-12"
        />
        <h2 id="faq-title" className="sr-only">
          {copy.navFaq[lang]}
        </h2>

        <Reveal>
          <Accordion
            type="single"
            collapsible
            className="w-full rounded-2xl border border-border bg-card px-5 sm:px-6"
          >
            {FAQ_ITEMS.map((item, index) => (
              <AccordionItem key={item.question.en} value={`faq-${index}`}>
                <AccordionTrigger className="min-h-11 py-4 text-start text-[15px] font-medium hover:no-underline">
                  {item.question[lang]}
                </AccordionTrigger>
                <AccordionContent className="pb-5 text-sm leading-relaxed text-muted-foreground">
                  {item.answer[lang]}
                </AccordionContent>
              </AccordionItem>
            ))}
          </Accordion>
        </Reveal>
      </div>
    </section>
  );
}
