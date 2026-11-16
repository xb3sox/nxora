"use client";

import { useEffect, useState, useSyncExternalStore } from "react";
import Link from "next/link";
import { ArrowRight, Menu, Moon, Sun } from "lucide-react";
import { useTheme } from "next-themes";

import { Button } from "@/components/ui/button";
import {
  Sheet,
  SheetClose,
  SheetContent,
  SheetHeader,
  SheetTitle,
  SheetTrigger,
} from "@/components/ui/sheet";
import { cn } from "cn";

import { copy } from "./copy";
import { setLang, useLang, type Lang } from "./lang";
import { Logo, LogoMark } from "./logo";

const NAV_LINKS = [
  { key: "navProduct", href: "#product" },
  { key: "navHow", href: "#how-it-works" },
  { key: "navChannels", href: "#channels" },
  { key: "navPricing", href: "#pricing" },
  { key: "navFaq", href: "#faq" },
] as const;

/**
 * Sticky bilingual nav. Transparent over the hero; gains a blurred,
 * bordered surface once scrolled. Right cluster: theme, language, CTA.
 * In Arabic the mobile sheet opens from the left (the button sits at the
 * inline-end, which is the left edge in RTL).
 */
export function Nav() {
  const { lang, isAr } = useLang();
  const [scrolled, setScrolled] = useState(false);
  const [open, setOpen] = useState(false);

  useEffect(() => {
    const onScroll = () => setScrolled(window.scrollY > 12);
    onScroll();
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => window.removeEventListener("scroll", onScroll);
  }, []);

  return (
    <header
      className={cn(
        "sticky top-0 z-50 w-full transition-[background-color,border-color,box-shadow] duration-300",
        scrolled
          ? "border-b border-border bg-background/80 shadow-[0_1px_0_0_transparent] backdrop-blur-md supports-backdrop-filter:bg-background/70"
          : "border-b border-transparent bg-transparent"
      )}
    >
      <a
        href="#main"
        className="sr-only focus:not-sr-only focus:absolute focus:top-2 focus:start-2 focus:z-50 focus:rounded-md focus:bg-background focus:px-3 focus:py-2 focus:text-sm focus:shadow-lg"
      >
        {copy.skipToContent[lang]}
      </a>
      <nav
        aria-label="NEXORA"
        className="mx-auto flex h-16 w-full max-w-6xl items-center justify-between gap-3 px-4 sm:px-6 md:px-8"
      >
        <Link
          href="/"
          aria-label="NEXORA"
          className="flex min-h-11 items-center rounded-md outline-none focus-visible:ring-3 focus-visible:ring-ring/50"
        >
          <Logo />
        </Link>

        <ul className="hidden items-center gap-1 md:flex">
          {NAV_LINKS.map((link) => (
            <li key={link.href}>
              <a
                href={link.href}
                className="flex min-h-11 items-center rounded-md px-3 text-sm text-muted-foreground transition-colors outline-none hover:text-foreground focus-visible:bg-muted focus-visible:text-foreground focus-visible:ring-3 focus-visible:ring-ring/50"
              >
                {copy[link.key][lang]}
              </a>
            </li>
          ))}
        </ul>

        <div className="flex items-center gap-2">
          <ThemeToggle />
          <LangToggle compact={false} />

          <Button
            asChild
            className="hidden h-11 rounded-lg px-5 text-sm font-medium md:inline-flex"
          >
            <Link href="/app">
              {copy.navCta[lang]}
              <ArrowRight
                className="size-4 rtl:-scale-x-100"
                aria-hidden="true"
              />
            </Link>
          </Button>

          <Sheet open={open} onOpenChange={setOpen}>
            <SheetTrigger asChild>
              <Button
                variant="ghost"
                aria-label={copy.navMenu[lang]}
                className="size-11 md:hidden"
              >
                <Menu className="size-5" aria-hidden="true" />
              </Button>
            </SheetTrigger>
            <SheetContent
              side={isAr ? "left" : "right"}
              className="w-[19rem] gap-0"
            >
              <SheetHeader className="border-b border-border/70">
                <SheetTitle className="flex items-center gap-2.5">
                  <LogoMark />
                  <span className="text-sm font-semibold tracking-[0.28em]">
                    NEXORA
                  </span>
                </SheetTitle>
              </SheetHeader>
              <nav
                aria-label={copy.navMenu[lang]}
                className="flex flex-col px-4 py-4"
              >
                <ul className="flex flex-col">
                  {NAV_LINKS.map((link) => (
                    <li key={link.href}>
                      <SheetClose asChild>
                        <a
                          href={link.href}
                          className="flex min-h-11 items-center rounded-lg px-3 text-[15px] text-foreground outline-none hover:bg-muted focus-visible:ring-3 focus-visible:ring-ring/50"
                        >
                          {copy[link.key][lang]}
                        </a>
                      </SheetClose>
                    </li>
                  ))}
                </ul>
                <div className="mt-4 flex items-center gap-2 px-3">
                  <LangToggle compact />
                  <ThemeToggle />
                </div>
                <SheetClose asChild className="mt-4">
                  <Button
                    asChild
                    className="h-11 rounded-lg px-5 text-sm font-medium"
                  >
                    <Link href="/app">
                      {copy.navCta[lang]}
                      <ArrowRight
                        className="size-4 rtl:-scale-x-100"
                        aria-hidden="true"
                      />
                    </Link>
                  </Button>
                </SheetClose>
              </nav>
              <p
                className={cn(
                  "mt-auto px-4 pb-6 text-[11px] text-muted-foreground",
                  isAr && "font-arabic"
                )}
              >
                {copy.navFootnote[lang]}
              </p>
            </SheetContent>
          </Sheet>
        </div>
      </nav>
    </header>
  );
}

/** EN / ع segmented language switch — persisted in localStorage. */
export function LangToggle({ compact = false }: { compact?: boolean }) {
  const { lang } = useLang();
  return (
    <div
      role="group"
      aria-label={copy.languageSwitch[lang]}
      className="flex h-10 items-center rounded-full border border-border bg-background/60 p-1 backdrop-blur"
    >
      {(["en", "ar"] as const).map((value) => (
        <button
          key={value}
          type="button"
          onClick={() => setLang(value as Lang)}
          aria-pressed={lang === value}
          className={cn(
            "flex h-8 items-center justify-center rounded-full px-3 text-xs font-semibold transition-colors outline-none focus-visible:ring-2 focus-visible:ring-ring/50",
            compact && "px-2.5",
            lang === value
              ? "bg-foreground text-background"
              : "text-muted-foreground hover:text-foreground"
          )}
        >
          {value === "en" ? "EN" : "ع"}
        </button>
      ))}
    </div>
  );
}

/** Mounted detector without setState-in-effect (satisfies react-hooks lint). */
const emptySubscribe = () => () => {};
const getMounted = () => true;
const getServerMounted = () => false;

/** Light/dark toggle with mounted guard (avoids SSR icon mismatch). */
function ThemeToggle() {
  const { lang } = useLang();
  const { resolvedTheme, setTheme } = useTheme();
  const mounted = useSyncExternalStore(emptySubscribe, getMounted, getServerMounted);

  return (
    <Button
      variant="ghost"
      size="icon"
      aria-label={
        mounted && resolvedTheme === "dark"
          ? copy.themeToLight[lang]
          : copy.themeToDark[lang]
      }
      className="size-10 rounded-full"
      onClick={() => setTheme(resolvedTheme === "dark" ? "light" : "dark")}
    >
      {mounted && resolvedTheme === "dark" ? (
        <Sun className="size-5" aria-hidden="true" />
      ) : (
        <Moon
          className={cn("size-5", !mounted && "opacity-0")}
          aria-hidden="true"
        />
      )}
    </Button>
  );
}
