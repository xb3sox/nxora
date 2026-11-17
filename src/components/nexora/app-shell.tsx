"use client";

import * as React from "react";
import { AnimatePresence, motion, useAnimation } from "framer-motion";
import { useNexora, type ViewKey } from "@/lib/store";
import { makeT, langMeta } from "@/lib/i18n";
import { api, setSessionToken, clearSessionToken, type Person, type Opportunity, type DealRow, type InboxRow, type TaskRow } from "@/lib/api-client";
import { DURATIONS_S, EASINGS, SPRINGS, springTransition, staggerItems, useMotionSafe } from "@/lib/motion";
import { NexoraMark } from "./logo";
import { UserAvatar, StatusBadge, PriorityBadge } from "./shared";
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
import { ArrowRight, CheckCircle2, Loader2 } from "lucide-react";
import {
  LayoutDashboard, Inbox, Target, Users, Share2, Handshake, CheckSquare, ShieldCheck, Sparkles, Settings,
  Search, Plus, Bell, Languages, Moon, Sun, LogOut, Zap,
} from "lucide-react";
import { CommandCenterView } from "./views/command-center";
import { InboxView } from "./views/inbox";
import { OpportunitiesView } from "./views/opportunities";
import { NetworkView } from "./views/network";
import { ConnectionsView } from "./views/connections";
import { DealRoomView } from "./views/deal-room";
import { ActionCenterView } from "./views/action-center";
import { EvidenceView } from "./views/evidence";
import { AiView } from "./views/ai";
import { SettingsView } from "./views/settings";
import { MissionControl } from "@/components/mission-control";

/* ================= Navigation model — grouped "Midnight Majlis" rail ================= */

type AccentKey = "blue" | "teal" | "amber" | "violet" | "muted";

interface NavItem {
  key: ViewKey;
  icon: React.ComponentType<{ className?: string }>;
  label: { en: string; ar: string };
  accent: AccentKey;
}

/** Accent system: leading bar + active icon tile + inline icon text, per section. */
const ACCENTS: Record<AccentKey, { bar: string; tile: string; text: string }> = {
  blue: { bar: "bg-blue", tile: "bg-blue/12 text-blue ring-blue/25", text: "text-blue" },
  teal: { bar: "bg-teal", tile: "bg-teal/12 text-teal-strong ring-teal/25", text: "text-teal-strong" },
  amber: { bar: "bg-amber", tile: "bg-amber/15 text-amber-strong ring-amber/30", text: "text-amber-strong" },
  violet: { bar: "bg-violet", tile: "bg-violet/12 text-violet-strong ring-violet/25", text: "text-violet-strong" },
  muted: { bar: "bg-muted-foreground/60", tile: "bg-foreground/[0.06] text-foreground ring-foreground/10", text: "text-foreground" },
};

const NAV_GROUPS: Array<{ id: string; label: { en: string; ar: string }; items: NavItem[] }> = [
  {
    id: "workspace",
    label: { en: "Workspace", ar: "مساحة العمل" },
    items: [
      { key: "command", icon: LayoutDashboard, label: { en: "Command Center", ar: "مركز القيادة" }, accent: "blue" },
      { key: "inbox", icon: Inbox, label: { en: "Inbox", ar: "صندوق الوارد" }, accent: "teal" },
      { key: "opportunities", icon: Target, label: { en: "Opportunities", ar: "الفرص" }, accent: "amber" },
    ],
  },
  {
    id: "network",
    label: { en: "Network", ar: "الشبكة" },
    items: [
      { key: "network", icon: Users, label: { en: "Network", ar: "الشبكة" }, accent: "blue" },
      { key: "connections", icon: Share2, label: { en: "Connections", ar: "الاتصالات" }, accent: "violet" },
    ],
  },
  {
    id: "business",
    label: { en: "Business", ar: "الأعمال" },
    items: [
      { key: "deals", icon: Handshake, label: { en: "Deal Room", ar: "غرفة الصفقات" }, accent: "teal" },
      { key: "actions", icon: CheckSquare, label: { en: "Action Center", ar: "مركز الإجراءات" }, accent: "amber" },
      { key: "evidence", icon: ShieldCheck, label: { en: "Evidence", ar: "الأدلة" }, accent: "teal" },
    ],
  },
  {
    id: "intelligence",
    label: { en: "Intelligence", ar: "الذكاء" },
    items: [
      { key: "ai", icon: Sparkles, label: { en: "Nexora AI", ar: "نيكسورا الذكي" }, accent: "violet" },
    ],
  },
  {
    id: "system",
    label: { en: "System", ar: "النظام" },
    items: [
      { key: "settings", icon: Settings, label: { en: "Settings", ar: "الإعدادات" }, accent: "muted" },
    ],
  },
];

const NAV_FLAT: NavItem[] = NAV_GROUPS.flatMap((g) => g.items);

export function NexoraApp() {
  const { user, sessionLoading, lang, view, setSession, partners } = useNexora();

  React.useEffect(() => {
    api<{ user: unknown; partners: unknown[] }>("/api/session")
      .then((d) => setSession(d.user as never, d.partners as never))
      .catch(() => setSession(null, []));
  }, [setSession]);

  // Any API 401 (expired cookie, signed out in another tab) returns the user to
  // the sign-in gate instead of a broken authenticated shell.
  React.useEffect(() => {
    const onUnauthorized = () => setSession(null, partners);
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
      <div className="min-h-screen flex flex-col bg-background">
        <div className="flex flex-1">
          <Sidebar />
          <MainColumn>
            {view === "command" && <CommandCenterView />}
            {view === "inbox" && <InboxView />}
            {view === "opportunities" && <OpportunitiesView />}
            {view === "network" && <NetworkView />}
            {view === "connections" && <ConnectionsView />}
            {view === "deals" && <DealRoomView />}
            {view === "actions" && <ActionCenterView />}
            {view === "evidence" && <EvidenceView />}
            {view === "ai" && <AiView />}
            {view === "settings" && <SettingsView />}
          </MainColumn>
        </div>
        <GlobalSearch />
        <QuickCaptureDialog />
        <MissionControl />
        <StickyFooter />
      </div>
    </TooltipProvider>
  );
}

/* ================= Sidebar — grouped rail with sliding active pill ================= */

function Sidebar() {
  const { lang, view, setView, user } = useNexora();
  return (
    <aside
      data-testid="sidebar"
      className="relative hidden md:flex md:w-[64px] lg:w-[232px] md:sticky md:top-0 md:h-screen shrink-0 flex-col border-e border-sidebar-border bg-sidebar text-sidebar-foreground"
    >
      {/* Subtle vertical gradient — card tone dissolving into the rail surface */}
      <div
        aria-hidden
        className="pointer-events-none absolute inset-x-0 top-0 h-64 bg-gradient-to-b from-card/70 to-transparent"
      />
      <div className="relative z-10 flex h-14 items-center gap-2.5 border-b border-sidebar-border px-4 lg:px-5">
        <NexoraMark className="h-7 w-7 shrink-0" />
        <span className="hidden lg:block font-semibold tracking-[0.22em] text-[13.5px] text-sidebar-accent-foreground">
          NEXORA
        </span>
      </div>
      <nav className="relative z-10 flex-1 overflow-y-auto nexora-scroll px-2 py-3 lg:px-2.5" aria-label="Main navigation">
        {NAV_GROUPS.map((group, gi) => (
          <div key={group.id}>
            {/* Rail mode: quiet divider instead of the eyebrow */}
            {gi > 0 && <div aria-hidden className="mx-auto my-2.5 h-px w-6 bg-sidebar-border lg:hidden" />}
            <p className="hidden lg:block px-2.5 pb-1.5 pt-4 text-[10px] font-semibold uppercase tracking-[0.14em] text-muted-foreground/70">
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
      <div className="relative z-10 border-t border-sidebar-border px-3 py-3 lg:px-4">
        {user && (
          <div className="flex items-center justify-center gap-2.5 lg:justify-start">
            <UserAvatar name={user.name} hue={user.hue} size={30} />
            <div className="hidden min-w-0 lg:block">
              <p className="truncate text-[13px] font-medium text-sidebar-accent-foreground">{user.name}</p>
              <p className="truncate text-[11px] text-sidebar-foreground/70">{user.title}</p>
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
  const accent = ACCENTS[item.accent];
  return (
    <button
      onClick={onSelect}
      aria-current={active ? "page" : undefined}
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
            className="absolute inset-0 rounded-lg bg-sidebar-accent shadow-sm ring-1 ring-sidebar-border"
            transition={springTransition(SPRINGS.soft)}
          />
        ) : (
          <span className="absolute inset-0 rounded-lg bg-sidebar-accent shadow-sm ring-1 ring-sidebar-border" />
        ))}
      {/* 3px leading accent bar on the inline start, tinted per section */}
      {active && <span aria-hidden className={cn("absolute -start-px top-1/2 h-5 w-[3px] -translate-y-1/2 rounded-full", accent.bar)} />}
      {/* Icon tile — brightens on hover, takes the accent tint when active */}
      <span
        className={cn(
          "relative z-10 grid size-7 shrink-0 place-items-center rounded-md ring-1 ring-inset transition-colors duration-150",
          active
            ? accent.tile
            : "bg-foreground/[0.03] text-sidebar-foreground/70 ring-foreground/[0.06] group-hover:bg-foreground/[0.07] group-hover:text-sidebar-foreground"
        )}
      >
        <Icon className="h-4 w-4" aria-hidden />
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
    <div className="flex min-w-0 flex-1 flex-col">
      <TopBar title={current?.label[lang] ?? ""} />
      <MobileNav />
      <main className="min-w-0 flex-1" aria-label={t("commandCenter")}>
        <PageFade viewKey={view}>{children}</PageFade>
      </main>
    </div>
  );
}

/* ================= Mobile nav — polished pill scroller with shared active pill ================= */

function MobileNav() {
  const { lang, view, setView } = useNexora();
  const safe = useMotionSafe();
  return (
    <div className="sticky top-14 z-10 overflow-x-auto nexora-scroll border-b border-border/80 bg-card/75 backdrop-blur-md md:hidden">
      <div className="flex w-max gap-1.5 px-3 py-2">
        {NAV_FLAT.map((item) => {
          const Icon = item.icon;
          const active = view === item.key;
          return (
            <button
              key={item.key}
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
                    className="absolute inset-0 rounded-full bg-muted shadow-sm ring-1 ring-border"
                    transition={springTransition(SPRINGS.snappy)}
                  />
                ) : (
                  <span className="absolute inset-0 rounded-full bg-muted shadow-sm ring-1 ring-border" />
                ))}
              <span className="relative z-10 flex items-center gap-1.5">
                <Icon className={cn("h-3.5 w-3.5", active ? ACCENTS[item.accent].text : "opacity-70")} aria-hidden />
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

function TopBar({ title }: { title: string }) {
  const { user, lang, setLang, setCmdk, setCapture, partners, setSession, setView } = useNexora();
  const { toast } = useToast();
  const { theme, setTheme } = useTheme();
  const t = makeT(lang);
  const safe = useMotionSafe();
  const [notifOpen, setNotifOpen] = React.useState(false);
  const [notifications, setNotifications] = React.useState<Array<{ kind: string; label: string; sub?: string }>>([]);
  const unreadRef = React.useRef(0);

  React.useEffect(() => {
    let alive = true;
    const load = async () => {
      try {
        const [dash, tasks] = await Promise.all([
          api<{ recentCaptures: InboxRow[]; counts: { newInbox: number } }>("/api/dashboard"),
          api<{ tasks: TaskRow[] }>("/api/tasks"),
        ]);
        if (!alive) return;
        const items: Array<{ kind: string; label: string; sub?: string }> = [];
        for (const c of dash.recentCaptures ?? []) {
          items.push({ kind: "inbox", label: c.senderName, sub: c.content.slice(0, 70) });
        }
        const now = Date.now();
        for (const tk of tasks.tasks ?? []) {
          if (tk.status === "OPEN" && tk.dueAt && new Date(tk.dueAt).getTime() < now) {
            items.push({ kind: "task", label: tk.title, sub: t("overdue") });
          }
        }
        setNotifications(items);
        unreadRef.current = items.length;
      } catch {
        /* notifications are best-effort */
      }
    };
    load();
    const timer = setInterval(load, 30000);
    return () => { alive = false; clearInterval(timer); };
  }, [t]);

  const switchPartner = async (id: string) => {
    try {
      const d = await api<{ user: { id: string; email: string; name: string; title: string; hue: number }; token?: string }>("/api/session", { method: "POST", json: { userId: id } });
      if (d.token) setSessionToken(d.token);
      setSession(d.user, partners);
      toast({ title: t("switchPartner"), description: d.user.name });
    } catch (e) {
      toast({ title: t("errorTitle"), description: String(e instanceof Error ? e.message : e), variant: "destructive" });
    }
  };

  return (
    <header className="glass sticky top-0 z-20 flex h-14 shrink-0 items-center gap-2 px-3 md:px-5">
      <h1 className="sr-only">{title}</h1>
      <p aria-hidden="true" className="hidden min-w-0 max-w-[42%] truncate text-[14.5px] font-semibold tracking-tight sm:block sm:max-w-none">{title}</p>
      <div className="flex-1" />

      <button
        onClick={() => setCmdk(true)}
        className="group hidden h-9 min-w-0 items-center gap-2 rounded-lg border border-border bg-background/60 px-3 text-[12.5px] text-muted-foreground transition-all duration-200 hover:border-blue/40 hover:bg-background hover:ring-[3px] hover:ring-blue/10 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/50 sm:flex sm:max-w-[260px] sm:flex-1"
        aria-label={t("search")}
      >
        <Search className="h-3.5 w-3.5 transition-colors group-hover:text-blue" aria-hidden />
        <span className="truncate">{t("searchPlaceholder")}</span>
        <kbd className="ms-auto rounded border border-border bg-muted px-1.5 py-0.5 text-[10px] font-medium font-tnum">⌘K</kbd>
      </button>
      <Button variant="ghost" size="icon" className="h-9 w-9 sm:hidden" onClick={() => setCmdk(true)} aria-label={t("search")}>
        <Search className="h-4 w-4" />
      </Button>

      <Button
        size="sm"
        onClick={() => setCapture(true)}
        className="press h-9 gap-1.5 bg-blue text-[12.5px] text-white shadow-sm shadow-blue/25 hover:bg-blue/90"
        aria-label={t("quickCapture")}
      >
        <Zap className="h-3.5 w-3.5" aria-hidden />
        <span className="hidden lg:inline">{t("quickCapture")}</span>
      </Button>

      <DropdownMenu open={notifOpen} onOpenChange={setNotifOpen}>
        <DropdownMenuTrigger asChild>
          <Button variant="ghost" size="icon" className="relative h-9 w-9" aria-label={t("notifications")}>
            {notifications.length > 0 && (
              <span
                aria-hidden
                className="absolute -end-0.5 -top-0.5 hidden h-4 w-4 rounded-full ring-2 ring-blue/30 motion-safe:animate-pulse sm:block"
              />
            )}
            <Bell className="h-4 w-4" aria-hidden />
            {notifications.length > 0 && (
              <span
                aria-hidden
                className="absolute -end-0.5 -top-0.5 flex h-4 min-w-4 items-center justify-center rounded-full bg-blue px-1 text-[9.5px] font-semibold text-white tnum"
              >
                {notifications.length > 9 ? "9+" : notifications.length}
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
            <DropdownMenuItem key={i} className="flex-col items-start gap-0.5 py-2.5">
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
            className="flex h-9 shrink-0 items-center gap-1.5 rounded-full border border-border bg-background/60 px-2.5 text-[11.5px] font-semibold text-muted-foreground transition-colors duration-200 hover:border-blue/40 hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/50"
          >
            <Languages className="h-3.5 w-3.5" aria-hidden />
            <span>{lang === "en" ? "عربي" : "EN"}</span>
          </button>
        </TooltipTrigger>
        <TooltipContent side="bottom">{lang === "en" ? "العربية" : "English"}</TooltipContent>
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
              <UserAvatar name={user.name} hue={user.hue} size={30} />
            </button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end" className="w-56">
            <DropdownMenuLabel>
              <p className="text-[13px] font-medium">{user.name}</p>
              <p className="text-[11.5px] font-normal text-muted-foreground">{user.email ?? ""}</p>
            </DropdownMenuLabel>
            <DropdownMenuSeparator />
            {partners.filter((p) => p.id !== user.id).map((p) => (
              <DropdownMenuItem key={p.id} onClick={() => switchPartner(p.id)}>
                <UserAvatar name={p.name} hue={p.hue} size={20} />
                <span className="text-[12.5px]">{t("switchPartner")} → {p.name}</span>
              </DropdownMenuItem>
            ))}
            <DropdownMenuSeparator />
            <DropdownMenuItem onClick={() => setView("settings")}>
              <Settings className="h-3.5 w-3.5" /> {t("settings")}
            </DropdownMenuItem>
            <DropdownMenuItem
              variant="destructive"
              onClick={async () => {
                await api("/api/session", { method: "DELETE" }).catch(() => {});
                clearSessionToken();
                setSession(null, partners);
              }}
            >
              <LogOut className="h-3.5 w-3.5" /> {t("signOut")}
            </DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
      )}
    </header>
  );
}

/* ================= Sign-in gate — cinematic midnight entrance ================= */

function SignInGate() {
  const { setSession, partners, lang } = useNexora();
  const { toast } = useToast();
  const safe = useMotionSafe();
  const shake = useAnimation();
  const [signingIn, setSigningIn] = React.useState<string | null>(null);
  const [succeeded, setSucceeded] = React.useState<string | null>(null);
  const [code, setCode] = React.useState("");
  const [codeError, setCodeError] = React.useState(false);
  const [defaultCodeHint, setDefaultCodeHint] = React.useState(false);
  const codeRef = React.useRef<HTMLInputElement>(null);
  const ar = lang === "ar";

  // The anonymous roster omits emails; the API also tells us whether a custom
  // access code is configured (only then do we show the default-code hint).
  React.useEffect(() => {
    api<{ accessCodeConfigured: boolean }>("/api/session")
      .then((d) => setDefaultCodeHint(d.accessCodeConfigured === false))
      .catch(() => {});
  }, []);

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
      // emails for the profile menu) and land on the home screen.
      const d = await api<{ user: never; partners: never[] }>("/api/session");
      setSigningIn(null);
      setSucceeded(p.id);
      const reveal = () => setSession(d.user, d.partners);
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
        description: msg,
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
    <div className="relative flex min-h-screen items-center justify-center overflow-hidden bg-[#101B2D] px-4 dark:bg-background">
      {/* Ambient gradient mesh — slow drift, disabled by prefers-reduced-motion globally */}
      <div aria-hidden className="pointer-events-none absolute inset-0">
        <div className="absolute -top-32 -end-24 h-96 w-96 rounded-full bg-primary/25 blur-3xl animate-nx-drift" />
        <div className="absolute -bottom-40 -start-24 h-[28rem] w-[28rem] rounded-full bg-teal/20 blur-3xl" />
        <div className="absolute top-1/3 start-1/2 h-72 w-72 -translate-x-1/2 rounded-full bg-[#8b5cf6]/15 blur-3xl" />
        {/* Horizon hairline glow */}
        <div className="absolute inset-x-0 top-0 h-px bg-gradient-to-r from-transparent via-white/15 to-transparent" />
      </div>
      <div className="relative w-full max-w-sm">
        <div className="mb-8 flex flex-col items-center gap-3">
          <motion.div
            initial={safe ? { opacity: 0, scale: 0.92, y: 8 } : false}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            transition={{ duration: DURATIONS_S.slow, ease: EASINGS.entrance }}
            className="rounded-2xl border border-white/10 bg-white/[0.06] p-3 shadow-2xl shadow-primary/10 backdrop-blur"
          >
            <NexoraMark className="h-11 w-11" />
          </motion.div>
          <motion.div {...enter(0.1)} className="text-center">
            <p className="text-[20px] font-semibold tracking-[0.28em] text-white">NEXORA</p>
            <p className="mt-1.5 text-[12px] tracking-wide text-white/60">Connections. Intelligence. Opportunity.</p>
            <p className="mt-0.5 text-[12px] text-white/45" dir="rtl">الاتصال الذي يصنع الفرص</p>
          </motion.div>
        </div>
        <motion.div
          {...enter(0.22)}
          className="rounded-2xl border border-white/10 bg-white/[0.05] p-5 shadow-2xl shadow-black/20 backdrop-blur-md"
        >
          <p className="mb-3 text-[12.5px] font-medium text-white/70">
            {ar ? "تسجيل الدخول كشريك" : "Sign in as a partner"}
          </p>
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
                    onClick={() => signIn(p)}
                    disabled={!!signingIn || succeeded !== null}
                    className={cn(
                      "group flex w-full items-center gap-3 rounded-xl border px-3.5 py-3 text-start backdrop-blur transition-all duration-200 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/60 disabled:opacity-60",
                      done
                        ? "border-teal/50 bg-teal/10"
                        : "border-white/10 bg-white/[0.05] hover:border-white/25 hover:bg-white/[0.09] disabled:hover:bg-white/[0.05]"
                    )}
                  >
                    <UserAvatar name={p.name} hue={p.hue} size={34} />
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-[13.5px] font-medium text-white">{p.name}</p>
                      <p className="truncate text-[11.5px] text-white/55">{p.title}</p>
                    </div>
                    {done ? (
                      <motion.span
                        initial={safe ? { scale: 0.4, opacity: 0 } : false}
                        animate={{ scale: 1, opacity: 1 }}
                        transition={{ type: "spring", stiffness: SPRINGS.snappy.stiffness, damping: SPRINGS.snappy.damping }}
                        className="grid place-items-center"
                        aria-hidden
                      >
                        <CheckCircle2 className="h-5 w-5 text-teal-soft" />
                      </motion.span>
                    ) : busy ? (
                      <Loader2 className="h-4 w-4 animate-spin text-white/80 motion-reduce:animate-none" aria-hidden />
                    ) : (
                      <span
                        aria-hidden
                        className="grid size-7 shrink-0 place-items-center rounded-full border border-white/10 bg-white/[0.04] transition-colors duration-200 group-hover:border-white/30 group-hover:bg-white/10"
                      >
                        <ArrowRight className="h-3.5 w-3.5 text-white/70 transition-transform duration-200 group-hover:translate-x-0.5 rtl:rotate-180 rtl:group-hover:-translate-x-0.5" />
                      </span>
                    )}
                  </button>
                </motion.div>
              );
            })}
            {partners.length === 0 && (
              <motion.p {...enter(0.3)} className="py-3 text-center text-[12.5px] leading-relaxed text-white/60">
                {ar
                  ? "الشبكة غير مهيأة بعد — لا توجد ملفات شركاء للدخول. أعد المحاولة لاحقًا."
                  : "The network isn't set up yet — no partner profiles to sign in with. Please try again later."}
              </motion.p>
            )}
          </div>
          {partners.length > 0 && (
            <motion.div {...enter(0.3 + staggerItems(partners.length, 0.06) + 0.06)} className="mt-4">
              <label htmlFor="access-code" className="text-[11.5px] font-medium text-white/55">
                {ar ? "رمز الدخول" : "Access code"}
              </label>
              <motion.div animate={shake} className="mt-1.5">
                <input
                  id="access-code"
                  ref={codeRef}
                  type="password"
                  value={code}
                  onChange={(e) => { setCode(e.target.value); setCodeError(false); }}
                  onKeyDown={(e) => { if (e.key === "Enter" && partners[0]) signIn(partners[0]); }}
                  dir="ltr"
                  autoComplete="current-password"
                  placeholder={ar ? "••••••••" : "Enter your access code"}
                  aria-invalid={codeError}
                  aria-describedby={defaultCodeHint ? "access-code-hint" : undefined}
                  className={cn(
                    "w-full rounded-lg border bg-white/[0.04] px-3 py-2.5 text-[13px] text-white outline-none transition-all duration-200 placeholder:text-white/30 focus:bg-white/[0.07]",
                    codeError
                      ? "border-red-400/70 shadow-[0_0_0_3px_rgb(248_113_113_/_0.14)]"
                      : "border-white/10 focus:border-white/30 focus:shadow-[0_0_0_3px_rgb(56_107_255_/_0.18)]"
                  )}
                />
              </motion.div>
              {codeError && (
                <p role="alert" className="mt-1.5 text-[11.5px] text-red-300">
                  {ar ? "رمز غير صحيح — حاول مرة أخرى." : "Incorrect code — try again."}
                </p>
              )}
              {defaultCodeHint && !codeError && (
                <p id="access-code-hint" className="mt-1.5 text-[11px] leading-relaxed text-white/40">
                  {ar
                    ? "الرمز الافتراضي: nexora — يمكن تغييره من إعدادات النشر."
                    : "Default code: nexora — change it in your deployment settings."}
                </p>
              )}
            </motion.div>
          )}
        </motion.div>
        <motion.p
          {...enter(0.5)}
          className="mt-6 text-center text-[10.5px] tracking-wide text-white/35"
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

  React.useEffect(() => {
    if (!cmdkOpen) {
      setQ("");
      setResults(null);
    }
  }, [cmdkOpen]);

  React.useEffect(() => {
    if (!q.trim()) {
      setResults(null);
      return;
    }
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
      <DialogHeader className="sr-only">
        <DialogTitle>{t("search")}</DialogTitle>
        <DialogDescription>{t("searchDialogDescription")}</DialogDescription>
      </DialogHeader>
      <DialogContent className="overflow-hidden p-0 top-[22%] translate-y-0 sm:max-w-xl" showCloseButton={false}>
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
                    <span>{c.name}</span>
                    <span className="text-muted-foreground text-[12px]">{c.title ?? c.company?.name}</span>
                  </CommandItem>
                ))}
              </CommandGroup>
            )}
            {results && results.opportunities.length > 0 && (
              <CommandGroup heading={t("opportunities")}>
                {results.opportunities.map((o) => (
                  <CommandItem key={o.id} onSelect={() => go("opportunities")} value={`o-${o.id}`}>
                    <Target className="h-4 w-4 text-muted-foreground" />
                    <span className="truncate">{o.title}</span>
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
                    <span className="truncate">{d.title}</span>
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
                    <span className="truncate">{tk.title}</span>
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
                    <span className="truncate">{m.senderName}: {m.content.slice(0, 50)}</span>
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
  const { captureOpen, setCapture, lang, user } = useNexora();
  const t = makeT(lang);
  const { toast } = useToast();
  const [channel, setChannel] = React.useState("MANUAL");
  const [senderName, setSenderName] = React.useState("");
  const [content, setContent] = React.useState("");
  const [originalRef, setOriginalRef] = React.useState("");
  const [saving, setSaving] = React.useState(false);

  const submit = async () => {
    if (!content.trim()) {
      toast({ title: t("errorTitle"), description: t("captureContent"), variant: "destructive" });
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
      toast({ title: t("quickCapture"), description: t("recentCaptures") + " ✓" });
      setCapture(false);
      setChannel("MANUAL");
      setSenderName("");
      setContent("");
      setOriginalRef("");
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
          <DialogDescription className="text-[12.5px]">{t("captureContent")}</DialogDescription>
        </DialogHeader>
        <div className="space-y-3.5">
          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-1.5">
              <Label className="text-[12px]">{t("channel")}</Label>
              <Select value={channel} onValueChange={setChannel}>
                <SelectTrigger className="h-9 text-[13px]"><SelectValue /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="MANUAL">{t("manual")}</SelectItem>
                  <SelectItem value="WHATSAPP">{t("whatsapp")}</SelectItem>
                  <SelectItem value="VOICE">{t("voice")}</SelectItem>
                  <SelectItem value="DOCUMENT">{t("document")}</SelectItem>
                  <SelectItem value="EMAIL">{t("emailChannel")}</SelectItem>
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-1.5">
              <Label className="text-[12px]">{t("sender")}</Label>
              <Input value={senderName} onChange={(e) => setSenderName(e.target.value)} placeholder={user?.name} className="h-9 text-[13px]" />
            </div>
          </div>
          <div className="space-y-1.5">
            <Label className="text-[12px]">{t("captureContent")}</Label>
            <Textarea value={content} onChange={(e) => setContent(e.target.value)} rows={5} className="text-[13.5px]" />
          </div>
          <div className="space-y-1.5">
            <Label className="text-[12px]">{t("referenceOptional")}</Label>
            <Input value={originalRef} onChange={(e) => setOriginalRef(e.target.value)} placeholder="wa:msg:… / doc:…" className="h-9 text-[12.5px] font-mono" />
          </div>
          <div className="flex justify-end gap-2 pt-1">
            <Button variant="ghost" size="sm" onClick={() => setCapture(false)}>{t("cancel")}</Button>
            <Button size="sm" onClick={submit} disabled={saving}>
              {saving ? t("loading") : t("create")}
            </Button>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}

/* ================= Sticky footer — wordmark, version chip, partner note ================= */

function StickyFooter() {
  const { lang } = useNexora();
  const builtFor: { en: string; ar: string } = { en: "Built for two partners", ar: "مبني لشريكين" };
  const tagline: { en: string; ar: string } = { en: "Connections. Intelligence. Opportunity.", ar: "الاتصال الذي يصنع الفرص" };
  return (
    <footer className="mt-auto border-t border-border/80 bg-card/60">
      <div className="flex h-10 items-center justify-between gap-4 px-4 pb-[env(safe-area-inset-bottom)] md:px-6">
        <div className="flex min-w-0 items-center gap-2">
          <NexoraMark className="h-4 w-4 shrink-0" />
          <span className="text-[11px] font-semibold tracking-[0.18em] text-muted-foreground">NEXORA</span>
          <span className="rounded-full border border-border bg-muted px-1.5 py-px text-[10px] font-medium text-muted-foreground tnum">
            v1.0
          </span>
          <span className="hidden text-[11px] text-muted-foreground/70 sm:inline">{builtFor[lang]}</span>
        </div>
        <p className="truncate text-[11px] text-muted-foreground/60">{tagline[lang]}</p>
      </div>
    </footer>
  );
}
