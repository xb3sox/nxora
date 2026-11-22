"use client";

import * as React from "react";
import { AnimatePresence, motion, useAnimation } from "framer-motion";
import { useNexora, type ViewKey, type UserPrefs } from "@/lib/store";
import { makeT, langMeta, localDigits, serverMessage, biText } from "@/lib/i18n";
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
import { CommandEmpty, CommandGroup, CommandInput, CommandItem, CommandList, Command as CommandRoot } from "@/components/ui/command";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription } from "@/components/ui/dialog";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuLabel, DropdownMenuSeparator, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from "@/components/ui/tooltip";
import { ArrowRight, CheckCircle2 } from "lucide-react";
import {
  LayoutDashboard, Inbox, Target, Users, MessagesSquare, Handshake, CheckSquare, Sparkles, Settings,
  Search, Plus, Bell, Languages, Moon, Sun, LogOut, Zap,
} from "lucide-react";
import { CommandCenterView } from "./views/command-center";
import { InboxView } from "./views/inbox";
import { OpportunitiesView } from "./views/opportunities";
import { NetworkView } from "./views/network";
import { ConnectionsView } from "./views/connections";
import { DealRoomView } from "./views/deal-room";
import { ActionCenterView } from "./views/action-center";
import { AiView } from "./views/ai";
import { SettingsView } from "./views/settings";
import { MissionControl } from "@/components/mission-control";
import { ErrorReporter } from "@/components/nexora/error-reporter";
import { useRefreshStream, useResourceRefresh } from "@/lib/use-refresh-stream";

/* ================= Navigation model =================
   IA principles:
   - The four verbs of the core promise get top billing:
     capture (Inbox), discover (Opportunities), close (Deals), remember (Follow-ups).
   - "Network" is the trusted-relationship group: People you know +
     Channels their conversations arrive on.
   - Nothing internal (verification chain, delivery tooling) surfaces here. */

interface NavItem {
  key: ViewKey;
  icon: React.ComponentType<{ className?: string }>;
  label: { en: string; ar: string };
}

const NAV_GROUPS: Array<{ id: string; label: { en: string; ar: string }; items: NavItem[] }> = [
  {
    id: "workspace",
    label: { en: "Workspace", ar: "مساحة العمل" },
    items: [
      { key: "command", icon: LayoutDashboard, label: { en: "Command Center", ar: "مركز القيادة" } },
      { key: "inbox", icon: Inbox, label: { en: "Inbox", ar: "صندوق الوارد" } },
      { key: "opportunities", icon: Target, label: { en: "Opportunities", ar: "الفرص" } },
      { key: "deals", icon: Handshake, label: { en: "Deals", ar: "الصفقات" } },
      { key: "actions", icon: CheckSquare, label: { en: "Follow-ups", ar: "المتابعات" } },
    ],
  },
  {
    id: "network",
    label: { en: "Network", ar: "الشبكة" },
    items: [
      { key: "network", icon: Users, label: { en: "People", ar: "الأشخاص" } },
      { key: "channels", icon: MessagesSquare, label: { en: "Channels", ar: "القنوات" } },
    ],
  },
  {
    id: "assist",
    label: { en: "Assistant", ar: "المساعد" },
    items: [
      { key: "ai", icon: Sparkles, label: { en: "Nexora AI", ar: "نيكسورا الذكي" } },
    ],
  },
  {
    id: "system",
    label: { en: "System", ar: "النظام" },
    items: [
      { key: "settings", icon: Settings, label: { en: "Settings", ar: "الإعدادات" } },
    ],
  },
];

const NAV_FLAT: NavItem[] = NAV_GROUPS.flatMap((g) => g.items);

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
        <div className="flex min-h-0 flex-1">
          <Sidebar />
          <MainColumn>
            {view === "command" && <CommandCenterView />}
            {view === "inbox" && <InboxView />}
            {view === "opportunities" && <OpportunitiesView />}
            {view === "network" && <NetworkView />}
            {view === "channels" && <ConnectionsView />}
            {view === "deals" && <DealRoomView />}
            {view === "actions" && <ActionCenterView />}
            {view === "ai" && <AiView />}
            {view === "settings" && <SettingsView />}
          </MainColumn>
        </div>
        <GlobalSearch />
        <QuickCaptureDialog />
        {/* Mission Control — delivery tooling on the product surface (D24).
            ON by default; opt back out with NEXT_PUBLIC_MISSION_CONTROL=0. */}
        {process.env.NEXT_PUBLIC_MISSION_CONTROL !== "0" && <MissionControl />}
        {/* Client error reporter rides the same MC gate (D30). */}
        {process.env.NEXT_PUBLIC_MISSION_CONTROL !== "0" && <ErrorReporter />}
        <StickyFooter />
      </div>
    </TooltipProvider>
  );
}

/* ================= Sidebar — grouped rail with sliding active pill ================= */

function Sidebar() {
  const { lang, view, setView, user } = useNexora();
  const t = makeT(lang);
  return (
    <aside
      data-testid="sidebar"
      className="relative hidden md:flex md:w-[64px] lg:w-[232px] shrink-0 flex-col border-e border-sidebar-border bg-sidebar text-sidebar-foreground"
    >
      <div className="flex h-14 items-center gap-2.5 border-b border-sidebar-border px-4 lg:px-5">
        <NexoraMark className="h-7 w-7 shrink-0" />
        <span className="hidden lg:block font-semibold tracking-[0.22em] text-[13.5px] text-sidebar-accent-foreground">
          NEXORA
        </span>
      </div>
      <nav className="flex-1 overflow-y-auto nexora-scroll px-2 py-3 lg:px-2.5" aria-label={t("mainNav")}>
        {NAV_GROUPS.map((group, gi) => (
          <div key={group.id}>
            {/* Rail mode: quiet divider instead of the eyebrow */}
            {gi > 0 && <div aria-hidden className="mx-auto my-2.5 h-px w-6 bg-sidebar-border lg:hidden" />}
            {/* Eyebrow sizes come from eyebrowClass (11px EN / 11.5px AR — the
                type floor); no smaller per-group override. */}
            <p className={cn("hidden lg:block px-2.5 pb-1.5 pt-4", eyebrowClass(lang), "font-semibold text-muted-foreground")}>
              {group.label[lang]}
            </p>
            <div className="space-y-0.5">
              {group.items.map((item) => (
                <NavButton
                  key={item.key}
                  item={item}
                  active={view === item.key}
                  lang={lang}
                  onSelect={() => setView(item.key)}
                />
              ))}
            </div>
          </div>
        ))}
      </nav>
      <div className="border-t border-sidebar-border px-4 py-3 lg:px-5">
        {user && (
          <div className="flex items-center justify-center gap-2.5 lg:justify-start">
            <UserAvatar name={biText(lang, user.name, user.nameAr) ?? user.name} hue={user.hue} size={30} />
            <div className="hidden min-w-0 lg:block">
              <p dir="auto" className="truncate text-[13px] font-medium text-sidebar-accent-foreground">{biText(lang, user.name, user.nameAr) ?? ""}</p>
              <p dir="auto" className="truncate text-[11px] text-sidebar-foreground/70">{biText(lang, user.title, user.titleAr) ?? ""}</p>
            </div>
          </div>
        )}
      </div>
    </aside>
  );
}

function NavButton({
  item,
  active,
  lang,
  onSelect,
}: {
  item: NavItem;
  active: boolean;
  lang: "en" | "ar";
  onSelect: () => void;
}) {
  const safe = useMotionSafe();
  const Icon = item.icon;
  return (
    <button
      onClick={onSelect}
      aria-current={active ? "page" : undefined}
      // Accessible name survives icon-only rail mode (md–lg, where the label
      // span is display:none and contributes nothing to the accessible name).
      aria-label={item.label[lang]}
      title={item.label[lang]}
      className={cn(
        "group relative flex w-full items-center gap-2.5 rounded-lg px-2 py-1.5 text-[13.5px] font-medium transition-colors duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/50",
        active
          ? "text-sidebar-accent-foreground"
          : "text-sidebar-foreground/75 hover:bg-sidebar-accent/70 hover:text-sidebar-accent-foreground"
      )}
    >
      {/* Sliding pill — one shared layout element glides behind the active row */}
      {active &&
        (safe ? (
          <motion.span
            layoutId="nav-active"
            className="absolute inset-0 rounded-lg bg-sidebar-accent ring-1 ring-sidebar-border"
            transition={springTransition(SPRINGS.soft)}
          />
        ) : (
          <span className="absolute inset-0 rounded-lg bg-sidebar-accent ring-1 ring-sidebar-border" />
        ))}
      <span className="relative z-10 grid size-7 shrink-0 place-items-center">
        <Icon className={cn("h-4 w-4", active ? "text-primary" : "text-sidebar-foreground/70 group-hover:text-sidebar-accent-foreground")} aria-hidden />
      </span>
      <span className={cn("relative z-10 hidden truncate lg:block", lang === "ar" && "font-arabic")}>
        {item.label[lang]}
      </span>
    </button>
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
      {/* pb-20 (md+): reserves clearance for the Mission Control FAB (48px)
          floating at the scroll area's bottom-inline-end — content never ends
          underneath an interactive element. Mobile keeps pb-6 (FAB sits above
          the footer with the nav as an in-flow top pill bar). */}
      <main className="app-scroll min-h-0 min-w-0 flex-1 overflow-y-auto pb-6 md:pb-20" aria-label={current?.label[lang] ?? t("commandCenter")}>
        {/* The chat view fills the viewport height; other views scroll naturally. */}
        <PageFade viewKey={view} className={view === "ai" ? "h-full min-h-0" : undefined}>
          {children}
        </PageFade>
      </main>
    </div>
  );
}

/* ================= Mobile nav — polished pill scroller with shared active pill ================= */

function MobileNav() {
  const { lang, view, setView } = useNexora();
  const safe = useMotionSafe();
  const activeRef = React.useRef<HTMLButtonElement | null>(null);

  // Keep the active pill visible in the horizontal scroller (no cut-off edges).
  React.useEffect(() => {
    activeRef.current?.scrollIntoView({ block: "nearest", inline: "center" });
  }, [view]);

  return (
    <div
      className="overflow-x-auto nexora-scroll border-b border-border/80 bg-card/75 backdrop-blur-md md:hidden"
      // Symmetric edge fade — the gradient is geometric (not directional),
      // so it reads correctly in both LTR and RTL without logical variants.
      style={{
        maskImage:
          "linear-gradient(to right, transparent, black 20px, black calc(100% - 20px), transparent)",
        WebkitMaskImage:
          "linear-gradient(to right, transparent, black 20px, black calc(100% - 20px), transparent)",
      }}
    >
      <div className="flex w-max gap-1.5 px-3 py-2">
        {NAV_FLAT.map((item) => {
          const Icon = item.icon;
          const active = view === item.key;
          return (
            <button
              key={item.key}
              ref={active ? activeRef : undefined}
              onClick={() => setView(item.key)}
              aria-current={active ? "page" : undefined}
              className={cn(
                "relative flex items-center gap-1.5 whitespace-nowrap rounded-full px-3 py-1.5 text-[12.5px] font-medium transition-colors duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/50",
                active ? "text-foreground" : "text-muted-foreground hover:text-foreground"
              )}
            >
              {active &&
                (safe ? (
                  <motion.span
                    layoutId="nav-active-mobile"
                    className="absolute inset-0 rounded-full bg-muted ring-1 ring-border"
                    transition={springTransition(SPRINGS.snappy)}
                  />
                ) : (
                  <span className="absolute inset-0 rounded-full bg-muted ring-1 ring-border" />
                ))}
              <span className="relative z-10 flex items-center gap-1.5">
                <Icon className={cn("h-3.5 w-3.5", active ? "text-primary" : "opacity-70")} aria-hidden />
                {item.label[lang]}
              </span>
            </button>
          );
        })}
      </div>
    </div>
  );
}

/* ================= Top bar ================= */

/** Apple platforms use ⌘K; everything else shows Ctrl K. Client-only app,
 *  so reading navigator at module scope is hydration-safe. */
const isApple =
  typeof navigator !== "undefined" &&
  /Mac|iPhone|iPad/.test(navigator.userAgent || navigator.platform || "");

function TopBar() {
  const { user, lang, view, setLang, setCmdk, setCapture, setSession, setView, openRecord, prefs } = useNexora();
  const current = NAV_FLAT.find((n) => n.key === view);
  const { theme, setTheme } = useTheme();
  const t = makeT(lang);
  const safe = useMotionSafe();
  const [notifOpen, setNotifOpen] = React.useState(false);
  const [notifications, setNotifications] = React.useState<Array<{ kind: string; id?: string; label: string; sub?: string }>>([]);
  // Refresh orchestrator (D34, register #10): the bell recomputes the moment
  // a capture lands, a task flips, or a server error is recorded — no polling
  // tick to wait for. The ref bridges to the effect-scoped loader.
  const reloadRef = React.useRef<() => void>(() => {});
  useResourceRefresh(["notifications", "inbox", "tasks"], () => reloadRef.current());

  React.useEffect(() => {
    let alive = true;
    const load = async () => {
      try {
        const [dash, tasks, errors] = await Promise.all([
          api<{ recentCaptures: InboxRow[]; counts: { newInbox: number } }>("/api/dashboard"),
          api<{ tasks: TaskRow[] }>("/api/tasks"),
          // Alert routing (D32): server errors from the MC ring buffer reach
          // the human through the same bell — one summary item, deep-links to
          // the MC Error log. Rides the MC env gate; best-effort like the rest.
          process.env.NEXT_PUBLIC_MISSION_CONTROL !== "0"
            ? api<{ summary: { api24h: number } }>("/api/mission-control/errors").catch(() => null)
            : Promise.resolve(null),
        ]);
        if (!alive) return;
        const items: Array<{ kind: string; id?: string; label: string; sub?: string }> = [];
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
      {/* Current view title — the one view-context label left after eyebrows
          were retired (D24). Hidden below md: there the MobileNav active pill
          already names the view and the topbar is icon-dense; from md up the
          sidebar rail may be icon-only (md–lg), so this becomes the primary
          label. Visual only — <main> keeps the aria-label (no duplication). */}
      <p
        className={cn(
          "hidden min-w-0 truncate text-[13px] font-medium text-foreground md:block",
          lang === "ar" && "font-arabic"
        )}
      >
        {current?.label[lang]}
      </p>

      <div className="flex-1" />

      <button
        onClick={() => setCmdk(true)}
        className="group hidden h-9 min-w-0 items-center gap-2 rounded-md border border-border bg-background/60 px-3 text-[12.5px] text-muted-foreground transition-colors duration-200 hover:bg-accent hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/50 sm:flex sm:max-w-[260px] sm:flex-1"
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
      <Button variant="ghost" size="icon" className="h-9 w-9 sm:hidden" onClick={() => setCmdk(true)} aria-label={t("search")}>
        <Search className="h-4 w-4" />
      </Button>

      <Button
        size="sm"
        onClick={() => setCapture(true)}
        className="press h-9 gap-1.5 bg-primary text-[12.5px] text-primary-foreground hover:bg-primary/90"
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
            <p className="px-3 py-6 text-center text-[12.5px] text-muted-foreground">{t("allClear")}</p>
          )}
          {notifications.slice(0, 8).map((n, i) => (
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
                  } else {
                    setView("actions");
                  }
                }, 120);
              }}
            >
              <span className="w-full truncate text-[12.5px] font-medium">{n.label}</span>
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
    <div className="flex min-h-screen items-center justify-center bg-background px-4">
      <div className="w-full max-w-sm">
        <div className="mb-8 flex flex-col items-center gap-3">
          <div className="rounded-xl border border-border bg-card p-3">
            <NexoraMark className="h-11 w-11" />
          </div>
          <motion.div {...enter(0.1)} className="text-center">
            <p className="text-[20px] font-semibold tracking-[0.28em] text-foreground">NEXORA</p>
            {/* One tagline, in the active language only — rendering both here
                leaked Arabic under English (and vice-versa). The Latin line is
                an LTR island so RTL bidi never re-anchors its periods. */}
            {ar ? (
              <p className="mt-1.5 font-arabic text-[12.5px] text-muted-foreground" dir="rtl">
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
          className="rounded-xl border border-border bg-card p-5"
        >
          {/* Card header — partner-picker label + the pre-login language
              toggle (same affordance as the topbar, available BEFORE sign-in
              so an Arabic partner lands on an Arabic RTL gate). */}
          <div className="mb-3 flex items-center justify-between gap-2">
            <p className="text-[12.5px] font-medium text-muted-foreground">
              {ar ? "تسجيل الدخول كشريك" : "Sign in as a partner"}
            </p>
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
          <div className="space-y-2">
            {partners.map((p, i) => {
              const busy = signingIn === p.id;
              const done = succeeded === p.id;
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
                    onFocus={() => setSelectedPartner(p.id)}
                    disabled={!!signingIn || succeeded !== null}
                    className={cn(
                      "group flex w-full items-center gap-3 rounded-xl border px-3.5 py-3 text-start transition-colors duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/60 disabled:opacity-60",
                      done
                        ? "border-primary/50 bg-primary/10"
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
                    ) : (
                      <span
                        aria-hidden
                        className="grid size-7 shrink-0 place-items-center rounded-full border border-border transition-colors duration-150 group-hover:border-muted-foreground/40 group-hover:bg-muted"
                      >
                        <ArrowRight className="h-3.5 w-3.5 text-muted-foreground transition-transform duration-150 group-hover:translate-x-0.5 rtl:rotate-180 rtl:group-hover:-translate-x-0.5" />
                      </span>
                    )}
                  </button>
                </motion.div>
              );
            })}
            {partners.length === 0 && (
              <motion.p {...enter(0.3)} className="py-3 text-center text-[12.5px] leading-relaxed text-muted-foreground">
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
                    // Sign in the partner the user focused (or hovered into the
                    // code field from); fall back to the first partner.
                    const target = partners.find((p) => p.id === selectedPartner) ?? partners[0];
                    if (target) signIn(target);
                  }}
                  dir="ltr"
                  autoComplete="current-password"
                  placeholder={ar ? "••••••••" : "Enter your access code"}
                  aria-invalid={codeError}
                  className={cn(
                    "w-full rounded-lg border bg-background px-3 py-2.5 text-[13px] text-foreground outline-none transition-colors duration-150 placeholder:text-muted-foreground",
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
                  const target = partners.find((p) => p.id === selectedPartner) ?? partners[0];
                  if (target) signIn(target);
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
                  ar ? "تسجيل الدخول" : "Sign in"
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
    </div>
  );
}

/* ================= Global search (Cmd/Ctrl+K) ================= */

function GlobalSearch() {
  const { cmdkOpen, setCmdk, lang, setView, setCapture } = useNexora();
  const t = makeT(lang);
  const [q, setQ] = React.useState("");
  const [results, setResults] = React.useState<{
    contacts: Person[];
    opportunities: Opportunity[];
    deals: DealRow[];
    tasks: TaskRow[];
    inbox: InboxRow[];
  } | null>(null);
  const [searching, setSearching] = React.useState(false);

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
    }
  }

  // Clearing the query clears the results — same render-time adjustment
  // (react-hooks v7 set-state-in-effect); the debounce below only runs for
  // non-empty queries, so its timer/cleanup semantics are untouched.
  const [prevQ, setPrevQ] = React.useState("");
  if (q !== prevQ) {
    setPrevQ(q);
    if (!q.trim()) setResults(null);
  }

  React.useEffect(() => {
    if (!q.trim()) return;
    const timer = setTimeout(async () => {
      setSearching(true);
      try {
        const d = await api<typeof results>(`/api/search?q=${encodeURIComponent(q)}`);
        setResults(d);
      } catch {
        setResults(null);
      } finally {
        setSearching(false);
      }
    }, 220);
    return () => clearTimeout(timer);
  }, [q]);

  const go = (view: ViewKey) => {
    setView(view);
    setCmdk(false);
  };

  return (
    <Dialog open={cmdkOpen} onOpenChange={setCmdk}>
      <DialogContent className="overflow-hidden p-0 top-[22%] translate-y-0 sm:max-w-xl" showCloseButton={false}>
        <DialogHeader className="sr-only">
          <DialogTitle>{t("search")}</DialogTitle>
          <DialogDescription>{t("searchDialogDescription")}</DialogDescription>
        </DialogHeader>
        <CommandRoot shouldFilter={false} className="[&_[cmdk-group-heading]]:text-muted-foreground [&_[cmdk-group-heading]]:px-2 [&_[cmdk-group-heading]]:font-medium [&_[cmdk-item]]:px-2">
          <CommandInput placeholder={t("searchPlaceholder")} value={q} onValueChange={setQ} />
          <CommandList className="nexora-scroll max-h-[380px]">
            {searching && <p className="px-4 py-3 text-[12.5px] text-muted-foreground">{t("loading")}</p>}
            <CommandEmpty>{q.trim() && !searching ? t("noResults") : ""}</CommandEmpty>
            {!q.trim() && (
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
            {results && results.contacts.length > 0 && (
              <CommandGroup heading={t("people")}>
                {results.contacts.map((c) => (
                  <CommandItem key={c.id} onSelect={() => go("network")} value={`c-${c.id}`}>
                    <Users className="h-4 w-4 text-muted-foreground" />
                    <span dir="auto" className="min-w-0 truncate">{biText(lang, c.name, c.nameAr) ?? ""}</span>
                    <span dir="auto" className="hidden min-w-0 truncate text-muted-foreground text-[12px] sm:inline">{biText(lang, c.title, c.titleAr) ?? biText(lang, c.company?.name, c.company?.nameAr) ?? ""}</span>
                  </CommandItem>
                ))}
              </CommandGroup>
            )}
            {results && results.opportunities.length > 0 && (
              <CommandGroup heading={t("opportunities")}>
                {results.opportunities.map((o) => (
                  <CommandItem key={o.id} onSelect={() => go("opportunities")} value={`o-${o.id}`}>
                    <Target className="h-4 w-4 text-muted-foreground" />
                    <span dir="auto" className="truncate">{biText(lang, o.title, o.titleAr) ?? ""}</span>
                    <StatusBadge status={o.status} />
                  </CommandItem>
                ))}
              </CommandGroup>
            )}
            {results && results.deals.length > 0 && (
              <CommandGroup heading={t("deals")}>
                {results.deals.map((d) => (
                  <CommandItem key={d.id} onSelect={() => go("deals")} value={`d-${d.id}`}>
                    <Handshake className="h-4 w-4 text-muted-foreground" />
                    <span dir="auto" className="truncate">{biText(lang, d.title, d.titleAr) ?? ""}</span>
                    <StatusBadge status={d.status} />
                  </CommandItem>
                ))}
              </CommandGroup>
            )}
            {results && results.tasks.length > 0 && (
              <CommandGroup heading={t("tasks")}>
                {results.tasks.map((tk) => (
                  <CommandItem key={tk.id} onSelect={() => go("actions")} value={`t-${tk.id}`}>
                    <CheckSquare className="h-4 w-4 text-muted-foreground" />
                    <span dir="auto" className="truncate">{biText(lang, tk.title, tk.titleAr) ?? ""}</span>
                    <PriorityBadge priority={tk.priority} />
                  </CommandItem>
                ))}
              </CommandGroup>
            )}
            {results && results.inbox.length > 0 && (
              <CommandGroup heading={t("inbox")}>
                {results.inbox.map((m) => (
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
      toast({ title: t("quickCapture"), description: t("captureSaved") });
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
          <DialogDescription className="text-[12.5px]">{t("captureDialogSub")}</DialogDescription>
        </DialogHeader>
        <div className="space-y-3.5">
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div className="space-y-1.5">
              <Label className="text-[12.5px]">{t("channel")}</Label>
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
              <Label className="text-[12.5px]">{t("sender")}</Label>
              <Input value={senderName} onChange={(e) => setSenderName(e.target.value)} placeholder={user?.name} className="h-9 text-[13px]" />
            </div>
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="capture-content" className="text-[12.5px]">{t("captureContent")} *</Label>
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
            <Label className="text-[12.5px]">{t("referenceOptional")}</Label>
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

/* ================= Sticky footer — brand lockup + tagline ================= */

function StickyFooter() {
  const { lang } = useNexora();
  const tagline: { en: string; ar: string } = { en: "Connections. Intelligence. Opportunity.", ar: "الاتصال الذي يصنع الفرص" };
  return (
    <footer className="mt-auto shrink-0 border-t border-border/80 bg-card/60">
      <div className="flex h-10 items-center justify-between gap-4 px-4 pb-[env(safe-area-inset-bottom)] md:px-6">
        {/* Latin brand lockup — one LTR island so NEXORA + v1.0 always read
            left-to-right as a unit, never reordered by RTL bidi. */}
        <span dir="ltr" className="flex shrink-0 items-center gap-2">
          <NexoraMark className="h-4 w-4 shrink-0" />
          <span className="text-[11px] font-semibold tracking-[0.18em] text-muted-foreground">NEXORA</span>
          <span className="rounded-full border border-border bg-muted px-1.5 py-px text-[11px] font-medium text-muted-foreground tnum">
            v1.0
          </span>
        </span>
        <p className="min-w-0 truncate text-[11px] text-muted-foreground">{tagline[lang]}</p>
      </div>
    </footer>
  );
}
