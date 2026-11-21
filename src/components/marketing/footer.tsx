"use client";

import Link from "next/link";

import { Separator } from "@/components/ui/separator";
import { cn } from "cn";

import { LangToggle } from "./nav";
import { Logo } from "./logo";
import { ACCESS_MAILTO, copy, type Bi } from "./copy";
import { useLang } from "./lang";

const PRODUCT_LINKS: readonly { label: Bi; href: string }[] = [
  { label: copy.navProduct, href: "#product" },
  { label: copy.navHow, href: "#how-it-works" },
  { label: copy.navChannels, href: "#channels" },
  { label: copy.navPricing, href: "#pricing" },
  { label: copy.navFaq, href: "#faq" },
];

const APP_LINKS: readonly { label: Bi; href: string }[] = [
  { label: copy.navCta, href: "/app" },
  { label: copy.footerRequestAccess, href: ACCESS_MAILTO },
];

/**
 * FOOTER — mt-auto inside the min-h-screen flex-col page wrapper keeps it
 * pinned to the bottom on short viewports and pushed naturally on long ones.
 * Only real destinations are linked: on-page anchors, /app, and the partners'
 * contact inbox for access requests. Bottom bar mirrors the language toggle
 * and keeps the hardcoded, language-neutral "English · العربية" signature.
 */
export function Footer() {
  const { lang, isAr } = useLang();
  const year = new Date().getFullYear();

  return (
    <footer className="mt-auto border-t border-border bg-muted/30">
      <div className="mx-auto w-full max-w-[1280px] px-4 pt-14 pb-[max(2rem,env(safe-area-inset-bottom))] sm:px-6 md:px-8">
        <div className="grid grid-cols-2 gap-10 md:grid-cols-[1.5fr_1fr_1fr]">
          <div className="col-span-2 flex flex-col gap-3 md:col-span-1">
            <Logo />
            <p
              className={cn(
                "max-w-xs text-sm leading-relaxed text-muted-foreground",
                isAr && "font-arabic"
              )}
            >
              {copy.footerTagline[lang]}
            </p>
            <p
              className={cn(
                "max-w-xs text-xs leading-relaxed text-muted-foreground",
                isAr && "font-arabic"
              )}
            >
              {copy.footerBilingual[lang]}
            </p>
          </div>

          <nav aria-label={copy.footerProduct[lang]}>
            <h3
              className={cn("text-sm font-semibold text-foreground", isAr && "font-arabic")}
            >
              {copy.footerProduct[lang]}
            </h3>
            <ul className="mt-4 flex flex-col gap-1">
              {PRODUCT_LINKS.map((link) => (
                <li key={link.href}>
                  <a
                    href={link.href}
                    className={cn(
                      "flex min-h-9 items-center text-sm text-muted-foreground transition-colors hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring/50",
                      isAr && "font-arabic"
                    )}
                  >
                    {link.label[lang]}
                  </a>
                </li>
              ))}
            </ul>
          </nav>

          <nav aria-label={copy.footerApp[lang]}>
            <h3
              className={cn("text-sm font-semibold text-foreground", isAr && "font-arabic")}
            >
              {copy.footerApp[lang]}
            </h3>
            <ul className="mt-4 flex flex-col gap-1">
              {APP_LINKS.map((link) => (
                <li key={link.label.en}>
                  <Link
                    href={link.href}
                    className={cn(
                      "flex min-h-9 items-center text-sm text-muted-foreground transition-colors hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring/50",
                      isAr && "font-arabic"
                    )}
                  >
                    {link.label[lang]}
                  </Link>
                </li>
              ))}
            </ul>
            <p
              className={cn(
                "mt-3 max-w-[26ch] text-xs leading-relaxed text-muted-foreground",
                isAr && "font-arabic"
              )}
            >
              {copy.footerAccessNote[lang]}
            </p>
          </nav>
        </div>

        <Separator className="mt-12" />

        <div className="flex flex-col items-start justify-between gap-4 pt-6 sm:flex-row sm:items-center">
          <p
            className={cn("text-xs text-muted-foreground", isAr && "font-arabic")}
          >
            © {year} {copy.footerLegal[lang]}
          </p>
          <div className="flex items-center gap-3">
            <LangToggle compact />
            <p className={cn("text-xs text-muted-foreground", isAr && "font-arabic")}>
              {isAr ? "English · العربية" : "English · Arabic"}
            </p>
          </div>
        </div>
      </div>
    </footer>
  );
}
