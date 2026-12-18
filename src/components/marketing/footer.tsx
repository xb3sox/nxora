"use client";

import { cn } from "cn";

import { LangToggle } from "./nav";
import { Logo } from "./logo";
import { copy, type Bi } from "./copy";
import { useLang } from "./lang";

const LINKS: readonly { label: Bi; href: string }[] = [
  { label: copy.navProduct, href: "#product" },
  { label: copy.navHow, href: "#how-it-works" },
  { label: copy.navPricing, href: "#pricing" },
  { label: copy.navFaq, href: "#faq" },
];

/** FOOTER — one calm row: logo + tagline, anchor links, language toggle, legal line. */
export function Footer() {
  const { lang, isAr } = useLang();
  const year = new Date().getFullYear();

  return (
    <footer className="mt-auto border-t border-border">
      <div className="mx-auto flex w-full max-w-[1280px] flex-col gap-8 px-4 pt-12 pb-[max(2rem,env(safe-area-inset-bottom))] sm:px-6 md:px-8">
        <div className="flex flex-col justify-between gap-8 md:flex-row md:items-start">
          <div className="flex flex-col gap-3">
            <Logo />
            <p className={cn("max-w-xs text-sm text-muted-foreground", isAr && "font-arabic")}>
              {copy.footerTagline[lang]}
            </p>
          </div>
          <nav aria-label={copy.footerProduct[lang]}>
            <ul className="flex flex-wrap gap-x-6 gap-y-1">
              {LINKS.map((link) => (
                <li key={link.href}>
                  <a
                    href={link.href}
                    className={cn(
                      "flex min-h-11 items-center text-sm text-muted-foreground transition-colors hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring/50",
                      isAr && "font-arabic"
                    )}
                  >
                    {link.label[lang]}
                  </a>
                </li>
              ))}
            </ul>
          </nav>
        </div>
        <div className="flex items-center justify-between gap-4 border-t border-border pt-6">
          <p className={cn("text-xs text-muted-foreground", isAr && "font-arabic")}>
            © {year} {copy.footerLegal[lang]}
          </p>
          <LangToggle compact />
        </div>
      </div>
    </footer>
  );
}
