/**
 * Shared FAQ content for the public marketing site.
 *
 * Single source of truth: rendered by the visible accordion (faq.tsx) AND
 * serialized into the FAQPage JSON-LD in src/app/page.tsx so the structured
 * data always matches what users see.
 *
 * Content integrity: every answer traces to repository evidence documented in
 * UX-RESEARCH.md §2 (private deployment, QR bridge, evidence model, RTL,
 * Mission Control, two-principal deployment). No marketing invention.
 */
export interface FaqItem {
  question: string;
  answer: string;
}

export const FAQ_ITEMS: readonly FaqItem[] = [
  {
    question: "Is my data private?",
    answer:
      "Yes. NEXORA is a private deployment: the app runs against your own database, on your own infrastructure. Privacy between the principals is enforced server-side — private opportunities, notes and evidence are visible only to their owner. There are no shared multi-tenant accounts.",
  },
  {
    question: "How does WhatsApp linking work?",
    answer:
      "You link a WhatsApp session by scanning a QR code, using the WhatsApp Web protocol bridge. That protocol is unofficial. The official Meta WhatsApp Business Cloud API is the planned production path and is shown honestly as such in our integrations.",
  },
  {
    question: "What gets stored?",
    answer:
      "Normalized message text plus AI-extracted evidence. The original content of every capture is preserved with a source reference back to the message, document or recording it came from. Voice notes are transcribed automatically; documents are extracted from PDF and DOCX text.",
  },
  {
    question: "Does it support Arabic?",
    answer:
      "Yes, natively. The entire interface is built on one bilingual English–Arabic dictionary with true right-to-left layout and IBM Plex Sans Arabic typography. Arabic is a first-class citizen, not a late translation layer.",
  },
  {
    question: "How is AI output verified?",
    answer:
      "Everything the AI extracts lands as UNVERIFIED evidence by default, with a confidence score that is informational only — AI confidence is not verification. A fact becomes verified only after independent human review, with the reviewer and time recorded.",
  },
  {
    question: "Who is NEXORA for?",
    answer:
      "Today it is a private, two-principal business network: one technical operator who wants evidence-backed systems, and one connector whose relationships live in WhatsApp groups and voice notes. It is deployed privately, not sold as seats.",
  },
] as const;
