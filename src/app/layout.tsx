import type { Metadata, Viewport } from "next";
import localFont from "next/font/local";
import "./globals.css";
import { Toaster } from "@/components/ui/sonner";
import { ThemeProvider } from "next-themes";
import { cn } from "@/lib/utils";
import { LANG_BOOT_SCRIPT } from "@/lib/lang-boot";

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
   * supplies the production domain; swap via NEXT_PUBLIC_SITE_URL.
   */
  metadataBase: new URL(
    process.env.NEXT_PUBLIC_SITE_URL ?? "http://localhost:3000",
  ),
  title: "NEXORA — Intelligent Business Network",
  description:
    "Connections. Intelligence. Opportunity. NEXORA turns relationships, conversations and business information into actionable commercial opportunities.",
  applicationName: "NEXORA",
  icons: {
    icon: "/nexora-icon.svg",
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
