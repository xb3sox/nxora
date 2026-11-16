"use client";

import Link from "next/link";

import { Separator } from "@/components/ui/separator";

import { Logo } from "./logo";
import { copy, type Bi } from "./copy";
import { useLang } from "./lang";

const PRODUCT_LINKS: readonly { label: Bi; href: string }[] = [
  { label: copy.navProduct, href: "#product" },
  { label: copy.navHow, href: "#how-it-works" },
  { label: copy.navChannels, href: "#channels" },
  { label: copy.navPricing, href: "#pricing" },
  { label: copy.navFaq, href: "#faq" },
];

const REQUEST_ACCESS_HREF =
  "mailto:basem@nexora.sa?cc=ibrahem@nexora.sa&subject=NEXORA%20access%20request";

const APP_LINKS: readonly { label: Bi; href: string }[] = [
  { label: copy.navCta, href: "/app" },
  { label: copy.footerRequestAccess, href: REQUEST_ACCESS_HREF },
];

/**
 * FOOTER — mt-auto inside the min-h-screen flex-col page wrapper keeps it
 * pinned to the bottom on short viewports and pushed naturally on long ones.
 * Only real destinations are linked: on-page anchors, /app, and the partners'
 * contact inbox for access requests.
 * The "English · العربية" signature is a hardcoded, language-neutral mark.
 */
export function Footer() {
  const { lang } = useLang();
  const year = new Date().getFullYear();

  return (
    <footer className="mt-auto border-t border-border bg-muted/30">
      <div className="mx-auto w-full max-w-6xl px-4 pt-14 pb-8 sm:px-6 md:px-8">
        <div className="grid grid-cols-2 gap-10 md:grid-cols-[1.5fr_1fr_1fr]">
          <div className="col-span-2 flex flex-col gap-3 md:col-span-1">
            <Logo />
            <p className="max-w-xs text-sm leading-relaxed text-muted-foreground">
              {copy.footerTagline[lang]}
            </p>
            <p className="max-w-xs text-xs leading-relaxed text-muted-foreground">
              {copy.footerBilingual[lang]}
            </p>
          </div>

          <nav aria-label={copy.footerProduct[lang]}>
            <h3 className="text-sm font-semibold text-foreground">
              {copy.footerProduct[lang]}
            </h3>
            <ul className="mt-4 flex flex-col gap-1">
              {PRODUCT_LINKS.map((link) => (
                <li key={link.href}>
                  <a
                    href={link.href}
                    className="flex min-h-9 items-center text-sm text-muted-foreground transition-colors hover:text-foreground focus-visible:ring-3 focus-visible:ring-ring/50"
                  >
                    {link.label[lang]}
                  </a>
                </li>
              ))}
            </ul>
          </nav>

          <nav aria-label={copy.footerApp[lang]}>
            <h3 className="text-sm font-semibold text-foreground">
              {copy.footerApp[lang]}
            </h3>
            <ul className="mt-4 flex flex-col gap-1">
              {APP_LINKS.map((link) => (
                <li key={link.label.en}>
                  <Link
                    href={link.href}
                    className="flex min-h-9 items-center text-sm text-muted-foreground transition-colors hover:text-foreground focus-visible:ring-3 focus-visible:ring-ring/50"
                  >
                    {link.label[lang]}
                  </Link>
                </li>
              ))}
            </ul>
            <p className="mt-3 max-w-[26ch] text-xs leading-relaxed text-muted-foreground">
              {copy.footerAccessNote[lang]}
            </p>
          </nav>
        </div>

        <Separator className="mt-12" />

        <div className="flex flex-col items-start justify-between gap-3 pt-6 sm:flex-row sm:items-center">
          <p className="text-[11px] text-muted-foreground">
            © {year} {copy.footerLegal[lang]}
          </p>
          <p className="text-[11px] text-muted-foreground">
            English · العربية
          </p>
        </div>
      </div>
    </footer>
  );
}
