import type { Metadata } from "next";

import { MarketingSite } from "@/components/marketing/marketing-site";
import { FAQ_ITEMS } from "@/components/marketing/faq-data";

/**
 * Runs before React hydrates: returning Arabic visitors get the RTL frame
 * (<html lang/dir>) set before first paint, so layout direction and Arabic
 * typography are correct immediately — the text content itself switches at
 * hydration (hydration-safe via useSyncExternalStore).
 */
const langBoot = `try{var l=localStorage.getItem("nexora-lang");if(l==="ar"||(!l&&(navigator.language||"").toLowerCase().indexOf("ar")===0)){document.documentElement.lang="ar";document.documentElement.dir="rtl";}}catch(e){}`;

export const metadata: Metadata = {
  title: "NEXORA — Turn conversations into opportunities",
  description:
    "NEXORA listens to the WhatsApp groups, voice notes and documents you choose, and turns them into clear opportunities you can act on. Private, Arabic-first, built in Riyadh.",
  keywords: [
    "NEXORA",
    "business network",
    "opportunities",
    "WhatsApp",
    "voice notes",
    "deal matching",
    "Arabic-first",
    "RTL",
    "Riyadh",
  ],
  applicationName: "NEXORA",
  openGraph: {
    type: "website",
    siteName: "NEXORA",
    locale: "en_US",
    alternateLocale: ["ar_SA"],
    title: "NEXORA — Turn conversations into opportunities",
    description:
      "NEXORA listens to the WhatsApp groups, voice notes and documents you choose, and turns them into clear opportunities you can act on.",
    images: [
      {
        url: "/og.png",
        width: 1200,
        height: 630,
        alt: "NEXORA — Connections. Intelligence. Opportunity.",
      },
    ],
  },
  twitter: {
    card: "summary_large_image",
    title: "NEXORA — Turn conversations into opportunities",
    description:
      "Your next deal is already in your chats. NEXORA turns WhatsApp conversations, voice notes and documents into clear opportunities.",
    images: [
      {
        url: "/og.png",
        width: 1200,
        height: 630,
        alt: "NEXORA — Connections. Intelligence. Opportunity.",
      },
    ],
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
 * - FAQPage mirrors the visible accordion exactly, via ./components/marketing/faq-data
 *   (English strings — the canonical language for structured data).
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
        "NEXORA listens to the WhatsApp groups, voice notes and documents you choose, and turns them into clear opportunities you can act on.",
      featureList: [
        "Connects to WhatsApp and Telegram — only the chats you choose are read",
        "Turns voice notes into organized opportunities (Arabic and English)",
        "Reads PDF and Word documents automatically",
        "Suggests matches with clear, human-readable reasons",
        "Private deal room with a clean commission record",
        "Full Arabic and English experience, right-to-left natively",
      ],
      inLanguage: ["en", "ar"],
      isAccessibleForFree: false,
    },
    {
      "@type": "FAQPage",
      mainEntity: FAQ_ITEMS.map((item) => ({
        "@type": "Question",
        name: item.question.en,
        acceptedAnswer: {
          "@type": "Answer",
          text: item.answer.en,
        },
      })),
    },
  ],
};

export default function Page() {
  return (
    <>
      <script
        id="nexora-lang-boot"
        dangerouslySetInnerHTML={{ __html: langBoot }}
      />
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
