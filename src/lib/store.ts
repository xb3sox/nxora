"use client";

import { create } from "zustand";
import { createJSONStorage, persist, type StateStorage } from "zustand/middleware";
import type { Lang } from "@/lib/i18n";

export type ViewKey =
  | "command"
  | "inbox"
  | "opportunities"
  | "network"
  | "channels"
  | "deals"
  | "actions"
  | "ai"
  | "settings";

export interface SessionUser {
  id: string;
  email: string | null;
  name: string;
  /** Arabic mirror (D23) — biText picks it for AR views when present. */
  nameAr?: string | null;
  title: string;
  titleAr?: string | null;
  hue: number;
}

/** Cross-view record focus: "open THIS capture/deal/opportunity", not just its view. */
export type FocusKind = "inbox" | "opportunity" | "deal" | "task" | "contact" | "company";
export interface RecordFocus {
  kind: FocusKind;
  id: string;
}

/** Draft payload bridging Inbox AI extraction → New opportunity form. */
export interface OpportunityDraft {
  title?: string;
  category?: string;
  budget?: string;
  currency?: string;
  location?: string;
  timeline?: string;
  requirements?: string;
  offer?: string;
  description?: string;
  /** Extracted person name — matched against existing contacts by the form. */
  personName?: string;
}

/** Draft payload bridging an accepted match (or any surface) → New deal form. */
export interface DealDraft {
  opportunityId?: string;
  title?: string;
  /** Arabic mirror of the title — authored from the records' AR sides, never machine-translated. */
  titleAr?: string;
  counterparty?: string;
  /** Arabic mirror of the counterparty name — authored from the records' AR
   *  sides (contact/owner nameAr), never machine-translated. */
  counterpartyAr?: string;
  value?: string;
  currency?: string;
}

/** Server-side automation preferences (D19) — lazy-provisioned with sensible
 *  defaults by GET /api/preferences, auto-saved from Settings with optimistic
 *  UI. Mirrors the Prisma UserPrefs model (src/lib/prefs.ts owns the enums). */
export interface UserPrefs {
  autoSyncSources: boolean;
  defaultWatchMode: "ALL" | "MENTIONS" | "SUMMARY";
  autoCreateContacts: boolean;
  defaultCaptureChannel: string;
  notifyOverdueTasks: boolean;
  notifyNewCaptures: boolean;
  /** U2 — first-run onboarding checklist dismissal (server-persisted). */
  onboardingDismissed: boolean;
}

interface NexoraState {
  user: SessionUser | null;
  partners: SessionUser[];
  sessionLoading: boolean;
  /** D45 CSRF double-submit token — derived per session by the server
   *  (HMAC of the session token), delivered by GET /api/session, echoed by
   *  api() via x-csrf-token on every mutation. In-memory ONLY (never
   *  persisted — it is re-fetched with the session on every load, and a
   *  403 self-heal re-fetches it mid-flight). */
  csrfToken: string | null;
  lang: Lang;
  view: ViewKey;
  /** Server-synced automation prefs (D19); null until /api/preferences loads. */
  prefs: UserPrefs | null;
  cmdkOpen: boolean;
  captureOpen: boolean;
  /** Record to open once the target view mounts (consumed on read). */
  focus: RecordFocus | null;
  /** Prefill for the New opportunity dialog (consumed on read). */
  oppDraft: OpportunityDraft | null;
  /** Prefill for the New deal dialog (consumed on read). */
  dealDraft: DealDraft | null;
  /** Adopt the session response (GET/POST /api/session). Passing no csrfToken
   *  (sign-out / anonymous roster refetch) clears it. */
  setSession: (user: SessionUser | null, partners: SessionUser[], csrfToken?: string | null) => void;
  /** Update ONLY the CSRF token (api() self-heal — refreshes it without
   *  touching user/partners/sessionLoading). */
  setCsrfToken: (token: string | null) => void;
  setLang: (lang: Lang) => void;
  setPrefs: (prefs: UserPrefs) => void;
  setView: (view: ViewKey) => void;
  setCmdk: (open: boolean) => void;
  setCapture: (open: boolean) => void;
  /** Navigate to the right view AND open this specific record there. */
  openRecord: (kind: FocusKind, id: string) => void;
  clearFocus: () => void;
  /** Hand an AI-extracted draft to the Opportunities view. */
  startOpportunityDraft: (draft: OpportunityDraft) => void;
  clearOppDraft: () => void;
  /** Hand a prefilled deal (e.g. from an accepted match) to the Deal Room. */
  startDealDraft: (draft: DealDraft) => void;
  clearDealDraft: () => void;
}

/** Map a focus kind onto the view that owns it. */
const FOCUS_VIEW: Record<FocusKind, ViewKey> = {
  inbox: "inbox",
  opportunity: "opportunities",
  deal: "deals",
  task: "actions",
  contact: "network",
  company: "network",
};

/** The ONE shared language key. The marketing site (marketing/lang.tsx) and
 *  the app both read/write `nexora-lang`, so choosing العربية on the landing
 *  page carries into the app and vice versa. Theme/view stay app-local under
 *  `nexora-prefs`. */
const SHARED_LANG_KEY = "nexora-lang";

/** First-visit browser-language detection — this is an Arabic-first product.
 *  A persisted choice ALWAYS wins: zustand persist overwrites the initial
 *  value with the stored one (nexora-prefs, or the shared nexora-lang key via
 *  sharedLangStorage) whenever any choice exists, so detection only applies
 *  on a TRUE first visit with nothing stored anywhere. Mirrors the pre-paint
 *  langBoot script in src/app/page.tsx and src/app/app/page.tsx so the
 *  document direction and the store language can never disagree. */
function detectInitialLang(): Lang {
  if (typeof window === "undefined") return "en";
  try {
    const stored = window.localStorage.getItem(SHARED_LANG_KEY);
    if (stored === "en" || stored === "ar") return stored;
  } catch {
    /* storage unavailable (private mode) — fall through to detection */
  }
  return (navigator.language || "").toLowerCase().startsWith("ar") ? "ar" : "en";
}

/** Zustand storage that keeps `nexora-prefs` as the app-preferences blob while
 *  syncing `lang` with the shared `nexora-lang` key in BOTH directions:
 *  - read: a shared language choice overrides stored app prefs (landing wins
 *    over a stale app setting); if the shared key is absent it is bootstrapped
 *    once from legacy app prefs (migration for pre-unification users).
 *  - write: every persisted change mirrors the language into the shared key. */
const sharedLangStorage: StateStorage = {
  getItem: (name) => {
    if (typeof window === "undefined") return null;
    let raw: string | null = null;
    let shared: string | null = null;
    try {
      raw = window.localStorage.getItem(name);
      shared = window.localStorage.getItem(SHARED_LANG_KEY);
    } catch {
      return null;
    }
    if (shared !== "en" && shared !== "ar") {
      // One-time migration: bootstrap the shared key from legacy app prefs so
      // the landing page inherits a language chosen inside the app.
      try {
        const legacy = raw ? (JSON.parse(raw) as { state?: { lang?: unknown } }).state?.lang : undefined;
        if (legacy === "en" || legacy === "ar") window.localStorage.setItem(SHARED_LANG_KEY, legacy);
      } catch {
        /* malformed prefs — nothing to bootstrap */
      }
      return raw;
    }
    // Shared key wins — a landing-page choice carries into the app.
    if (!raw) return JSON.stringify({ state: { lang: shared }, version: 0 });
    try {
      const parsed = JSON.parse(raw) as { state?: { lang?: unknown } };
      if (parsed?.state && parsed.state.lang !== shared) {
        parsed.state.lang = shared;
        return JSON.stringify(parsed);
      }
    } catch {
      return JSON.stringify({ state: { lang: shared }, version: 0 });
    }
    return raw;
  },
  setItem: (name, value) => {
    try {
      window.localStorage.setItem(name, value);
    } catch {
      /* storage unavailable */
    }
    try {
      const lang = (JSON.parse(value) as { state?: { lang?: unknown } }).state?.lang;
      if (lang === "en" || lang === "ar") window.localStorage.setItem(SHARED_LANG_KEY, lang);
    } catch {
      /* ignore */
    }
  },
  removeItem: (name) => {
    try {
      window.localStorage.removeItem(name);
    } catch {
      /* ignore */
    }
  },
};

export const useNexora = create<NexoraState>()(
  persist(
    (set) => ({
      user: null,
      partners: [],
      sessionLoading: true,
      csrfToken: null,
      lang: detectInitialLang(),
      view: "command",
      prefs: null,
      cmdkOpen: false,
      captureOpen: false,
      focus: null,
      oppDraft: null,
      dealDraft: null,
      setSession: (user, partners, csrfToken) =>
        set({ user, partners, csrfToken: csrfToken ?? null, sessionLoading: false }),
      setCsrfToken: (csrfToken) => set({ csrfToken }),
      setLang: (lang) => set({ lang }),
      setPrefs: (prefs) => set({ prefs }),
      setView: (view) => set({ view }),
      setCmdk: (cmdkOpen) => set({ cmdkOpen }),
      setCapture: (captureOpen) => set({ captureOpen }),
      openRecord: (kind, id) => set({ view: FOCUS_VIEW[kind], focus: { kind, id } }),
      clearFocus: () => set({ focus: null }),
      startOpportunityDraft: (draft) => set({ view: "opportunities", oppDraft: draft }),
      clearOppDraft: () => set({ oppDraft: null }),
      startDealDraft: (draft) => set({ view: "deals", dealDraft: draft }),
      clearDealDraft: () => set({ dealDraft: null }),
    }),
    {
      name: "nexora-prefs",
      storage: createJSONStorage(() => sharedLangStorage),
      // Theme is intentionally NOT here: next-themes owns it (single source of
      // truth, D19 cleanup) and persists under its own key. Only lang + view
      // are app-local prefs.
      partialize: (s) => ({ lang: s.lang, view: s.view }),
      // Legacy stored views (e.g. removed "evidence") must never brick the app.
      merge: (persisted, current) => {
        const p = (persisted ?? {}) as Partial<Pick<NexoraState, "lang" | "view">>;
        const validViews = new Set<ViewKey>([
          "command", "inbox", "opportunities", "network", "channels", "deals", "actions", "ai", "settings",
        ]);
        return {
          ...current,
          ...p,
          view: validViews.has(p.view as ViewKey) ? (p.view as ViewKey) : "command",
        } as NexoraState;
      },
    }
  )
);
