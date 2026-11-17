"use client";

import { useEffect, useState, useSyncExternalStore } from "react";
import Link from "next/link";
import { ArrowRight, Menu, Moon, Sun } from "lucide-react";
import { motion } from "framer-motion";
import type { Variants } from "framer-motion";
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
import {
  DURATIONS_S,
  EASINGS,
  SPRINGS,
  springTransition,
  staggerItems,
  rtlX,
  useMotionSafe,
} from "@/lib/motion";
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

/** Scroll threshold (px) at which the bar gains its frosted surface. */
const SCROLL_THRESHOLD = 8;

/**
 * Sticky bilingual nav. Transparent over the hero; gains a frosted .glass
 * surface with a hairline once scrolled past 8px. Desktop links carry a
 * scale-x hover underline that slides from the inline-start edge. The
 * language pill slides its indicator with a layoutId spring. In Arabic the
 * mobile sheet opens from the left (the trigger sits at the inline-end,
 * which is the left edge in RTL).
 */
export function Nav() {
  const { lang, isAr } = useLang();
  const [scrolled, setScrolled] = useState(false);
  const [open, setOpen] = useState(false);

  useEffect(() => {
    const onScroll = () => setScrolled(window.scrollY > SCROLL_THRESHOLD);
    onScroll();
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => window.removeEventListener("scroll", onScroll);
  }, []);

  // Sheet links slide in from the inline-start edge, staggered.
  const sheetLinkVariants: Variants = {
    hidden: { opacity: 0, x: -rtlX(isAr ? "rtl" : "ltr") },
    show: (i: number) => ({
      opacity: 1,
      x: 0,
      transition: {
        duration: DURATIONS_S.base,
        delay: 0.05 + staggerItems(i),
        ease: EASINGS.entrance,
      },
    }),
  };

  return (
    <header
      className={cn(
        "sticky top-0 z-50 w-full transition-[background-color,border-color,box-shadow] duration-300",
        scrolled
          ? "glass shadow-[0_12px_32px_-24px_rgb(16_27_45_/_0.5)]"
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
                className="group relative flex min-h-11 items-center rounded-md px-3 text-sm text-muted-foreground transition-colors outline-none hover:text-foreground focus-visible:bg-muted focus-visible:text-foreground focus-visible:ring-3 focus-visible:ring-ring/50"
              >
                {copy[link.key][lang]}
                <span
                  aria-hidden="true"
                  className="absolute inset-x-3 bottom-1.5 h-px origin-left scale-x-0 bg-foreground/60 transition-transform duration-200 ease-out group-focus-visible:scale-x-100 group-hover:scale-x-100 ltr:origin-left rtl:origin-right"
                />
              </a>
            </li>
          ))}
        </ul>

        <div className="flex items-center gap-2">
          <ThemeToggle />
          <LangToggle compact={false} />

          <Button
            asChild
            className="press hidden h-11 rounded-lg px-5 text-sm font-medium shadow-sm md:inline-flex"
          >
            <Link href="/app" className="group/cta">
              {copy.navCta[lang]}
              <ArrowRight
                className="size-4 transition-transform duration-200 group-hover/cta:translate-x-0.5 rtl:-scale-x-100 rtl:group-hover/cta:-translate-x-0.5"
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
                  {NAV_LINKS.map((link, index) => (
                    <motion.li
                      key={link.href}
                      custom={index}
                      variants={sheetLinkVariants}
                      initial="hidden"
                      animate="show"
                    >
                      <SheetClose asChild>
                        <a
                          href={link.href}
                          className="flex min-h-11 items-center rounded-lg px-3 text-[15px] text-foreground outline-none hover:bg-muted focus-visible:ring-3 focus-visible:ring-ring/50"
                        >
                          {copy[link.key][lang]}
                        </a>
                      </SheetClose>
                    </motion.li>
                  ))}
                </ul>
                <motion.div
                  initial={{ opacity: 0 }}
                  animate={{ opacity: 1 }}
                  transition={{ duration: DURATIONS_S.base, delay: 0.22 }}
                  className="mt-4 flex items-center gap-2 px-3"
                >
                  <LangToggle compact />
                  <ThemeToggle />
                </motion.div>
                <SheetClose asChild className="mt-4">
                  <Button
                    asChild
                    className="press h-11 rounded-lg px-5 text-sm font-medium"
                  >
                    <Link href="/app" className="group/cta">
                      {copy.navCta[lang]}
                      <ArrowRight
                        className="size-4 transition-transform duration-200 group-hover/cta:translate-x-0.5 rtl:-scale-x-100 rtl:group-hover/cta:-translate-x-0.5"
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

/** EN / العربية segmented language switch with a sliding indicator. */
export function LangToggle({ compact = false }: { compact?: boolean }) {
  const { lang } = useLang();
  const motionSafe = useMotionSafe();
  const pillId = compact ? "nx-lang-pill-compact" : "nx-lang-pill";

  return (
    <div
      role="group"
      aria-label={copy.languageSwitch[lang]}
      className="flex h-10 items-center rounded-full border border-border bg-background/60 p-1 backdrop-blur"
    >
      {(["en", "ar"] as const).map((value) => {
        const active = lang === value;
        return (
          <button
            key={value}
            type="button"
            onClick={() => setLang(value as Lang)}
            aria-pressed={active}
            className={cn(
              "relative flex h-8 items-center justify-center rounded-full px-3 text-xs font-semibold transition-colors outline-none focus-visible:ring-2 focus-visible:ring-ring/50",
              compact && "px-2.5",
              active
                ? "text-background"
                : "text-muted-foreground hover:text-foreground"
            )}
          >
            {active ? (
              motionSafe ? (
                <motion.span
                  layoutId={pillId}
                  aria-hidden="true"
                  className="absolute inset-0 rounded-full bg-foreground"
                  transition={springTransition(SPRINGS.snappy)}
                />
              ) : (
                <span
                  aria-hidden="true"
                  className="absolute inset-0 rounded-full bg-foreground"
                />
              )
            ) : null}
            <span className={cn("relative", value === "ar" && "font-arabic")}>
              {value === "en" ? "EN" : compact ? "ع" : "العربية"}
            </span>
          </button>
        );
      })}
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
