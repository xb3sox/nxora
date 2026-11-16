"use client";

import Link from "next/link";

import { Separator } from "@/components/ui/separator";

import { Logo } from "./logo";

const PRODUCT_LINKS = [
  { label: "Product", href: "#product" },
  { label: "How it works", href: "#how-it-works" },
  { label: "Integrations", href: "#integrations" },
  { label: "Pricing", href: "#pricing" },
  { label: "FAQ", href: "#faq" },
] as const;

const APP_LINKS = [
  { label: "Launch the app", href: "/app" },
  { label: "Request access", href: "/app" },
] as const;

const PRINCIPLES = [
  { label: "Privacy-first", href: "#product" },
  { label: "Evidence-backed", href: "#product" },
  { label: "Arabic-first RTL", href: "#product" },
  { label: "Zero manual entry", href: "#product" },
] as const;

/**
 * FOOTER — mt-auto inside the min-h-screen flex-col page wrapper keeps it
 * pinned to the bottom on short viewports and pushed naturally on long ones.
 * Only real destinations are linked: on-page anchors and /app.
 */
export function Footer() {
  const year = new Date().getFullYear();

  return (
    <footer className="mt-auto border-t border-border bg-muted/30">
      <div className="mx-auto w-full max-w-6xl px-4 pt-14 pb-8 sm:px-6 md:px-8">
        <div className="grid grid-cols-2 gap-10 md:grid-cols-[1.5fr_1fr_1fr_1fr]">
          <div className="col-span-2 flex flex-col gap-3 md:col-span-1">
            <Logo />
            <p className="max-w-xs text-sm leading-relaxed text-muted-foreground">
              Connections. Intelligence. Opportunity.
            </p>
            <p className="max-w-xs text-xs leading-relaxed text-muted-foreground">
              The app ships bilingual — English and العربية, with native RTL
              and IBM Plex Sans Arabic.
            </p>
          </div>

          <nav aria-label="Product">
            <h3 className="font-mono text-[11px] font-medium tracking-[0.18em] text-foreground uppercase">
              Product
            </h3>
            <ul className="mt-4 flex flex-col gap-1">
              {PRODUCT_LINKS.map((link) => (
                <li key={link.label}>
                  <a
                    href={link.href}
                    className="flex min-h-9 items-center text-sm text-muted-foreground transition-colors hover:text-foreground focus-visible:ring-3 focus-visible:ring-ring/50"
                  >
                    {link.label}
                  </a>
                </li>
              ))}
            </ul>
          </nav>

          <nav aria-label="App">
            <h3 className="font-mono text-[11px] font-medium tracking-[0.18em] text-foreground uppercase">
              App
            </h3>
            <ul className="mt-4 flex flex-col gap-1">
              {APP_LINKS.map((link) => (
                <li key={link.label}>
                  <Link
                    href={link.href}
                    className="flex min-h-9 items-center text-sm text-muted-foreground transition-colors hover:text-foreground focus-visible:ring-3 focus-visible:ring-ring/50"
                  >
                    {link.label}
                  </Link>
                </li>
              ))}
            </ul>
            <p className="mt-3 max-w-[24ch] text-xs leading-relaxed text-muted-foreground">
              Access is a passwordless partner gate, limited to the
              deployment&rsquo;s principals.
            </p>
          </nav>

          <nav aria-label="Principles">
            <h3 className="font-mono text-[11px] font-medium tracking-[0.18em] text-foreground uppercase">
              Principles
            </h3>
            <ul className="mt-4 flex flex-col gap-1">
              {PRINCIPLES.map((link) => (
                <li key={link.label}>
                  <a
                    href={link.href}
                    className="flex min-h-9 items-center text-sm text-muted-foreground transition-colors hover:text-foreground focus-visible:ring-3 focus-visible:ring-ring/50"
                  >
                    {link.label}
                  </a>
                </li>
              ))}
            </ul>
          </nav>
        </div>

        <Separator className="mt-12" />

        <div className="flex flex-col items-start justify-between gap-3 pt-6 sm:flex-row sm:items-center">
          <p className="font-mono text-[11px] tracking-[0.14em] text-muted-foreground uppercase">
            Private deployment · Riyadh · © {year} NEXORA
          </p>
          <p className="font-mono text-[11px] tracking-[0.14em] text-muted-foreground uppercase">
            EN · العربية
          </p>
        </div>
      </div>
    </footer>
  );
}
