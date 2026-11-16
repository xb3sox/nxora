import { copy, FAQ } from "./copy";

export interface FaqItem {
  question: { en: string; ar: string };
  answer: { en: string; ar: string };
}

/** Single source of truth for the visible accordion AND the FAQPage JSON-LD in src/app/page.tsx. */
export const FAQ_ITEMS: readonly FaqItem[] = FAQ;

export const FAQ_HEADING = {
  eyebrow: copy.faqEyebrow,
  title: copy.faqTitle,
  description: copy.faqDesc,
} as const;

/**
 * Integrity note: every answer traces to implemented product behavior
 * (private deployment, QR link, voice transcription, native RTL,
 * confirm-before-fact, relationship-driven use case) — no invented claims.
 */
