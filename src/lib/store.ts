"use client";

import { create } from "zustand";
import { persist } from "zustand/middleware";
import type { Lang } from "@/lib/i18n";

export type ViewKey =
  | "command"
  | "inbox"
  | "opportunities"
  | "network"
  | "connections"
  | "deals"
  | "actions"
  | "evidence"
  | "ai"
  | "settings";

export interface SessionUser {
  id: string;
  email: string | null;
  name: string;
  title: string;
  hue: number;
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
  setSession: (user: SessionUser | null, partners: SessionUser[]) => void;
  setLang: (lang: Lang) => void;
  setTheme: (theme: "light" | "dark") => void;
  setView: (view: ViewKey) => void;
  setCmdk: (open: boolean) => void;
  setCapture: (open: boolean) => void;
}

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
      setSession: (user, partners) => set({ user, partners, sessionLoading: false }),
      setLang: (lang) => set({ lang }),
      setTheme: (theme) => set({ theme }),
      setView: (view) => set({ view }),
      setCmdk: (cmdkOpen) => set({ cmdkOpen }),
      setCapture: (captureOpen) => set({ captureOpen }),
    }),
    {
      name: "nexora-prefs",
      partialize: (s) => ({ lang: s.lang, theme: s.theme, view: s.view }),
    }
  )
);
