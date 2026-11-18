"use client";

import { create } from "zustand";
import { persist } from "zustand/middleware";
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
  title: string;
  hue: number;
}

/** Cross-view record focus: "open THIS capture/deal/opportunity", not just its view. */
export type FocusKind = "inbox" | "opportunity" | "deal" | "task" | "contact";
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
}

interface NexoraState {
  user: SessionUser | null;
  partners: SessionUser[];
  sessionLoading: boolean;
  lang: Lang;
  theme: "light" | "dark";
  view: ViewKey;
  cmdkOpen: boolean;
  captureOpen: boolean;
  /** Record to open once the target view mounts (consumed on read). */
  focus: RecordFocus | null;
  /** Prefill for the New opportunity dialog (consumed on read). */
  oppDraft: OpportunityDraft | null;
  setSession: (user: SessionUser | null, partners: SessionUser[]) => void;
  setLang: (lang: Lang) => void;
  setTheme: (theme: "light" | "dark") => void;
  setView: (view: ViewKey) => void;
  setCmdk: (open: boolean) => void;
  setCapture: (open: boolean) => void;
  /** Navigate to the right view AND open this specific record there. */
  openRecord: (kind: FocusKind, id: string) => void;
  clearFocus: () => void;
  /** Hand an AI-extracted draft to the Opportunities view. */
  startOpportunityDraft: (draft: OpportunityDraft) => void;
  clearOppDraft: () => void;
}

/** Map a focus kind onto the view that owns it. */
const FOCUS_VIEW: Record<FocusKind, ViewKey> = {
  inbox: "inbox",
  opportunity: "opportunities",
  deal: "deals",
  task: "actions",
  contact: "network",
};

export const useNexora = create<NexoraState>()(
  persist(
    (set) => ({
      user: null,
      partners: [],
      sessionLoading: true,
      lang: "en",
      theme: "light",
      view: "command",
      cmdkOpen: false,
      captureOpen: false,
      focus: null,
      oppDraft: null,
      setSession: (user, partners) => set({ user, partners, sessionLoading: false }),
      setLang: (lang) => set({ lang }),
      setTheme: (theme) => set({ theme }),
      setView: (view) => set({ view }),
      setCmdk: (cmdkOpen) => set({ cmdkOpen }),
      setCapture: (captureOpen) => set({ captureOpen }),
      openRecord: (kind, id) => set({ view: FOCUS_VIEW[kind], focus: { kind, id } }),
      clearFocus: () => set({ focus: null }),
      startOpportunityDraft: (draft) => set({ view: "opportunities", oppDraft: draft }),
      clearOppDraft: () => set({ oppDraft: null }),
    }),
    {
      name: "nexora-prefs",
      partialize: (s) => ({ lang: s.lang, theme: s.theme, view: s.view }),
      // Legacy stored views (e.g. removed "evidence") must never brick the app.
      merge: (persisted, current) => {
        const p = (persisted ?? {}) as Partial<Pick<NexoraState, "lang" | "theme" | "view">>;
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
