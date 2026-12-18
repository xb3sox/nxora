"use client";

import type * as React from "react";
import {
  LayoutDashboard, Inbox, Target, Users, MessagesSquare, Handshake, CheckSquare, Sparkles, Settings,
} from "lucide-react";
import type { ViewKey } from "@/lib/store";

/* ================= Navigation model =================
   IA principles:
   - The four verbs of the core promise get top billing:
     capture (Inbox), discover (Opportunities), close (Deals), remember (Follow-ups).
   - "Network" is the trusted-relationship group: People you know +
     Channels their conversations arrive on.
   - Nothing internal (verification chain, delivery tooling) surfaces here.

   Lives here (not in app-shell) because it is shared truth: the sidebar,
   the mobile pill nav AND the keyboard shortcut layer (g + 1-9, use-shortcuts.ts)
   all key off NAV_FLAT, so the digit order can never drift from the rail. */

export interface NavItem {
  key: ViewKey;
  icon: React.ComponentType<{ className?: string }>;
  label: { en: string; ar: string };
  /** True when the view's own body opens with the SAME word as this label
   *  (its ViewHeader h1). The topbar label then steps aside (D6) so the
   *  word never stacks twice — the in-body h1 is the single title.
   *  Sidebar, mobile pill nav and <main aria-label> are unaffected: they
   *  are navigation/landmark context, not page titles. */
  selfTitled?: boolean;
}

export const NAV_GROUPS: Array<{ id: string; label: { en: string; ar: string }; items: NavItem[] }> = [
  {
    id: "workspace",
    label: { en: "Workspace", ar: "مساحة العمل" },
    items: [
      { key: "command", icon: LayoutDashboard, label: { en: "Home", ar: "الرئيسية" } },
      { key: "inbox", icon: Inbox, label: { en: "Inbox", ar: "صندوق الوارد" }, selfTitled: true },
      { key: "opportunities", icon: Target, label: { en: "Opportunities", ar: "الفرص" }, selfTitled: true },
      { key: "deals", icon: Handshake, label: { en: "Deals", ar: "الصفقات" }, selfTitled: true },
      { key: "actions", icon: CheckSquare, label: { en: "Follow-ups", ar: "المتابعات" }, selfTitled: true },
    ],
  },
  {
    id: "network",
    label: { en: "Network", ar: "الشبكة" },
    items: [
      { key: "network", icon: Users, label: { en: "People", ar: "الأشخاص" }, selfTitled: true },
      { key: "channels", icon: MessagesSquare, label: { en: "Channels", ar: "القنوات" }, selfTitled: true },
    ],
  },
  {
    id: "assist",
    label: { en: "Assistant", ar: "المساعد" },
    items: [
      { key: "ai", icon: Sparkles, label: { en: "Nexora AI", ar: "نيكسورا الذكي" }, selfTitled: true },
    ],
  },
  {
    id: "system",
    label: { en: "System", ar: "النظام" },
    items: [
      { key: "settings", icon: Settings, label: { en: "Settings", ar: "الإعدادات" }, selfTitled: true },
    ],
  },
];

export const NAV_FLAT: NavItem[] = NAV_GROUPS.flatMap((g) => g.items);

/* Phone nav (#23): the home screen + the first two verbs of the promise
   (capture, discover) stay one tap away; every other view sits behind ONE
   "More" menu — four cells that fit 390px with full labels, so all
   9 views are reachable in at most 2 taps and nothing scrolls sideways. */
const MOBILE_PRIMARY_KEYS: ViewKey[] = ["command", "inbox", "opportunities"];
export const MOBILE_PRIMARY: NavItem[] = NAV_FLAT.filter((n) => MOBILE_PRIMARY_KEYS.includes(n.key));
export const MOBILE_MORE: NavItem[] = NAV_FLAT.filter((n) => !MOBILE_PRIMARY_KEYS.includes(n.key));
