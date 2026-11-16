"use client";

import { useEffect, useSyncExternalStore } from "react";

/**
 * Marketing-site language store — English (LTR) and Arabic (RTL).
 *
 * Architecture notes:
 * - Module-level store + useSyncExternalStore = hydration-safe. The server
 *   always renders English; after hydration React immediately re-renders in
 *   the visitor's stored/detected language without a hydration mismatch.
 * - A pre-paint inline script in src/app/page.tsx sets <html lang/dir> for
 *   returning Arabic visitors BEFORE first paint, so the RTL frame (fonts,
 *   layout direction, scrollbars) is correct even before React hydrates.
 * - LangSync applies <html lang/dir> on every language change afterwards.
 */

export type Lang = "en" | "ar";
export type Dir = "ltr" | "rtl";

const STORAGE_KEY = "nexora-lang";

let current: Lang | null = null;
const listeners = new Set<() => void>();

function detect(): Lang {
  if (typeof window === "undefined") return "en";
  try {
    const stored = window.localStorage.getItem(STORAGE_KEY);
    if (stored === "en" || stored === "ar") return stored;
  } catch {
    /* storage unavailable (private mode) — fall through */
  }
  return (navigator.language || "").toLowerCase().startsWith("ar")
    ? "ar"
    : "en";
}

function getSnapshot(): Lang {
  if (current === null) current = detect();
  return current;
}

function getServerSnapshot(): Lang {
  return "en";
}

function applyDocument(lang: Lang) {
  if (typeof document === "undefined") return;
  document.documentElement.lang = lang;
  document.documentElement.dir = lang === "ar" ? "rtl" : "ltr";
}

export function setLang(next: Lang) {
  current = next;
  try {
    window.localStorage.setItem(STORAGE_KEY, next);
  } catch {
    /* ignore */
  }
  applyDocument(next);
  listeners.forEach((listener) => listener());
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export function useLang() {
  const lang = useSyncExternalStore(subscribe, getSnapshot, getServerSnapshot);
  return {
    lang,
    isAr: lang === "ar",
    dir: (lang === "ar" ? "rtl" : "ltr") as Dir,
    setLang,
  };
}

/** Applies <html lang/dir> whenever the language changes (incl. after hydration). */
export function LangSync() {
  const { lang, dir } = useLang();
  useEffect(() => {
    document.documentElement.lang = lang;
    document.documentElement.dir = dir;
  }, [lang, dir]);
  return null;
}

/**
 * Class helper for the small "micro" labels that were mono/uppercase/tracked
 * in English. Letter-spacing and uppercase break Arabic script, so Arabic
 * gets a clean semi-bold instead.
 */
export function microClass(isAr: boolean): string {
  return isAr
    ? "font-arabic text-xs font-semibold"
    : "font-mono text-[11px] font-medium uppercase tracking-[0.14em]";
}
