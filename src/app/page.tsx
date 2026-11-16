import type { Metadata } from "next";

import { MarketingSite } from "@/components/marketing/marketing-site";
import { FAQ_ITEMS } from "@/components/marketing/faq-data";

export const metadata: Metadata = {
  title: "NEXORA — The Intelligent Business Network",
  description:
    "NEXORA captures WhatsApp groups, voice notes and documents from your trusted partner network, structures them into opportunities with AI, and moves matched deals into a verified deal room — with zero manual entry. Private deployment. Evidence-backed. Arabic-first.",
  keywords: [
    "NEXORA",
    "business network",
    "deal flow",
    "opportunity matching",
    "WhatsApp capture",
    "voice note transcription",
    "evidence-backed AI",
    "commission ledger",
    "private deployment",
    "Arabic RTL",
    "Riyadh",
  ],
  applicationName: "NEXORA",
  openGraph: {
    type: "website",
    siteName: "NEXORA",
    locale: "en_US",
    alternateLocale: ["ar_SA"],
    title: "NEXORA — The Intelligent Business Network",
    description:
      "Capture conversations from your trusted partner network, structure them into opportunities with AI, and settle matched deals in a verified deal room — with zero manual entry.",
  },
  twitter: {
    card: "summary",
    title: "NEXORA — The Intelligent Business Network",
    description:
      "Conversations become structured, evidence-backed opportunities — zero manual entry, private by deployment.",
  },
  robots: {
    index: true,
    follow: true,
  },
};

/**
 * Structured data. Integrity rules applied:
 * - SoftwareApplication carries NO offers (no pricing exists to publish)
 *   and NO aggregateRating (no reviews exist to fabricate).
 * - FAQPage mirrors the visible accordion exactly, from ./components/marketing/faq-data.
 */
const jsonLd = {
  "@context": "https://schema.org",
  "@graph": [
    {
      "@type": "SoftwareApplication",
      name: "NEXORA",
      applicationCategory: "BusinessApplication",
      operatingSystem: "Web",
      description:
        "NEXORA captures WhatsApp groups, voice notes and documents from a trusted partner network, structures them into opportunities with AI, and moves matched deals into a verified deal room — with zero manual entry.",
      featureList: [
        "Universal capture: WhatsApp bridge, Telegram, voice notes, PDF/DOCX documents, token-authed API webhook",
        "AI extraction with UNVERIFIED-by-default evidence and source references",
        "Deterministic 7-criterion matching engine with explainable reasons",
        "Introductions within two relationship hops",
        "Deal Room with an append-only commission ledger",
        "Mission Control with independent verification and release gates",
        "Bilingual English/Arabic with native right-to-left layout",
      ],
      inLanguage: ["en", "ar"],
      isAccessibleForFree: false,
    },
    {
      "@type": "FAQPage",
      mainEntity: FAQ_ITEMS.map((item) => ({
        "@type": "Question",
        name: item.question,
        acceptedAnswer: {
          "@type": "Answer",
          text: item.answer,
        },
      })),
    },
  ],
};

export default function Page() {
  return (
    <>
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{
          __html: JSON.stringify(jsonLd).replace(/</g, "\\u003c"),
        }}
      />
      <MarketingSite />
    </>
  );
}
