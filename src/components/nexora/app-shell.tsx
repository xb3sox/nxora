"use client";

import * as React from "react";
import { AnimatePresence, motion, useAnimation } from "framer-motion";
import { useNexora, type ViewKey, type UserPrefs } from "@/lib/store";
import { makeT, langMeta, localDigits, serverMessage, biText, industryLabel } from "@/lib/i18n";
import { api, setSessionToken, clearSessionToken, type Person, type Opportunity, type DealRow, type InboxRow, type TaskRow } from "@/lib/api-client";
import { DURATIONS_S, EASINGS, SPRINGS, springTransition, staggerItems, useMotionSafe } from "@/lib/motion";
import { NexoraMark } from "./logo";
import { InlineSpinner, UserAvatar, StatusBadge, PriorityBadge, eyebrowClass } from "./shared";
import { PageFade } from "./motion-primitives";
import { cn } from "@/lib/utils";
import { useToast } from "@/hooks/use-toast";
import { useTheme } from "next-themes";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { CommandGroup, CommandInput, CommandItem, CommandList, Command as CommandRoot } from "@/components/ui/command";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription } from "@/components/ui/dialog";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuLabel, DropdownMenuSeparator, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from "@/components/ui/tooltip";
import {
  Sidebar, SidebarContent, SidebarFooter, SidebarGroup, SidebarGroupLabel, SidebarHeader, SidebarMenu,
  SidebarMenuButton, SidebarMenuItem, SidebarProvider, SidebarRail, useSidebar,
} from "@/components/ui/sidebar";
import { CheckCircle2, Keyboard, MoreHorizontal, PanelLeft, Radar } from "lucide-react";
import {
  Inbox, Target, Users, Handshake, CheckSquare, Sparkles, Settings,
  Search, Plus, Bell, Languages, Moon, Sun, LogOut, Zap, Building2,
} from "lucide-react";
import { CommandCenterView } from "./views/command-center";
import { InboxView } from "./views/inbox";
import { OpportunitiesView } from "./views/opportunities";
import { NetworkView } from "./views/network";
import { ActionCenterView } from "./views/action-center";
import { SettingsView } from "./views/settings";
import { DealRoomSkeleton, AiSkeleton, ConnectionsSkeleton } from "./view-skeletons";
import { MissionControl, MC_OPEN_EVENT } from "@/components/mission-control";
import { MissionControlPanel } from "@/components/mission-control/panel";
import { ErrorReporter } from "@/components/nexora/error-reporter";
import { useRefreshStream, useResourceRefresh } from "@/lib/use-refresh-stream";
import { NAV_FLAT, NAV_GROUPS, MOBILE_PRIMARY, MOBILE_MORE, type NavItem } from "./nav";
import { matchCriterionLabel } from "@/lib/matching-i18n";
import { AppShortcuts } from "./shortcuts-sheet";
import { useShortcutsStore } from "./use-shortcuts";

/* ================= O2 — lazy heavy views =================
   The three heaviest view modules by source weight are Channels
   (connections.tsx — the largest view chunk in the module graph and the
   only view pulling in the socket.io-client dependency closure), Deal Room
   (deal-room.tsx, ~70KB source) and Nexora AI (ai.tsx). They are statically
   imported by nothing else, so splitting them off the shell's module graph
   shrinks what /app must fetch and evaluate before first paint. The default
   landing view (Command Center) stays static on purpose: it is the first
   thing painted after sign-in and must never wait on a chunk fetch.

   Rendering contract (G5-3, measured): these views mount through a plain
   useState swap, NOT next/dynamic. next/dynamic mounts its loader via
   React.lazy + Suspense, and React deliberately throttles the first
   fallback → content reveal of a boundary (a ~300ms
   "just-noticeable-difference" floor): measured here at +277…+322ms on the
   FIRST nav to every lazy view even with the module prefetched and the
   import promise resolving in ~3ms. A state swap has no Suspense boundary,
   so a warmed view mounts exactly as fast as a statically imported one
   while still shipping as a separate chunk. The skeletons from
   view-skeletons.tsx render only while a module is genuinely in flight,
   never as a throttled reveal. */

type LazyViewComponent = React.ComponentType;
type LazyKey = "dealRoom" | "connections" | "ai";
interface LazyViews {
  dealRoom: LazyViewComponent | null;
  connections: LazyViewComponent | null;
  ai: LazyViewComponent | null;
}

const NO_LAZY_VIEWS: LazyViews = { dealRoom: null, connections: null, ai: null };

const loadDealRoomView = (): Promise<LazyViewComponent> =>
  import("./views/deal-room").then((m) => m.DealRoomView);
const loadConnectionsView = (): Promise<LazyViewComponent> =>
  import("./views/connections").then((m) => m.ConnectionsView);
const loadAiView = (): Promise<LazyViewComponent> =>
  import("./views/ai").then((m) => m.AiView);

const LAZY_LOADERS: Record<LazyKey, () => Promise<LazyViewComponent>> = {
  dealRoom: loadDealRoomView,
  connections: loadConnectionsView,
  ai: loadAiView,
};

/** Shared per-page-load promise cache: re-running an effect (every view
 *  switch) reuses the in-flight/settled promise instead of racing it, and
 *  the resolved component is stored in state exactly once. */
const lazyViewPromises: Partial<Record<LazyKey, Promise<LazyViewComponent>>> = {};

/** Once-per-page-load flag behind the nexora:idle-prefetch performance
 *  mark — lets timing tooling split the initial script set from the warmed
 *  chunks (performance.getEntriesByType("resource")). */
let warmMarked = false;

/** The three lazy view slots. Each module resolves once the session is up
 *  and the browser goes idle (requestIdleCallback, 2s cap; setTimeout
 *  fallback for engines without it) — or immediately when the user enters
 *  that view before the warm tick. Until a module lands its slot renders
 *  the matching ViewSkeleton; afterwards switching to the view is a
 *  synchronous render, the same speed as the statically imported views.
 *  `enabled` is the signed-in flag: the sign-in gate never warms chunks. */
function useLazyViews(view: ViewKey, enabled: boolean): LazyViews {
  const [views, setViews] = React.useState<LazyViews>(NO_LAZY_VIEWS);

  const start = React.useCallback((key: LazyKey) => {
    lazyViewPromises[key] ??= LAZY_LOADERS[key]();
    if (!warmMarked) {
      warmMarked = true;
      performance.mark("nexora:idle-prefetch");
    }
    void lazyViewPromises[key]!.then((comp) => {
      setViews((s) => (s[key] === comp ? s : { ...s, [key]: comp }));
    });
  }, []);

  React.useEffect(() => {
    if (!enabled) return;
    // The view the user just entered is needed NOW, not at idle — start
    // its fetch straight away so nobody waits on the idle scheduler.
    if (view === "deals") start("dealRoom");
    if (view === "channels") start("connections");
    if (view === "ai") start("ai");
    const warm = () => {
      start("dealRoom");
      start("connections");
      start("ai");
    };
    let handle: number;
    if (typeof window.requestIdleCallback === "function") {
      handle = window.requestIdleCallback(warm, { timeout: 2000 });
    } else {
      handle = window.setTimeout(warm, 1200);
    }
    return () => {
      if (typeof window.cancelIdleCallback === "function") {
        window.cancelIdleCallback(handle);
      } else {
        window.clearTimeout(handle);
      }
    };
  }, [enabled, view, start]);

  return views;
}

export function NexoraApp() {
  const { user, sessionLoading, lang, view, setSession, partners, setPrefs } = useNexora();

  // The refresh stream (D34, register #10) — ONE EventSource for the whole
  // app, alive exactly while signed in. Views subscribe per resource via
  // useResourceRefresh; the bell rides it too (see TopBar).
  useRefreshStream(!!user);

  React.useEffect(() => {
    api<{ user: unknown; partners: unknown[]; csrfToken?: string | null }>("/api/session")
      .then((d) => setSession(d.user as never, d.partners as never, d.csrfToken))
      .catch(() => setSession(null, []));
  }, [setSession]);

  // Server-synced automation preferences (D19) — lazy-provisioned with
  // sensible defaults on first read; there is nothing to configure before
  // first use. A failed load leaves prefs null and views fall back to the
  // same defaults the server would have returned.
  React.useEffect(() => {
    if (!user) return;
    api<{ prefs: UserPrefs }>("/api/preferences")
      .then((d) => setPrefs(d.prefs))
      .catch(() => { /* prefs stay null = default behavior */ });
  }, [user?.id, setPrefs]);

  // Any API 401 (expired cookie, signed out in another tab) returns the user to
  // the sign-in gate instead of a broken authenticated shell. The stored token
  // is dead by definition — drop it so no request keeps carrying it.
  React.useEffect(() => {
    const onUnauthorized = () => {
      clearSessionToken();
      setSession(null, partners);
    };
    window.addEventListener("nexora:unauthorized", onUnauthorized);
    return () => window.removeEventListener("nexora:unauthorized", onUnauthorized);
  }, [setSession, partners]);

  // Sync language → document direction (native RTL, not superficial).
  React.useEffect(() => {
    const dir = langMeta[lang].dir;
    document.documentElement.dir = dir;
    document.documentElement.lang = lang;
  }, [lang]);

  // O2 — the three lazy view slots (deal-room / connections / ai).
  const lazyViews = useLazyViews(view, !!user);

  if (sessionLoading) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-background">
        <div className="flex flex-col items-center gap-4">
          <NexoraMark className="h-12 w-12 animate-pulse" />
          <p className="text-[13px] text-muted-foreground tracking-[0.2em] font-medium">NEXORA</p>
        </div>
      </div>
    );
  }

  if (!user) return <SignInGate />;

  return (
    <TooltipProvider delayDuration={300}>
      <div className="flex h-dvh flex-col overflow-hidden bg-background">
        <SidebarProvider
          defaultOpen={sidebarDefaultOpen()}
          className="relative min-h-0! flex-1"
          style={{ "--sidebar-width": "232px" } as React.CSSProperties}
        >
          <AppSidebar />
          <MainColumn>
            {view === "command" && <CommandCenterView />}
            {view === "inbox" && <InboxView />}
            {view === "opportunities" && <OpportunitiesView />}
            {view === "network" && <NetworkView />}
            {view === "channels" && (lazyViews.connections ? <lazyViews.connections /> : <ConnectionsSkeleton />)}
            {view === "deals" && (lazyViews.dealRoom ? <lazyViews.dealRoom /> : <DealRoomSkeleton />)}
            {view === "actions" && <ActionCenterView />}
            {view === "ai" && (lazyViews.ai ? <lazyViews.ai /> : <AiSkeleton />)}
            {view === "settings" && <SettingsView />}
          </MainColumn>
        </SidebarProvider>
        <GlobalSearch />
        <QuickCaptureDialog />
        {/* App-wide keyboard shortcuts (U1): j/k roving, / search, g+digit
            views, ? reference sheet. Mounted only in the signed-in shell —
            the sign-in gate and the marketing site never run shortcuts. */}
        <AppShortcuts />
        {/* Mission Control (D52, reverses D24's default): no floating launcher
            for partners. Default → panel only, opened from the profile menu
            (or the bell's ops alert); =1 → the floating launcher too;
            =0 → off entirely (no entry, no reporter, no ops alert). */}
        {MC_LAUNCHER ? <MissionControl /> : MC_ENABLED && <MissionControlPanelHost />}
        {/* Client error reporter rides the same MC gate (D30). */}
        {MC_ENABLED && <ErrorReporter />}
        <StickyFooter />
      </div>
    </TooltipProvider>
  );
}

/* ================= Mission Control gate (D52) =================
   NEXT_PUBLIC_MISSION_CONTROL — inlined at build time:
     unset (default) → MC available from ONE explicit entry (profile menu ›
                       Mission Control); no floating element on any view.
     "1"             → also mounts the floating launcher (D24 behaviour).
     "0"             → MC off: no entry, no error reporter, no bell ops alert. */
const MC_ENABLED = process.env.NEXT_PUBLIC_MISSION_CONTROL !== "0";
const MC_LAUNCHER = process.env.NEXT_PUBLIC_MISSION_CONTROL === "1";

/** The MC side panel without its floating launcher — opens on the shared
 *  `mission-control:open` event (profile-menu entry, bell ops alert D32).
 *  The panel only fetches while open, so the hidden default costs nothing. */
function MissionControlPanelHost() {
  const [open, setOpen] = React.useState(false);
  React.useEffect(() => {
    const onOpen = () => setOpen(true);
    window.addEventListener(MC_OPEN_EVENT, onOpen);
    return () => window.removeEventListener(MC_OPEN_EVENT, onOpen);
  }, []);
  return <MissionControlPanel open={open} onOpenChange={setOpen} />;
}

/* ================= Sidebar — shadcn sidebar-07: grouped, collapses to icons (D74) =================
   Open by default from lg up; an icon rail below that. The partner's own
   choice (trigger, rail edge or Ctrl/⌘+B) is kept in the `sidebar_state`
   cookie the component writes. Phones keep MobileNav — the sheet variant
   is never opened because its trigger is hidden below md. */

function sidebarDefaultOpen(): boolean {
  if (typeof document === "undefined") return true;
  const saved = /(?:^|; )sidebar_state=(true|false)/.exec(document.cookie);
  return saved ? saved[1] === "true" : window.innerWidth >= 1024;
}

function AppSidebar() {
  const { lang, view, setView, user } = useNexora();
  const t = makeT(lang);
  const name = user ? biText(lang, user.name, user.nameAr) ?? user.name : "";
  return (
    <Sidebar
      data-testid="sidebar"
      collapsible="icon"
      side={langMeta[lang].dir === "rtl" ? "right" : "left"}
      className="absolute! h-full! border-sidebar-border"
    >
      <SidebarHeader className="h-14 flex-row items-center gap-2.5 border-b border-sidebar-border px-4 py-0 group-data-[collapsible=icon]:justify-center group-data-[collapsible=icon]:px-0">
        <NexoraMark className="h-7 w-7 shrink-0" />
        <span dir="ltr" className="font-semibold tracking-[0.22em] text-[13.5px] text-sidebar-accent-foreground group-data-[collapsible=icon]:hidden">
          NEXORA
        </span>
      </SidebarHeader>
      <SidebarContent className="nexora-scroll gap-0 py-1">
        <nav aria-label={t("mainNav")}>
          {NAV_GROUPS.map((group) => (
            <SidebarGroup key={group.id} className="py-1">
              <SidebarGroupLabel className={cn(eyebrowClass(lang), "font-semibold text-muted-foreground")}>
                {group.label[lang]}
              </SidebarGroupLabel>
              <SidebarMenu>
                {group.items.map((item) => {
                  const Icon = item.icon;
                  const active = view === item.key;
                  return (
                    <SidebarMenuItem key={item.key}>
                      <SidebarMenuButton
                        isActive={active}
                        aria-current={active ? "page" : undefined}
                        aria-label={item.label[lang]}
                        tooltip={item.label[lang]}
                        onClick={() => setView(item.key)}
                        className={cn(
                          "h-9 gap-2.5 text-[13.5px] font-medium text-sidebar-foreground/75 data-active:ring-1 data-active:ring-sidebar-border",
                          lang === "ar" && "font-arabic"
                        )}
                      >
                        <Icon className={active ? "text-primary" : "text-sidebar-foreground/70"} aria-hidden />
                        <span>{item.label[lang]}</span>
                      </SidebarMenuButton>
                    </SidebarMenuItem>
                  );
                })}
              </SidebarMenu>
            </SidebarGroup>
          ))}
        </nav>
      </SidebarContent>
      {user && (
        <SidebarFooter className="flex-row items-center gap-2.5 border-t border-sidebar-border px-4 py-3 group-data-[collapsible=icon]:justify-center group-data-[collapsible=icon]:px-0">
          <UserAvatar name={name} hue={user.hue} size={30} />
          <div className="min-w-0 group-data-[collapsible=icon]:hidden">
            <p dir="auto" className="truncate text-[13px] font-medium text-sidebar-accent-foreground">{name}</p>
            <p dir="auto" className="truncate text-[11px] text-sidebar-foreground/70">{biText(lang, user.title, user.titleAr) ?? ""}</p>
          </div>
        </SidebarFooter>
      )}
      <SidebarRail aria-label={t("toggleSidebar")} title={t("toggleSidebar")} />
    </Sidebar>
  );
}

/** Topbar button that opens/collapses the sidebar (md and up only). */
function SidebarToggle() {
  const { lang } = useNexora();
  const { toggleSidebar, state } = useSidebar();
  const label = makeT(lang)("toggleSidebar");
  return (
    <Button
      variant="ghost"
      size="icon"
      className="hidden size-8 shrink-0 text-muted-foreground md:inline-flex"
      aria-label={label}
      aria-expanded={state === "expanded"}
      title={label}
      onClick={toggleSidebar}
    >
      <PanelLeft className="h-4 w-4 rtl:rotate-180" aria-hidden />
    </Button>
  );
}

/* ================= Main column — topbar, mobile nav, PageFade view switch ================= */

function MainColumn({ children }: { children: React.ReactNode }) {
  const { lang, view } = useNexora();
  const t = makeT(lang);
  const current = NAV_FLAT.find((n) => n.key === view);
  return (
    <div className="flex min-h-0 min-w-0 flex-1 flex-col">
      <TopBar />
      <MobileNav />
      {/* pb-20 only when the opt-in Mission Control launcher is mounted
          (NEXT_PUBLIC_MISSION_CONTROL=1, D52): it reserves clearance for the
          48px FAB fixed at bottom-[calc(3rem+env(safe-area-inset-bottom))].
          Required clearance = FAB height (48) + its offset above the footer
          (48) − footer height (36) = 60px; pb-20 (80px) clears it with a 20px
          gap (D7). Default (no floating element) → the ordinary pb-6 gutter. */}
      <main className={cn("app-scroll min-h-0 min-w-0 flex-1 overflow-y-auto", MC_LAUNCHER ? "pb-20" : "pb-6")} aria-label={current?.label[lang] ?? t("commandCenter")}>
        {/* The chat view and the Channels hub fill the viewport height — the
            chat needs its full-height panel; Channels and Settings center their
            composition in the canvas (D5/D6 dead-space kill). Other views
            scroll naturally. D7: full-height views scroll INSIDE their PageFade
            box — a height:100% child whose content overflows spills past its
            border box, and Chrome does not extend the scroll area of `main`
            past spilled descendants, so main's padding-bottom would not protect
            that overflow. Scrolling inside the box pins every scrolled-out row
            to the box's bottom edge, which sits one bottom gutter above the
            footer (and clears the opt-in MC FAB). Inert when the content fits (desktop). */}
        <PageFade viewKey={view} className={view === "ai" || view === "channels" || view === "settings" ? "h-full min-h-0 overflow-y-auto" : undefined}>
          {children}
        </PageFade>
      </main>
    </div>
  );
}

/* ================= Mobile nav — 3 primary views + ONE "More" menu (#23) =================
   No horizontal strip: four equal cells that fit 390px with full labels. The views
   behind More (MOBILE_MORE) are one menu away, so every view is ≤ 2 taps. */

function MobileNav() {
  const { lang, view, setView } = useNexora();
  const t = makeT(lang);
  const safe = useMotionSafe();
  const moreActive = MOBILE_MORE.some((n) => n.key === view);

  const cell =
    "relative flex min-w-0 flex-col items-center justify-center gap-0.5 rounded-lg px-0.5 py-1.5 text-[11px] font-medium leading-tight transition-colors duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/50";
  const pill = (layoutKey: boolean) =>
    layoutKey &&
    (safe ? (
      <motion.span
        layoutId="nav-active-mobile"
        className="absolute inset-0 rounded-lg bg-muted ring-1 ring-border"
        transition={springTransition(SPRINGS.snappy)}
      />
    ) : (
      <span className="absolute inset-0 rounded-lg bg-muted ring-1 ring-border" />
    ));

  return (
    <nav
      aria-label={t("mainNav")}
      data-testid="mobile-nav"
      className="grid grid-cols-4 gap-0.5 border-b border-border/80 bg-card/75 px-1.5 py-1.5 backdrop-blur-md md:hidden"
    >
      {MOBILE_PRIMARY.map((item) => {
        const Icon = item.icon;
        const active = view === item.key;
        return (
          <button
            key={item.key}
            onClick={() => setView(item.key)}
            aria-current={active ? "page" : undefined}
            className={cn(cell, active ? "text-foreground" : "text-muted-foreground hover:text-foreground")}
          >
            {pill(active)}
            <Icon className={cn("relative z-10 h-4 w-4", active ? "text-primary" : "opacity-70")} aria-hidden />
            <span className={cn("relative z-10 w-full truncate text-center", lang === "ar" && "font-arabic")}>{item.label[lang]}</span>
          </button>
        );
      })}
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <button className={cn(cell, moreActive ? "text-foreground" : "text-muted-foreground hover:text-foreground")}>
            {pill(moreActive)}
            <MoreHorizontal className={cn("relative z-10 h-4 w-4", moreActive ? "text-primary" : "opacity-70")} aria-hidden />
            <span className={cn("relative z-10 w-full truncate text-center", lang === "ar" && "font-arabic")}>{t("moreViews")}</span>
          </button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end" className="w-56">
          {MOBILE_MORE.map((item) => {
            const Icon = item.icon;
            const active = view === item.key;
            return (
              <DropdownMenuItem
                key={item.key}
                onSelect={() => setView(item.key)}
                aria-current={active ? "page" : undefined}
                className={cn("gap-2.5 py-2 text-[13.5px]", active && "bg-accent/60 font-medium")}
              >
                <Icon className={cn("h-4 w-4", active ? "text-primary" : "text-muted-foreground")} aria-hidden />
                {item.label[lang]}
              </DropdownMenuItem>
            );
          })}
        </DropdownMenuContent>
      </DropdownMenu>
    </nav>
  );
}

/* ================= Top bar ================= */

/** Apple platforms use ⌘K; everything else shows Ctrl K. Client-only app,
 *  so reading navigator at module scope is hydration-safe. */
const isApple =
  typeof navigator !== "undefined" &&
  /Mac|iPhone|iPad/.test(navigator.userAgent || navigator.platform || "");

/** The eight lines the bell shows. Matches are listed last, so a long list of
 *  captures and tasks used to hide every new match: up to three places are
 *  kept for them, and whatever one kind leaves free the other may use. */
function bellItems<T extends { kind: string }>(all: T[]): T[] {
  const matches = all.filter((n) => n.kind === "match");
  const rest = all.filter((n) => n.kind !== "match");
  const kept = Math.min(matches.length, Math.max(3, 8 - rest.length));
  return [...rest.slice(0, 8 - kept), ...matches.slice(0, kept)];
}

function TopBar() {
  const { user, lang, view, setLang, setCmdk, setCapture, setSession, setView, openRecord, prefs } = useNexora();
  const current = NAV_FLAT.find((n) => n.key === view);
  const { theme, setTheme } = useTheme();
  const t = makeT(lang);
  const safe = useMotionSafe();
  const [notifOpen, setNotifOpen] = React.useState(false);
  const [notifications, setNotifications] = React.useState<Array<{ kind: string; id?: string; label: string; label2?: string; sub?: string }>>([]);
  // Refresh orchestrator (D34, register #10): the bell recomputes the moment
  // a capture lands, a task flips, or a server error is recorded — no polling
  // tick to wait for. The ref bridges to the effect-scoped loader.
  const reloadRef = React.useRef<() => void>(() => {});
  // "opportunities" too: a match decision clears its notification (D58).
  useResourceRefresh(["notifications", "inbox", "tasks", "opportunities"], () => reloadRef.current());

  React.useEffect(() => {
    let alive = true;
    const load = async () => {
      try {
        type MatchSide = { id: string; title: string; titleAr: string | null; mine: boolean };
        const [dash, tasks, errors, matchNotes] = await Promise.all([
          api<{ recentCaptures: InboxRow[]; counts: { newInbox: number } }>("/api/dashboard"),
          api<{ tasks: TaskRow[] }>("/api/tasks"),
          // Alert routing (D32): server errors from the MC ring buffer reach
          // the human through the same bell — one summary item, deep-links to
          // the MC Error log. Rides the MC env gate; best-effort like the rest.
          MC_ENABLED
            ? api<{ summary: { api24h: number } }>("/api/mission-control/errors").catch(() => null)
            : Promise.resolve(null),
          // New-match notifications (#36, D58): the server returns only pairs
          // whose BOTH opportunities the caller can see (R1).
          api<{ notifications: Array<{ id: string; a: MatchSide; b: MatchSide; score: number; reasons: string[] }> }>(
            "/api/matches/notifications"
          ).catch(() => null),
        ]);
        if (!alive) return;
        const items: Array<{ kind: string; id?: string; label: string; label2?: string; sub?: string }> = [];
        // Notification kinds respect the owner's preferences (D19); a null
        // prefs payload (not loaded / load failed) means "all defaults on".
        if (prefs === null || prefs.notifyNewCaptures) {
          // Only captures still needing review are notifications — the badge
          // must clear once the inbox is handled (one number, one meaning:
          // "things awaiting you", matching the Inbox NEW/PROCESSING count).
          for (const c of dash.recentCaptures ?? []) {
            if (c.status === "NEW" || c.status === "PROCESSING") {
              items.push({ kind: "inbox", id: c.id, label: biText(lang, c.senderName, c.senderNameAr) ?? c.senderName, sub: (biText(lang, c.content, c.contentAr) ?? "").slice(0, 70) });
            }
          }
        }
        const now = Date.now();
        if (prefs === null || prefs.notifyOverdueTasks) {
          for (const tk of tasks.tasks ?? []) {
            if (tk.status === "OPEN" && tk.dueAt && new Date(tk.dueAt).getTime() < now) {
              items.push({ kind: "task", id: tk.id, label: biText(lang, tk.title, tk.titleAr) ?? tk.title, sub: t("overdue") });
            }
          }
        }
        // Ops alerts are never preference-gated — they are rare by design and
        // mean the deployment itself needs a human look.
        const apiErrors = errors?.summary?.api24h ?? 0;
        if (apiErrors > 0) {
          items.push({
            kind: "ops",
            label: `${localDigits(lang, apiErrors)} ${t("opsErrorsAlert")}`,
            sub: t("opsErrorsSub"),
          });
        }
        // New matches come last: a single new opportunity can match many
        // records, and must not push captures / tasks / ops out of view.
        for (const m of matchNotes?.notifications ?? []) {
          const [own, other] = m.b.mine && !m.a.mine ? [m.b, m.a] : [m.a, m.b];
          const title = (o: MatchSide) => biText(lang, o.title, o.titleAr) ?? o.title;
          const why = m.reasons.map((k) => matchCriterionLabel(k, lang)).join(lang === "ar" ? "، " : ", ");
          items.push({
            kind: "match",
            // Opens the caller's own side: its sheet lists this match.
            id: own.id,
            label: title(own),
            label2: `↔ ${title(other)}`,
            sub: [t("newMatchNotice").replace("{score}", localDigits(lang, m.score)), why].filter(Boolean).join(" — "),
          });
        }
        setNotifications(items);
      } catch {
        /* notifications are best-effort */
      }
    };
    load();
    reloadRef.current = load;
    // Slow safety poll (2 min) covers the degraded case (SSE stream dead or
    // unsupported) — the stream is the primary refresh path now.
    const timer = setInterval(load, 120_000);
    return () => { alive = false; clearInterval(timer); };
  }, [t, prefs]);

  const signOut = async () => {
    try {
      await api("/api/session", { method: "DELETE" });
    } catch {
      /* sign out is best-effort */
    }
    clearSessionToken();
    setSession(null, []);
    // The roster must survive sign-out: an anonymous GET /api/session still
    // returns the partner list, so the gate never shows "no partner profiles".
    try {
      const d = await api<{ partners: never[] }>("/api/session");
      setSession(null, d.partners);
    } catch {
      /* roster stays empty — the gate also self-heals on mount */
    }
  };

  return (
    <header className="glass sticky top-0 z-20 flex h-14 shrink-0 items-center gap-2 px-3 md:px-5">
      <SidebarToggle />
      {/* Current view title — the one view-context label left after eyebrows
          were retired (D24). Hidden below md: there the MobileNav active pill
          already names the view and the topbar is icon-dense; from md up the
          sidebar rail may be icon-only (md–lg), so this becomes the primary
          label. Visual only — <main> keeps the aria-label (no duplication).
          D6: self-titled views (Settings) omit it — their in-body h1 already
          carries the same word, so the topbar never stacks the title twice. */}
      {current && !current.selfTitled && (
        <p
          className={cn(
            "hidden min-w-0 truncate text-[13px] font-medium text-foreground md:block",
            lang === "ar" && "font-arabic"
          )}
        >
          {current.label[lang]}
        </p>
      )}

      <div className="flex-1" />

      {/* data-search-opener marks the focus-return target when search was
          opened by a shortcut (#18 — GlobalSearch onCloseAutoFocus). */}
      <button
        data-search-opener
        onClick={() => setCmdk(true)}
        className="group hidden h-9 min-w-0 items-center gap-2 rounded-md border border-border bg-background/60 px-3 text-[13px] text-muted-foreground transition-colors duration-200 hover:bg-accent hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/50 sm:flex sm:max-w-[260px] sm:flex-1"
        aria-label={t("search")}
      >
        <Search className="h-3.5 w-3.5 shrink-0" aria-hidden />
        <span className="min-w-0 flex-1 truncate">{t("searchPlaceholder")}</span>
        {/* Latin keyboard hint is an LTR island; hidden below lg so squeezed
            widths never wrap or clip it (placeholder absorbs the space instead). */}
        <kbd
          dir="ltr"
          className="ms-auto hidden shrink-0 items-center whitespace-nowrap rounded border border-border bg-muted px-1.5 py-0.5 text-[10px] font-medium tnum lg:inline-flex"
        >
          {isApple ? "⌘K" : "Ctrl K"}
        </kbd>
      </button>
      <Button data-search-opener variant="ghost" size="icon" className="h-9 w-9 sm:hidden" onClick={() => setCmdk(true)} aria-label={t("search")}>
        <Search className="h-4 w-4" />
      </Button>

      <Button
        size="sm"
        onClick={() => setCapture(true)}
        className="press h-9 gap-1.5 bg-primary text-[13px] text-primary-foreground hover:bg-primary/90"
        aria-label={t("quickCapture")}
      >
        <Zap className="h-3.5 w-3.5" aria-hidden />
        <span className="hidden lg:inline">{t("quickCapture")}</span>
      </Button>

      <DropdownMenu open={notifOpen} onOpenChange={setNotifOpen}>
        <DropdownMenuTrigger asChild>
          <Button variant="ghost" size="icon" className="relative h-9 w-9" aria-label={t("notifications")}>
            <Bell className="h-4 w-4" aria-hidden />
            {notifications.length > 0 && (
              <span
                aria-hidden
                className="absolute -end-0.5 -top-0.5 flex h-4 min-w-4 items-center justify-center rounded-full border-2 border-background bg-primary px-1 text-[9.5px] font-semibold text-primary-foreground tnum"
              >
                {localDigits(lang, notifications.length > 9 ? "9+" : notifications.length)}
              </span>
            )}
          </Button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end" className="w-80">
          <DropdownMenuLabel className="text-[12px]">{t("notifications")}</DropdownMenuLabel>
          <DropdownMenuSeparator />
          {notifications.length === 0 && (
            <p className="px-3 py-6 text-center text-[13px] text-muted-foreground">{t("allClear")}</p>
          )}
          {bellItems(notifications).map((n, i) => (
            <DropdownMenuItem
              key={i}
              className="flex-col items-start gap-0.5 py-2.5"
              onSelect={() => {
                // Deep link: a capture notification opens Inbox + that capture's sheet.
                // Deferred past the dropdown's ~100ms close animation so the
                // view swap + sheet portal never mount while the menu portal
                // is still exiting — overlapping portal transitions are the
                // one observed source of a stuck, invisible blocking overlay.
                setNotifOpen(false);
                window.setTimeout(() => {
                  if (n.kind === "ops") {
                    // Ops alert deep-links to the MC panel's Error log (D32).
                    window.dispatchEvent(new Event("mission-control:open"));
                  } else if (n.kind === "inbox" && n.id) {
                    openRecord("inbox", n.id);
                  } else if (n.kind === "match" && n.id) {
                    // The opportunity sheet's Matches section lists this match.
                    openRecord("opportunity", n.id);
                  } else {
                    setView("actions");
                  }
                }, 120);
              }}
            >
              <span className="w-full truncate text-[13px] font-medium">{n.label}</span>
              {n.label2 && <span className="w-full truncate text-[13px] font-medium">{n.label2}</span>}
              {n.sub && <span className="w-full truncate text-[11.5px] text-muted-foreground">{n.sub}</span>}
            </DropdownMenuItem>
          ))}
        </DropdownMenuContent>
      </DropdownMenu>

      <Tooltip>
        <TooltipTrigger asChild>
          <button
            onClick={() => setLang(lang === "en" ? "ar" : "en")}
            aria-label={t("language")}
            className="flex h-9 shrink-0 items-center gap-1.5 rounded-full border border-border bg-background/60 px-2.5 text-[11.5px] font-semibold text-muted-foreground transition-colors duration-200 hover:bg-muted hover:text-foreground focus-visible:outline-none focus-visible:border-ring focus-visible:ring-2 focus-visible:ring-ring/50"
          >
            <Languages className="h-3.5 w-3.5" aria-hidden />
            <span>{lang === "en" ? "AR" : "EN"}</span>
          </button>
        </TooltipTrigger>
        <TooltipContent side="bottom">{lang === "en" ? "Switch to Arabic" : "التبديل إلى الإنجليزية"}</TooltipContent>
      </Tooltip>

      <Tooltip>
        <TooltipTrigger asChild>
          <Button
            variant="ghost"
            size="icon"
            className="relative h-9 w-9 overflow-hidden"
            onClick={() => setTheme(theme === "dark" ? "light" : "dark")}
            aria-label={theme === "dark" ? t("lightMode") : t("darkMode")}
          >
            {safe ? (
              <AnimatePresence mode="wait" initial={false}>
                <motion.span
                  key={theme}
                  className="grid place-items-center"
                  initial={{ rotate: -90, opacity: 0, scale: 0.7 }}
                  animate={{ rotate: 0, opacity: 1, scale: 1 }}
                  exit={{ rotate: 90, opacity: 0, scale: 0.7 }}
                  transition={{ duration: DURATIONS_S.fast, ease: EASINGS.standard }}
                >
                  {theme === "dark" ? <Sun className="h-4 w-4" aria-hidden /> : <Moon className="h-4 w-4" aria-hidden />}
                </motion.span>
              </AnimatePresence>
            ) : theme === "dark" ? (
              <Sun className="h-4 w-4" aria-hidden />
            ) : (
              <Moon className="h-4 w-4" aria-hidden />
            )}
          </Button>
        </TooltipTrigger>
        <TooltipContent side="bottom">{theme === "dark" ? t("lightMode") : t("darkMode")}</TooltipContent>
      </Tooltip>

      {user && (
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <button className="rounded-full focus:outline-none focus-visible:ring-2 focus-visible:ring-ring" aria-label={t("profile")}>
              <UserAvatar name={biText(lang, user.name, user.nameAr) ?? user.name} hue={user.hue} size={30} />
            </button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end" className="w-56">
            <DropdownMenuLabel>
              <p dir="auto" className="text-[13px] font-medium">{biText(lang, user.name, user.nameAr) ?? ""}</p>
              <p className="text-[11.5px] font-normal text-muted-foreground">{user.email ?? ""}</p>
            </DropdownMenuLabel>
            <DropdownMenuSeparator />
            <DropdownMenuItem onClick={() => setView("settings")}>
              <Settings className="h-3.5 w-3.5" /> {t("settings")}
            </DropdownMenuItem>
            {/* Discoverability for the shortcut layer (U1) — the ? key opens
                the same sheet, the menu row reaches mouse-first users. */}
            <DropdownMenuItem onClick={() => useShortcutsStore.getState().setHelpOpen(true)}>
              <Keyboard className="h-3.5 w-3.5" /> {t("shortcutsTitle")}
              <kbd
                dir="ltr"
                className="ms-auto rounded border border-border bg-muted px-1.5 py-0.5 text-[10px] font-medium text-muted-foreground"
              >
                ?
              </kbd>
            </DropdownMenuItem>
            {/* D52 — the ONE explicit Mission Control entry (no floating
                launcher by default). Deferred past the menu's close animation,
                same as the bell deep links (no overlapping portal exits). */}
            {MC_ENABLED && (
              <DropdownMenuItem onClick={() => window.setTimeout(() => window.dispatchEvent(new Event(MC_OPEN_EVENT)), 120)}>
                <Radar className="h-3.5 w-3.5" /> {t("missionControl")}
              </DropdownMenuItem>
            )}
            <DropdownMenuItem variant="destructive" onClick={signOut}>
              <LogOut className="h-3.5 w-3.5" /> {t("signOut")}
            </DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
      )}
    </header>
  );
}

/* ================= Sign-in gate ================= */

function SignInGate() {
  const { setSession, partners, lang, setLang } = useNexora();
  const t = makeT(lang);
  const { toast } = useToast();
  const safe = useMotionSafe();
  const shake = useAnimation();
  const [signingIn, setSigningIn] = React.useState<string | null>(null);
  const [succeeded, setSucceeded] = React.useState<string | null>(null);
  const [selectedPartner, setSelectedPartner] = React.useState<string | null>(null);
  const [code, setCode] = React.useState("");
  const [codeError, setCodeError] = React.useState(false);
  const codeRef = React.useRef<HTMLInputElement>(null);
  const ar = lang === "ar";
  // #52 — the first partner is visibly preselected, so the form always names
  // exactly who signs in (never an invisible fallback).
  const selected = partners.find((p) => p.id === selectedPartner) ?? partners[0] ?? null;
  const selectedName = selected ? biText(lang, selected.name, selected.nameAr) ?? selected.name : "";

  // Self-heal: a gate mounted with an empty roster (e.g. a sign-out that raced
  // its roster refetch) re-fetches GET /api/session — anonymous calls still
  // return the partner list, so the gate never strands the user.
  React.useEffect(() => {
    if (partners.length > 0) return;
    let alive = true;
    api<{ partners: never[] }>("/api/session")
      .then((d) => { if (alive && d.partners.length > 0) setSession(null, d.partners); })
      .catch(() => { /* roster unavailable — the empty state explains itself */ });
    return () => { alive = false; };
  }, [partners.length, setSession]);

  const signIn = async (p: { id: string; name: string }) => {
    if (signingIn || succeeded) return;
    setSigningIn(p.id);
    setCodeError(false);
    try {
      const r = await api<{ token?: string; user: unknown }>("/api/session", {
        method: "POST",
        json: { userId: p.id, code: code.trim() },
      });
      // Persist the session token so embedded preview contexts that block
      // cookies still authenticate every subsequent API call.
      if (r.token) setSessionToken(r.token);
      // Refresh the roster as an authenticated session (reveals partner
      // emails for the profile menu) and land on the home screen. The response
      // also carries the D45 CSRF token the store adopts with the session.
      const d = await api<{ user: never; partners: never[]; csrfToken?: string | null }>("/api/session");
      setSigningIn(null);
      setSucceeded(p.id);
      const reveal = () => setSession(d.user, d.partners, d.csrfToken);
      // Brief check morph on the chosen row before the app reveals.
      if (safe) {
        window.setTimeout(reveal, 480);
      } else {
        reveal();
      }
    } catch (e) {
      setSigningIn(null);
      const msg = e instanceof Error ? e.message : String(e);
      if (msg.toLowerCase().includes("access code")) {
        setCodeError(true);
        if (safe) {
          shake.set({ x: 0 });
          void shake.start({
            x: [0, -7, 7, -5, 5, -2, 0],
            transition: { duration: 0.32, ease: EASINGS.standard },
          });
        }
        requestAnimationFrame(() => codeRef.current?.focus());
        return;
      }
      toast({
        title: ar ? "تعذّر تسجيل الدخول" : "Sign-in failed",
        description: serverMessage(msg, lang),
        variant: "destructive",
      });
    }
  };

  /* Entrance choreography — one quiet cascade, logo first. */
  const enter = (delay: number) => ({
    initial: safe ? ({ opacity: 0, y: 12 } as const) : false,
    animate: { opacity: 1, y: 0 },
    transition: { duration: DURATIONS_S.slow, delay, ease: EASINGS.entrance },
  });

  return (
    <main className="flex min-h-screen items-center justify-center bg-background px-4">
      <div className="w-full max-w-sm">
        <div className="mb-8 flex flex-col items-center gap-3">
          <div className="rounded-xl border border-border bg-card elev-1 p-3">
            <NexoraMark className="h-11 w-11" />
          </div>
          <motion.div {...enter(0.1)} className="text-center">
            <p className="text-[20px] font-semibold tracking-[0.28em] text-foreground">NEXORA</p>
            {/* One tagline, in the active language only — rendering both here
                leaked Arabic under English (and vice-versa). The Latin line is
                an LTR island so RTL bidi never re-anchors its periods. */}
            {ar ? (
              <p className="mt-1.5 font-arabic text-[13px] text-muted-foreground" dir="rtl">
                الاتصال الذي يصنع الفرص
              </p>
            ) : (
              <p className="mt-1.5 text-[12px] tracking-wide text-muted-foreground" dir="ltr">
                Connections. Intelligence. Opportunity.
              </p>
            )}
          </motion.div>
        </div>
        <motion.div
          {...enter(0.22)}
          className="rounded-xl border border-border bg-card elev-1 p-5"
        >
          {/* Card header — partner-picker label + the pre-login language
              toggle (same affordance as the topbar, available BEFORE sign-in
              so an Arabic partner lands on an Arabic RTL gate). */}
          <div className="mb-3 flex items-center justify-between gap-2">
            <h1 className="text-[13px] font-medium text-muted-foreground">
              {ar ? "تسجيل الدخول كشريك" : "Sign in as a partner"}
            </h1>
            <button
              type="button"
              onClick={() => setLang(lang === "en" ? "ar" : "en")}
              aria-label={t("language")}
              title={lang === "en" ? "Switch to Arabic" : "التبديل إلى الإنجليزية"}
              className="press flex h-8 shrink-0 items-center gap-1.5 rounded-full border border-border bg-background/60 px-2.5 text-[11.5px] font-semibold text-muted-foreground transition-colors duration-200 hover:bg-muted hover:text-foreground focus-visible:outline-none focus-visible:border-ring focus-visible:ring-2 focus-visible:ring-ring/50"
            >
              <Languages className="h-3.5 w-3.5" aria-hidden />
              <span>{lang === "en" ? "AR" : "EN"}</span>
            </button>
          </div>
          <div className="space-y-2" role="group" aria-label={t("signInPartnerGroup")}>
            {partners.map((p, i) => {
              const busy = signingIn === p.id;
              const done = succeeded === p.id;
              const isSelected = selected?.id === p.id;
              return (
                <motion.div
                  key={p.id}
                  {...enter(0.3 + staggerItems(i, 0.06))}
                >
                  <button
                    onClick={() => {
                      // Clicking a card SELECTS the partner and focuses the
                      // access-code field — it never submits. The arrow reads
                      // as "go", but an empty-code POST would flash a false
                      // "Incorrect code" error before anything was typed.
                      // Sign-in submits only from the code form (Enter).
                      setSelectedPartner(p.id);
                      requestAnimationFrame(() => codeRef.current?.focus());
                    }}
                    // #52 — toggle-button semantics: exactly one row is
                    // pressed (the partner the form will sign in as).
                    aria-pressed={isSelected}
                    disabled={!!signingIn || succeeded !== null}
                    className={cn(
                      "group flex w-full items-center gap-3 rounded-xl border px-3.5 py-3 text-start transition-colors duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/60 disabled:opacity-60",
                      done
                        ? "border-primary/50 bg-primary/10"
                        : isSelected
                          ? "border-primary/60 bg-primary/[0.06] ring-1 ring-primary/40"
                          : "border-border bg-card hover:bg-accent disabled:hover:bg-card"
                    )}
                  >
                    <UserAvatar name={biText(lang, p.name, p.nameAr) ?? p.name} hue={p.hue} size={34} />
                    <div className="min-w-0 flex-1">
                      <p dir="auto" className="truncate text-[13.5px] font-medium text-foreground">{biText(lang, p.name, p.nameAr) ?? ""}</p>
                      <p dir="auto" className="truncate text-[11.5px] text-muted-foreground">{biText(lang, p.title, p.titleAr) ?? ""}</p>
                    </div>
                    {done ? (
                      <motion.span
                        initial={safe ? { scale: 0.4, opacity: 0 } : false}
                        animate={{ scale: 1, opacity: 1 }}
                        transition={{ type: "spring", stiffness: SPRINGS.snappy.stiffness, damping: SPRINGS.snappy.damping }}
                        className="grid place-items-center"
                        aria-hidden
                      >
                        <CheckCircle2 className="h-5 w-5 text-primary" />
                      </motion.span>
                    ) : busy ? (
                      <InlineSpinner className="text-muted-foreground motion-reduce:animate-none" />
                    ) : isSelected ? (
                      // Selected marker — a filled radio dot, readable without hover.
                      <span aria-hidden className="grid size-5 shrink-0 place-items-center rounded-full border-2 border-primary">
                        <span className="size-2 rounded-full bg-primary" />
                      </span>
                    ) : (
                      <span aria-hidden className="size-5 shrink-0 rounded-full border-2 border-border transition-colors duration-150 group-hover:border-muted-foreground/50" />
                    )}
                  </button>
                </motion.div>
              );
            })}
            {partners.length === 0 && (
              <motion.p {...enter(0.3)} className="py-3 text-center text-[13px] leading-relaxed text-muted-foreground">
                {ar
                  ? "الشبكة غير مهيأة بعد — لا توجد ملفات شركاء للدخول. أعد المحاولة لاحقًا."
                  : "The network isn't set up yet — no partner profiles to sign in with. Please try again later."}
              </motion.p>
            )}
          </div>
          {partners.length > 0 && (
            <motion.div {...enter(0.3 + staggerItems(partners.length, 0.06) + 0.06)} className="mt-4">
              <label htmlFor="access-code" className="text-[11.5px] font-medium text-muted-foreground">
                {ar ? "رمز الدخول" : "Access code"}
              </label>
              <motion.div animate={shake} className="mt-1.5">
                <input
                  id="access-code"
                  ref={codeRef}
                  type="password"
                  value={code}
                  onChange={(e) => { setCode(e.target.value); setCodeError(false); }}
                  onKeyDown={(e) => {
                    if (e.key !== "Enter") return;
                    // Empty code: a POST would flash a false "Incorrect code"
                    // error before anything was typed — just prompt for input.
                    if (!code.trim()) {
                      requestAnimationFrame(() => codeRef.current?.focus());
                      return;
                    }
                    // Sign in the visibly selected partner (first row by default).
                    if (selected) signIn(selected);
                  }}
                  dir="ltr"
                  autoComplete="current-password"
                  placeholder={ar ? "••••••••" : "Enter your access code"}
                  aria-invalid={codeError}
                  className={cn(
                    // focus-visible ring on top of the border shift (U1
                    // focus-ring sweep) — the caret alone is not enough on
                    // the one input every sign-in passes through.
                    "w-full rounded-lg border bg-background px-3 py-2.5 text-[13px] text-foreground outline-none transition-colors duration-150 placeholder:text-muted-foreground focus-visible:ring-2 focus-visible:ring-ring/50",
                    codeError
                      ? "border-destructive/60 focus:border-destructive"
                      : "border-border focus:border-muted-foreground/40"
                  )}
                />
              </motion.div>
              {codeError && (
                <p role="alert" className="mt-1.5 text-[11.5px] text-destructive">
                  {ar ? "رمز غير صحيح — حاول مرة أخرى." : "Incorrect code — try again."}
                </p>
              )}
              {/* Visible submit affordance — Enter-only submission is hostile
                  on touch devices. Disabled until a code is typed so an eager
                  tap never flashes a false "Incorrect code" error. */}
              <Button
                type="submit"
                onClick={() => {
                  if (selected) signIn(selected);
                }}
                disabled={!code.trim() || !!signingIn || succeeded !== null}
                className="press mt-3.5 h-10 w-full text-[13.5px] font-semibold"
              >
                {signingIn ? (
                  <>
                    <InlineSpinner className="h-4 w-4" />
                    {ar ? "جارٍ الدخول…" : "Signing in…"}
                  </>
                ) : (
                  // #52 — the button names exactly who signs in.
                  <span dir="auto" className="min-w-0 truncate">{t("signInAs").replace("{name}", selectedName)}</span>
                )}
              </Button>
            </motion.div>
          )}
        </motion.div>
        <motion.p
          {...enter(0.5)}
          className={cn("mt-6 text-center text-[10.5px] text-muted-foreground", ar ? "font-arabic" : "tracking-wide")}
        >
          {ar ? "شبكة الأعمال الذكية — للشركاء فقط" : "The Intelligent Business Network — partners only"}
        </motion.p>
      </div>
    </main>
  );
}

/* ================= Global search (Cmd/Ctrl+K) ================= */

type SearchCompany = { id: string; name: string; nameAr?: string | null; industry?: string | null; location?: string | null };
type SearchResults = {
  contacts: Person[];
  companies: SearchCompany[];
  opportunities: Opportunity[];
  deals: DealRow[];
  tasks: TaskRow[];
  inbox: InboxRow[];
};
/** #18 — four distinct states: idle (empty query), loading (debouncing OR
 *  in flight), error (the latest request failed), done (the latest request
 *  succeeded). "No results" renders ONLY in `done` with zero displayable rows. */
type SearchStatus = "idle" | "loading" | "error" | "done";

/** Visible topbar search opener (wide button at sm+, icon button below sm) —
 *  the "defined equivalent" focus returns to when search was opened by a
 *  shortcut (nothing had focus) or the opener has since disappeared. */
function visibleSearchOpener(): HTMLElement | null {
  const all = Array.from(document.querySelectorAll<HTMLElement>("[data-search-opener]"));
  return all.find((el) => el.getClientRects().length > 0) ?? null;
}

function GlobalSearch() {
  const { cmdkOpen, setCmdk, lang, setView, setCapture, openRecord } = useNexora();
  const t = makeT(lang);
  const [q, setQ] = React.useState("");
  const [results, setResults] = React.useState<SearchResults | null>(null);
  const [status, setStatus] = React.useState<SearchStatus>("idle");
  /** Element focused when the palette opened — captured in a layout effect,
   *  i.e. BEFORE Radix's FocusScope moves focus into the input. */
  const openerRef = React.useRef<HTMLElement | null>(null);

  React.useLayoutEffect(() => {
    if (!cmdkOpen) return;
    const el = document.activeElement;
    openerRef.current = el instanceof HTMLElement && el !== document.body ? el : null;
  }, [cmdkOpen]);

  React.useEffect(() => {
    const down = (e: KeyboardEvent) => {
      if ((e.key === "k" || e.key === "K") && (e.metaKey || e.ctrlKey)) {
        e.preventDefault();
        setCmdk(true);
      }
    };
    document.addEventListener("keydown", down);
    return () => document.removeEventListener("keydown", down);
  }, [setCmdk]);

  // Closing the palette resets it — adjusted during render (react-hooks v7
  // set-state-in-effect) instead of a synchronous setState in an effect body.
  // `false` initial covers the mount-open edge the old effect handled too.
  const [prevCmdkOpen, setPrevCmdkOpen] = React.useState(false);
  if (cmdkOpen !== prevCmdkOpen) {
    setPrevCmdkOpen(cmdkOpen);
    if (!cmdkOpen) {
      setQ("");
      setResults(null);
      setStatus("idle");
    }
  }

  // Every query change resets to the matching state during render: empty →
  // idle; non-empty → loading straight away, so the debounce window can never
  // flash "No results" before the real answer lands.
  const [prevQ, setPrevQ] = React.useState("");
  if (q !== prevQ) {
    setPrevQ(q);
    setResults(null);
    setStatus(q.trim() ? "loading" : "idle");
  }

  React.useEffect(() => {
    if (!q.trim()) return;
    // `alive` drops the reply of any query but the latest (the cleanup runs
    // on the next keystroke), so a slow stale response can never win.
    let alive = true;
    const timer = setTimeout(async () => {
      try {
        const d = await api<SearchResults>(`/api/search?q=${encodeURIComponent(q)}`);
        if (!alive) return;
        setResults(d);
        setStatus("done");
      } catch {
        if (!alive) return;
        setResults(null);
        setStatus("error");
      }
    }, 220);
    return () => { alive = false; clearTimeout(timer); };
  }, [q]);

  const go = (view: ViewKey) => {
    setView(view);
    setCmdk(false);
  };

  const r = results;
  const count = r
    ? (r.contacts?.length ?? 0) + (r.companies?.length ?? 0) + (r.opportunities?.length ?? 0) +
      (r.deals?.length ?? 0) + (r.tasks?.length ?? 0) + (r.inbox?.length ?? 0)
    : 0;

  return (
    <Dialog open={cmdkOpen} onOpenChange={setCmdk}>
      <DialogContent
        className="overflow-hidden p-0 top-[22%] translate-y-0 sm:max-w-xl"
        showCloseButton={false}
        // #18 — focus returns to the visible opener; when search was opened by
        // a shortcut (nothing focused) or the opener is gone/hidden, to the
        // visible topbar search button — never to <body>. (Radix's modal
        // default only refocuses a DialogTrigger, and this palette has none.)
        onCloseAutoFocus={(e) => {
          const opener = openerRef.current;
          openerRef.current = null;
          const target =
            opener && opener.isConnected && opener.getClientRects().length > 0 ? opener : visibleSearchOpener();
          if (target) {
            e.preventDefault();
            target.focus();
          }
        }}
      >
        <DialogHeader className="sr-only">
          <DialogTitle>{t("search")}</DialogTitle>
          <DialogDescription>{t("searchDialogDescription")}</DialogDescription>
        </DialogHeader>
        <CommandRoot shouldFilter={false} className="[&_[cmdk-group-heading]]:text-muted-foreground [&_[cmdk-group-heading]]:px-2 [&_[cmdk-group-heading]]:font-medium [&_[cmdk-item]]:px-2">
          <CommandInput placeholder={t("searchPlaceholder")} value={q} onValueChange={setQ} />
          <CommandList className="nexora-scroll max-h-[380px]">
            {status === "loading" && (
              <p role="status" className="px-4 py-3 text-[13px] text-muted-foreground">{t("searching")}</p>
            )}
            {status === "error" && (
              <p role="alert" className="px-4 py-3 text-[13px] text-destructive">{t("searchFailed")}</p>
            )}
            {status === "done" && count === 0 && (
              <p role="status" className="px-4 py-6 text-center text-[13px] text-muted-foreground">{t("noResults")}</p>
            )}
            {status === "idle" && (
              <CommandGroup heading={t("quickActions")}>
                <CommandItem onSelect={() => { setCapture(true); setCmdk(false); }}>
                  <Zap className="h-4 w-4" /> {t("quickCapture")}
                </CommandItem>
                <CommandItem onSelect={() => go("opportunities")}>
                  <Plus className="h-4 w-4" /> {t("newOpportunity")}
                </CommandItem>
                <CommandItem onSelect={() => go("network")}>
                  <Plus className="h-4 w-4" /> {t("newContact")}
                </CommandItem>
                <CommandItem onSelect={() => go("ai")}>
                  <Sparkles className="h-4 w-4" /> {t("nexoraAI")}
                </CommandItem>
              </CommandGroup>
            )}
            {status === "done" && r && r.contacts.length > 0 && (
              <CommandGroup heading={t("people")}>
                {r.contacts.map((c) => (
                  <CommandItem key={c.id} onSelect={() => go("network")} value={`c-${c.id}`}>
                    <Users className="h-4 w-4 text-muted-foreground" />
                    <span dir="auto" className="min-w-0 truncate">{biText(lang, c.name, c.nameAr) ?? ""}</span>
                    <span dir="auto" className="hidden min-w-0 truncate text-muted-foreground text-[12px] sm:inline">{biText(lang, c.title, c.titleAr) ?? biText(lang, c.company?.name, c.company?.nameAr) ?? ""}</span>
                  </CommandItem>
                ))}
              </CommandGroup>
            )}
            {status === "done" && r && (r.companies?.length ?? 0) > 0 && (
              <CommandGroup heading={t("companies")}>
                {r.companies.map((co) => (
                  // Record focus on THIS company (People view, Companies tab) —
                  // never a generic page.
                  <CommandItem key={co.id} onSelect={() => { openRecord("company", co.id); setCmdk(false); }} value={`co-${co.id}`}>
                    <Building2 className="h-4 w-4 text-muted-foreground" />
                    <span dir="auto" className="min-w-0 truncate">{biText(lang, co.name, co.nameAr) ?? co.name}</span>
                    {co.industry && (
                      <span dir="auto" className="hidden min-w-0 truncate text-muted-foreground text-[12px] sm:inline">{industryLabel(co.industry, lang)}</span>
                    )}
                  </CommandItem>
                ))}
              </CommandGroup>
            )}
            {status === "done" && r && r.opportunities.length > 0 && (
              <CommandGroup heading={t("opportunities")}>
                {r.opportunities.map((o) => (
                  <CommandItem key={o.id} onSelect={() => go("opportunities")} value={`o-${o.id}`}>
                    <Target className="h-4 w-4 text-muted-foreground" />
                    <span dir="auto" className="truncate">{biText(lang, o.title, o.titleAr) ?? ""}</span>
                    <StatusBadge status={o.status} />
                  </CommandItem>
                ))}
              </CommandGroup>
            )}
            {status === "done" && r && r.deals.length > 0 && (
              <CommandGroup heading={t("deals")}>
                {r.deals.map((d) => (
                  <CommandItem key={d.id} onSelect={() => go("deals")} value={`d-${d.id}`}>
                    <Handshake className="h-4 w-4 text-muted-foreground" />
                    <span dir="auto" className="truncate">{biText(lang, d.title, d.titleAr) ?? ""}</span>
                    <StatusBadge status={d.status} />
                  </CommandItem>
                ))}
              </CommandGroup>
            )}
            {status === "done" && r && r.tasks.length > 0 && (
              <CommandGroup heading={t("tasks")}>
                {r.tasks.map((tk) => (
                  <CommandItem key={tk.id} onSelect={() => go("actions")} value={`t-${tk.id}`}>
                    <CheckSquare className="h-4 w-4 text-muted-foreground" />
                    <span dir="auto" className="truncate">{biText(lang, tk.title, tk.titleAr) ?? ""}</span>
                    <PriorityBadge priority={tk.priority} />
                  </CommandItem>
                ))}
              </CommandGroup>
            )}
            {status === "done" && r && r.inbox.length > 0 && (
              <CommandGroup heading={t("inbox")}>
                {r.inbox.map((m) => (
                  <CommandItem key={m.id} onSelect={() => go("inbox")} value={`i-${m.id}`}>
                    <Inbox className="h-4 w-4 text-muted-foreground" />
                    <span dir="auto" className="truncate">{biText(lang, m.senderName, m.senderNameAr) ?? ""}: {(biText(lang, m.content, m.contentAr) ?? "").slice(0, 50)}</span>
                  </CommandItem>
                ))}
              </CommandGroup>
            )}
          </CommandList>
        </CommandRoot>
      </DialogContent>
    </Dialog>
  );
}

/* ================= Quick Capture ================= */

function QuickCaptureDialog() {
  const { captureOpen, setCapture, lang, user, prefs } = useNexora();
  const t = makeT(lang);
  const { toast } = useToast();
  const [channel, setChannel] = React.useState("MANUAL");
  const [senderName, setSenderName] = React.useState("");
  const [content, setContent] = React.useState("");
  const [originalRef, setOriginalRef] = React.useState("");
  const [contentError, setContentError] = React.useState(false);
  const [saving, setSaving] = React.useState(false);

  // The owner's default capture channel (D19) preselects itself — one less
  // decision on every capture. TELEGRAM is a first-class channel here too.
  const defaultChannel = prefs?.defaultCaptureChannel ?? "MANUAL";

  // Applied during render on every (captureOpen, defaultChannel) transition —
  // react-hooks v7 set-state-in-effect — with the same semantics the effect
  // had: the default (re)selects whenever the dialog opens or the preference
  // changes while it is open; manual picks in between are left alone.
  const [appliedChannel, setAppliedChannel] = React.useState<{ open: boolean; channel: string } | null>(null);
  if (appliedChannel === null || appliedChannel.open !== captureOpen || appliedChannel.channel !== defaultChannel) {
    setAppliedChannel({ open: captureOpen, channel: defaultChannel });
    if (captureOpen) setChannel(defaultChannel);
  }

  const submit = async () => {
    // Client-side required validation — the message names the actual problem,
    // never a generic "Something went wrong".
    if (!content.trim()) {
      setContentError(true);
      return;
    }
    setSaving(true);
    try {
      await api("/api/inbox", {
        method: "POST",
        json: {
          channel,
          senderName: senderName.trim() || user?.name,
          content: content.trim(),
          originalRef: originalRef.trim() || undefined,
        },
      });
      // Recipe (U3): outcome first ("Captured — AI processing started", same as
      // Inbox uploads), then the capture itself — first line as the context,
      // dir="auto" because user text can arrive in either script.
      const first = content.trim().split("\n")[0] ?? "";
      const preview = first.length > 60 ? `${first.slice(0, 60).trimEnd()}…` : first;
      toast({
        title: t("captureIngested"),
        description: preview ? <span dir="auto">{preview}</span> : undefined,
      });
      setCapture(false);
      setChannel(defaultChannel);
      setSenderName("");
      setContent("");
      setOriginalRef("");
      setContentError(false);
      window.dispatchEvent(new Event("nexora:refresh"));
    } catch (e) {
      toast({ title: t("errorTitle"), description: e instanceof Error ? e.message : String(e), variant: "destructive" });
    } finally {
      setSaving(false);
    }
  };

  return (
    <Dialog open={captureOpen} onOpenChange={setCapture}>
      <DialogContent className="sm:max-w-md" dir={langMeta[lang].dir}>
        <DialogHeader>
          <DialogTitle className="text-[15px]">{t("quickCapture")}</DialogTitle>
          <DialogDescription className="text-[13px]">{t("captureDialogSub")}</DialogDescription>
        </DialogHeader>
        <div className="space-y-3.5">
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div className="space-y-1.5">
              <Label className="text-[13px]">{t("channel")}</Label>
              <Select value={channel} onValueChange={setChannel}>
                <SelectTrigger className="h-9 text-[13px]"><SelectValue /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="MANUAL">{t("manual")}</SelectItem>
                  <SelectItem value="WHATSAPP">{t("whatsapp")}</SelectItem>
                  <SelectItem value="TELEGRAM">{t("telegram")}</SelectItem>
                  <SelectItem value="VOICE">{t("voice")}</SelectItem>
                  <SelectItem value="DOCUMENT">{t("document")}</SelectItem>
                  <SelectItem value="EMAIL">{t("emailChannel")}</SelectItem>
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-1.5">
              <Label className="text-[13px]">{t("sender")}</Label>
              <Input value={senderName} onChange={(e) => setSenderName(e.target.value)} placeholder={user?.name} className="h-9 text-[13px]" />
            </div>
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="capture-content" className="text-[13px]">{t("captureContent")} *</Label>
            <Textarea
              id="capture-content"
              value={content}
              onChange={(e) => { setContent(e.target.value); setContentError(false); }}
              rows={5}
              className="text-[13.5px]"
              aria-invalid={contentError || undefined}
              aria-describedby={contentError ? "capture-content-error" : undefined}
              placeholder={t("capturePlaceholder")}
            />
            {contentError && (
              <p id="capture-content-error" role="alert" className="text-[11.5px] text-destructive">{t("captureRequired")}</p>
            )}
          </div>
          <div className="space-y-1.5">
            <Label className="text-[13px]">{t("referenceOptional")}</Label>
            <Input value={originalRef} onChange={(e) => setOriginalRef(e.target.value)} placeholder={t("referencePlaceholder")} className="h-9 text-[13px]" />
          </div>
          <div className="flex justify-end gap-2 pt-1">
            <Button variant="ghost" size="sm" className="press" onClick={() => setCapture(false)}>{t("cancel")}</Button>
            <Button size="sm" className="press" onClick={submit} disabled={saving}>
              {saving ? <><InlineSpinner className="h-3.5 w-3.5" /> {t("loading")}</> : t("create")}
            </Button>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}

/* ================= Sticky footer — brand lockup only =================
   Premium-audit chrome diet (P0-4): the marketing tagline and version pill
   left the working surface — a product screen is not a brochure. The footer
   keeps only the wordmark so the sticky-bottom layout contract holds;
   the version lives in Settings. */

function StickyFooter() {
  return (
    <footer className="mt-auto shrink-0 border-t border-border/60 bg-background/60">
      <div className="flex h-9 items-center px-4 pb-[env(safe-area-inset-bottom)] md:px-6">
        {/* Latin brand lockup — one LTR island so the wordmark never gets
            reordered by RTL bidi. */}
        <span dir="ltr" className="flex shrink-0 items-center gap-2">
          <NexoraMark compact className="h-3.5 w-3.5 shrink-0 opacity-70" />
          <span className="text-[10.5px] font-semibold tracking-[0.22em] text-muted-foreground">NEXORA</span>
        </span>
      </div>
    </footer>
  );
}
