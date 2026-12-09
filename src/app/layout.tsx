import type { Metadata, Viewport } from "next";
import localFont from "next/font/local";
import "./globals.css";
import { Toaster } from "@/components/ui/sonner";
import { ThemeProvider } from "next-themes";
import { cn } from "@/lib/utils";
import { LANG_BOOT_SCRIPT } from "@/lib/lang-boot";
import { siteUrl } from "@/lib/site-url";

/*
 * Self-hosted fonts (next/font/local) — the previous next/font/google setup
 * fetched IBM Plex Sans / IBM Plex Sans Arabic / Geist Mono from
 * fonts.googleapis.com at BUILD time; on network-restricted deploy
 * environments that fetch times out and the whole deployment fails
 * ("problem deploying the code"). The .woff2 files now live in src/fonts/
 * so builds are fully offline-deterministic.
 */

const ibmPlexSans = localFont({
  variable: "--font-sans",
  display: "swap",
  src: [
    { path: "../fonts/IBMPlexSans-Regular.woff2", weight: "400", style: "normal" },
    { path: "../fonts/IBMPlexSans-Medium.woff2", weight: "500", style: "normal" },
    { path: "../fonts/IBMPlexSans-SemiBold.woff2", weight: "600", style: "normal" },
    { path: "../fonts/IBMPlexSans-Bold.woff2", weight: "700", style: "normal" },
  ],
});

const ibmPlexArabic = localFont({
  variable: "--font-ibm-plex-arabic",
  display: "swap",
  src: [
    { path: "../fonts/IBMPlexSansArabic-Regular.woff2", weight: "400", style: "normal" },
    { path: "../fonts/IBMPlexSansArabic-Medium.woff2", weight: "500", style: "normal" },
    { path: "../fonts/IBMPlexSansArabic-SemiBold.woff2", weight: "600", style: "normal" },
    { path: "../fonts/IBMPlexSansArabic-Bold.woff2", weight: "700", style: "normal" },
  ],
});

const geistMono = localFont({
  variable: "--font-geist-mono",
  display: "swap",
  src: [
    { path: "../fonts/GeistMono-Regular.woff2", weight: "400", style: "normal" },
    { path: "../fonts/GeistMono-Medium.woff2", weight: "500", style: "normal" },
  ],
});

export const metadata: Metadata = {
  /*
   * metadataBase — resolves relative metadata URLs (og:image, twitter:image,
   * icons) to absolute URLs. Falls back to the dev origin until the founder
   * supplies the production domain; swap via NEXT_PUBLIC_SITE_URL. The same
   * helper feeds sitemap.ts and robots.ts, so every generated absolute URL
   * shares one origin (src/lib/site-url.ts).
   */
  metadataBase: new URL(siteUrl()),
  /*
   * Title default + template — child segments that opt out with
   * title.absolute (both real routes do) keep their full branded strings;
   * anything untilted or short-titled gets the suffix automatically.
   */
  title: {
    default: "NEXORA — Intelligent Business Network",
    template: "%s · NEXORA",
  },
  description:
    "Connections. Intelligence. Opportunity. NEXORA turns relationships, conversations and business information into actionable commercial opportunities.",
  applicationName: "NEXORA",
  /*
   * Root openGraph / twitter fallbacks (the marketing page defines its own
   * complete set; /app is noindex). No creator/site handles — none exist to
   * publish. Hreflang alternates are deliberately NOT emitted: language is
   * client-side state (Zustand + localStorage "nexora-lang", pre-paint boot
   * script; the server always renders EN), so no per-language URLs exist for
   * <link rel="alternate" hreflang> to point at.
   */
  openGraph: {
    type: "website",
    siteName: "NEXORA",
    locale: "en_US",
    alternateLocale: ["ar_SA"],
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
    images: [
      {
        url: "/og.png",
        width: 1200,
        height: 630,
        alt: "NEXORA — Connections. Intelligence. Opportunity.",
      },
    ],
  },
  icons: {
    // #24: SVG favicon (compact mark) with an .ico fallback; apple-touch app icon.
    icon: [
      { url: "/nexora-icon.svg", type: "image/svg+xml" },
      { url: "/favicon.ico", sizes: "16x16 32x32 48x48" },
    ],
    apple: "/apple-touch-icon.png",
  },
};

export const viewport: Viewport = {
  themeColor: "#fafaf9",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html
      lang="en"
      dir="ltr"
      suppressHydrationWarning
      className={cn(
        "font-sans",
        ibmPlexSans.variable,
        ibmPlexArabic.variable,
        geistMono.variable,
      )}
    >
      <body className="antialiased bg-background text-foreground">
        {/* Pre-paint RTL boot — see lib/lang-boot.ts (D42: hoisted here from
            the two pages so client-side navigation never re-renders it). */}
        <script
          id="nexora-lang-boot"
          dangerouslySetInnerHTML={{ __html: LANG_BOOT_SCRIPT }}
        />
        <ThemeProvider attribute="class" defaultTheme="light" enableSystem disableTransitionOnChange>
          {children}
          <Toaster />
        </ThemeProvider>
      </body>
    </html>
  );
}
