"use client";

import {
  Accordion,
  AccordionContent,
  AccordionItem,
  AccordionTrigger,
} from "@/components/ui/accordion";

import { cn } from "cn";

import { FAQ_HEADING, FAQ_ITEMS } from "./faq-data";
import { useLang } from "./lang";
import { Reveal } from "./reveal";
import { SectionHeading } from "./section-heading";

/**
 * FAQ (#faq) — bilingual accordion fed by ./faq-data. The same strings are
 * the single source of truth for the FAQPage JSON-LD in src/app/page.tsx.
 * Radix drives the smooth height animation; the trigger icon swaps/rotates
 * with aria-expanded state. Content integrity: every answer traces to
 * implemented product behavior; no marketing invention.
 */
export function Faq() {
  const { lang, isAr } = useLang();

  return (
    <section
      id="faq"
      aria-labelledby="faq-title"
      className="relative scroll-mt-24"
    >
      {/* D33 width rhythm — the section frame matches every other section
          (1280px container); the accordion keeps a readable measure inside
          and the heading aligns left like the rest of the page. */}
      <div className="mx-auto w-full max-w-[1280px] px-4 py-16 sm:px-6 md:px-8 md:py-24">
        <SectionHeading
          id="faq-title"
          eyebrow={FAQ_HEADING.eyebrow[lang]}
          title={FAQ_HEADING.title[lang]}
          description={FAQ_HEADING.description[lang]}
          align="start"
          className="pb-12"
        />

        <Reveal>
          <Accordion
            type="single"
            collapsible
            className="w-full max-w-3xl rounded-2xl bg-card px-5 sm:px-6"
          >
            {FAQ_ITEMS.map((item, index) => (
              <AccordionItem key={item.question.en} value={`faq-${index}`}>
                <AccordionTrigger
                  className={cn(
                    "min-h-11 py-4 text-start text-sm font-medium hover:no-underline",
                    isAr && "font-arabic"
                  )}
                >
                  {item.question[lang]}
                </AccordionTrigger>
                <AccordionContent
                  className={cn(
                    "pb-5 text-sm leading-relaxed text-muted-foreground",
                    isAr && "font-arabic"
                  )}
                >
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
