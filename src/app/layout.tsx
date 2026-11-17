import type { Metadata, Viewport } from "next";
import { Inter, IBM_Plex_Sans_Arabic, Geist_Mono, IBM_Plex_Sans, Fraunces } from "next/font/google";
import "./globals.css";
import { Toaster } from "@/components/ui/sonner";
import { ThemeProvider } from "next-themes";
import { cn } from "@/lib/utils";

const ibmPlexSans = IBM_Plex_Sans({subsets:['latin'],variable:'--font-sans'});

/**
 * Display serif — the NEXORA editorial voice. Used for hero-level moments
 * (greeting, page titles, marketing headline). Arabic glyphs fall through the
 * stack to IBM Plex Sans Arabic (per-glyph fallback), so RTL headlines keep
 * their native sans voice without a second display family.
 */
const fraunces = Fraunces({
  variable: "--font-fraunces",
  subsets: ["latin"],
  display: "swap",
  axes: ["opsz"],
});

const inter = Inter({
  variable: "--font-inter",
  subsets: ["latin"],
  display: "swap",
});

const ibmPlexArabic = IBM_Plex_Sans_Arabic({
  variable: "--font-ibm-plex-arabic",
  subsets: ["arabic"],
  weight: ["400", "500", "600", "700"],
  display: "swap",
});

const geistMono = Geist_Mono({
  variable: "--font-geist-mono",
  subsets: ["latin"],
  display: "swap",
});

export const metadata: Metadata = {
  title: "NEXORA — Intelligent Business Network",
  description:
    "Connections. Intelligence. Opportunity. NEXORA turns relationships, conversations and business information into actionable commercial opportunities.",
  applicationName: "NEXORA",
  icons: {
    icon: "/nexora-icon.svg",
  },
};

export const viewport: Viewport = {
  themeColor: "#101B2D",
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
      /* All next/font variables live on <html> so :root-level token chains
         (--nx-display etc.) can resolve them — variables on <body> would make
         any :root reference invalid at computed-value time. */
      className={cn(
        "font-sans",
        ibmPlexSans.variable,
        inter.variable,
        ibmPlexArabic.variable,
        geistMono.variable,
        fraunces.variable,
      )}
    >
      <body className="antialiased bg-background text-foreground">
        <ThemeProvider attribute="class" defaultTheme="light" enableSystem={false} disableTransitionOnChange>
          {children}
          <Toaster />
        </ThemeProvider>
      </body>
    </html>
  );
}
