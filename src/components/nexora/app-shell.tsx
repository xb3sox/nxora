"use client";

import * as React from "react";
import { useNexora, type ViewKey } from "@/lib/store";
import { makeT, langMeta } from "@/lib/i18n";
import { api, setSessionToken, clearSessionToken, type Person, type Opportunity, type DealRow, type InboxRow, type TaskRow } from "@/lib/api-client";
import { NexoraMark } from "./logo";
import { UserAvatar, StatusBadge, PriorityBadge } from "./shared";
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
import { Loader2 } from "lucide-react";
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

const NAV: Array<{ key: ViewKey; icon: React.ComponentType<{ className?: string }>; label: { en: string; ar: string } }> = [
  { key: "command", icon: LayoutDashboard, label: { en: "Command Center", ar: "مركز القيادة" } },
  { key: "inbox", icon: Inbox, label: { en: "Inbox", ar: "صندوق الوارد" } },
  { key: "opportunities", icon: Target, label: { en: "Opportunities", ar: "الفرص" } },
  { key: "network", icon: Users, label: { en: "Network", ar: "الشبكة" } },
  { key: "connections", icon: Share2, label: { en: "Connections", ar: "الاتصالات" } },
  { key: "deals", icon: Handshake, label: { en: "Deal Room", ar: "غرفة الصفقات" } },
  { key: "actions", icon: CheckSquare, label: { en: "Action Center", ar: "مركز الإجراءات" } },
  { key: "evidence", icon: ShieldCheck, label: { en: "Evidence", ar: "الأدلة" } },
  { key: "ai", icon: Sparkles, label: { en: "Nexora AI", ar: "نيكسورا الذكي" } },
  { key: "settings", icon: Settings, label: { en: "Settings", ar: "الإعدادات" } },
];

export function NexoraApp() {
  const { user, sessionLoading, lang, view, setView, setSession, partners } = useNexora();
  const t = makeT(lang);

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
        <MainColumn key={view + lang}>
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

/* ================= Sidebar ================= */
function Sidebar() {
  const { lang, view, setView, user } = useNexora();
  const t = makeT(lang);
  return (
    <aside
      data-testid="sidebar"
      className="hidden md:flex w-[232px] shrink-0 flex-col border-e border-sidebar-border bg-sidebar text-sidebar-foreground"
    >
      <div className="flex items-center gap-2.5 px-5 h-14 border-b border-sidebar-border">
        <NexoraMark className="h-7 w-7" />
        <span className="font-semibold tracking-[0.22em] text-[14px] text-sidebar-accent-foreground">NEXORA</span>
      </div>
      <nav className="flex-1 overflow-y-auto nexora-scroll px-2.5 py-3 space-y-0.5" aria-label="Main navigation">
        {NAV.map((item) => {
          const Icon = item.icon;
          const active = view === item.key;
          return (
            <button
              key={item.key}
              onClick={() => setView(item.key)}
              aria-current={active ? "page" : undefined}
              className={cn(
                "w-full flex items-center gap-2.5 rounded-md px-2.5 py-[7px] text-[13.5px] font-medium transition-colors",
                active
                  ? "bg-sidebar-primary text-sidebar-primary-foreground"
                  : "text-sidebar-foreground/85 hover:bg-sidebar-accent hover:text-sidebar-accent-foreground"
              )}
            >
              <Icon className={cn("h-4 w-4", active ? "opacity-100" : "opacity-70")} />
              <span className={lang === "ar" ? "font-arabic" : ""}>{item.label[lang]}</span>
            </button>
          );
        })}
      </nav>
      <div className="border-t border-sidebar-border px-4 py-3">
        {user && (
          <div className="flex items-center gap-2.5">
            <UserAvatar name={user.name} hue={user.hue} size={30} />
            <div className="min-w-0">
              <p className="text-[13px] font-medium truncate text-sidebar-accent-foreground">{user.name}</p>
              <p className="text-[11px] text-sidebar-foreground/70 truncate">{user.title}</p>
            </div>
          </div>
        )}
      </div>
    </aside>
  );
}

/* ================= Main column ================= */
function MainColumn({ children }: { children: React.ReactNode }) {
  const { lang, setView } = useNexora();
  const t = makeT(lang);
  const current = NAV.find((n) => n.key === useNexora.getState().view);
  return (
    <div className="flex-1 flex flex-col min-w-0">
      <TopBar title={current?.label[lang] ?? ""} />
      {/* Mobile nav */}
      <div className="md:hidden border-b border-border bg-card px-3 py-2 overflow-x-auto nexora-scroll">
        <div className="flex gap-1.5 w-max">
          {NAV.map((item) => (
            <MobileNavPill key={item.key} item={item} />
          ))}
        </div>
      </div>
      <main className="flex-1 min-w-0" aria-label={t("commandCenter" as never)}>
        {children}
      </main>
    </div>
  );
  function MobileNavPill({ item }: { item: (typeof NAV)[number] }) {
    const { view, setView } = useNexora();
    const Icon = item.icon;
    const active = view === item.key;
    return (
      <button
        onClick={() => setView(item.key)}
        className={cn(
          "flex items-center gap-1.5 rounded-full px-3 py-1.5 text-[12.5px] font-medium whitespace-nowrap",
          active ? "bg-primary text-primary-foreground" : "bg-secondary text-secondary-foreground"
        )}
      >
        <Icon className="h-3.5 w-3.5" />
        {item.label[lang]}
      </button>
    );
  }
}

/* ================= Top bar ================= */
function TopBar({ title }: { title: string }) {
  const { user, lang, setLang, setCmdk, setCapture, partners, setSession, setView } = useNexora();
  const { toast } = useToast();
  const { theme, setTheme } = useTheme();
  const t = makeT(lang);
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
    <header className="h-14 shrink-0 flex items-center gap-2 border-b border-border bg-card px-4 md:px-6 sticky top-0 z-20">
      <h1 className="text-[14.5px] font-semibold tracking-tight truncate min-w-0">{title}</h1>
      <div className="flex-1" />

      <button
        onClick={() => setCmdk(true)}
        className="hidden sm:flex items-center gap-2 h-8 rounded-md border border-border bg-background px-2.5 text-[12.5px] text-muted-foreground hover:border-primary/40 transition-colors min-w-0 sm:flex-1 sm:max-w-[240px]"
        aria-label={t("search")}
      >
        <Search className="h-3.5 w-3.5" />
        <span className="truncate">{t("searchPlaceholder")}</span>
        <kbd className="ms-auto rounded border border-border bg-muted px-1.5 py-0.5 text-[10px] font-medium font-tnum">⌘K</kbd>
      </button>
      <Button variant="ghost" size="icon" className="sm:hidden h-8 w-8" onClick={() => setCmdk(true)} aria-label={t("search")}>
        <Search className="h-4 w-4" />
      </Button>

      <Button size="sm" onClick={() => setCapture(true)} className="h-8 gap-1.5 text-[12.5px]" aria-label={t("quickCapture")}>
        <Zap className="h-3.5 w-3.5" />
        <span className="hidden lg:inline">{t("quickCapture")}</span>
      </Button>

      <DropdownMenu open={notifOpen} onOpenChange={setNotifOpen}>
        <DropdownMenuTrigger asChild>
          <Button variant="ghost" size="icon" className="relative h-8 w-8" aria-label={t("notifications")}>
            <Bell className="h-4 w-4" />
            {notifications.length > 0 && (
              <span className="absolute -top-0.5 -end-0.5 h-4 min-w-4 rounded-full bg-primary px-1 text-[9.5px] font-semibold text-primary-foreground flex items-center justify-center font-tnum">
                {notifications.length}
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
              <span className="text-[12.5px] font-medium w-full truncate">{n.label}</span>
              {n.sub && <span className="text-[11.5px] text-muted-foreground w-full truncate">{n.sub}</span>}
            </DropdownMenuItem>
          ))}
        </DropdownMenuContent>
      </DropdownMenu>

      <Tooltip>
        <TooltipTrigger asChild>
          <Button
            variant="ghost"
            size="icon"
            className="h-8 w-8"
            onClick={() => setLang(lang === "en" ? "ar" : "en")}
            aria-label={t("language")}
          >
            <Languages className="h-4 w-4" />
          </Button>
        </TooltipTrigger>
        <TooltipContent side="bottom">{lang === "en" ? "العربية" : "English"}</TooltipContent>
      </Tooltip>

      <Tooltip>
        <TooltipTrigger asChild>
          <Button
            variant="ghost"
            size="icon"
            className="h-8 w-8"
            onClick={() => setTheme(theme === "dark" ? "light" : "dark")}
            aria-label={theme === "dark" ? t("lightMode") : t("darkMode")}
          >
            {theme === "dark" ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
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
              <p className="text-[11.5px] text-muted-foreground font-normal">{user.email ?? ""}</p>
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

/* ================= Sign-in gate ================= */
function SignInGate() {
  const { setSession, partners, lang } = useNexora();
  const { toast } = useToast();
  const [signingIn, setSigningIn] = React.useState<string | null>(null);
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
    if (signingIn) return;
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
      setSession(d.user, d.partners);
      setSigningIn(null);
    } catch (e) {
      setSigningIn(null);
      const msg = e instanceof Error ? e.message : String(e);
      if (msg.toLowerCase().includes("access code")) {
        setCodeError(true);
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

  return (
    <div className="min-h-screen flex items-center justify-center relative overflow-hidden bg-[#101B2D] dark:bg-background px-4">
      {/* Ambient gradient mesh */}
      <div aria-hidden className="pointer-events-none absolute inset-0">
        <div className="absolute -top-32 -end-24 h-96 w-96 rounded-full bg-primary/25 blur-3xl" />
        <div className="absolute -bottom-40 -start-24 h-[28rem] w-[28rem] rounded-full bg-teal/20 blur-3xl" />
        <div className="absolute top-1/3 start-1/2 h-72 w-72 -translate-x-1/2 rounded-full bg-[#8b5cf6]/15 blur-3xl" />
      </div>
      <div className="w-full max-w-sm relative">
        <div className="flex flex-col items-center gap-3 mb-8">
          <div className="rounded-2xl border border-white/10 bg-white/[0.06] backdrop-blur p-3 shadow-2xl shadow-primary/10">
            <NexoraMark className="h-11 w-11" />
          </div>
          <div className="text-center">
            <p className="text-[20px] font-semibold tracking-[0.28em] text-white">NEXORA</p>
            <p className="text-[12px] text-white/60 mt-1.5 tracking-wide">Connections. Intelligence. Opportunity.</p>
            <p className="text-[12px] text-white/45 mt-0.5" dir="rtl">الاتصال الذي يصنع الفرص</p>
          </div>
        </div>
        <div className="rounded-xl border border-white/10 bg-white/[0.05] p-5 backdrop-blur-md shadow-2xl shadow-black/20">
          <p className="text-[12.5px] text-white/70 mb-3 font-medium">{ar ? "تسجيل الدخول كشريك" : "Sign in as a partner"}</p>
          <div className="space-y-2">
            {partners.map((p) => {
              const busy = signingIn === p.id;
              return (
                <button
                  key={p.id}
                  onClick={() => signIn(p)}
                  disabled={!!signingIn}
                  className="w-full flex items-center gap-3 rounded-lg border border-white/10 bg-white/[0.04] px-3.5 py-3 text-start hover:bg-white/[0.09] hover:border-white/25 disabled:opacity-60 disabled:hover:bg-white/[0.04] transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/60"
                >
                  <UserAvatar name={p.name} hue={p.hue} size={34} />
                  <div className="min-w-0 flex-1">
                    <p className="text-[13.5px] font-medium text-white truncate">{p.name}</p>
                    <p className="text-[11.5px] text-white/55 truncate">{p.title}</p>
                  </div>
                  {busy && <Loader2 className="h-4 w-4 text-white/80 animate-spin" />}
                </button>
              );
            })}
            {partners.length === 0 && (
              <p className="text-[12.5px] text-white/60 py-3 text-center leading-relaxed">
                {ar
                  ? "الشبكة غير مهيأة بعد — لا توجد ملفات شركاء للدخول. أعد المحاولة لاحقًا."
                  : "The network isn't set up yet — no partner profiles to sign in with. Please try again later."}
              </p>
            )}
          </div>
          {partners.length > 0 && (
            <div className="mt-4">
              <label htmlFor="access-code" className="text-[11.5px] text-white/55 font-medium">
                {ar ? "رمز الدخول" : "Access code"}
              </label>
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
                className={`mt-1.5 w-full rounded-lg border bg-white/[0.04] px-3 py-2.5 text-[13px] text-white placeholder:text-white/30 outline-none transition-colors focus:bg-white/[0.07] ${
                  codeError
                    ? "border-red-400/60 focus:border-red-400/80"
                    : "border-white/10 focus:border-white/30"
                }`}
              />
              {codeError && (
                <p role="alert" className="mt-1.5 text-[11.5px] text-red-300">
                  {ar ? "رمز غير صحيح — حاول مرة أخرى." : "Incorrect code — try again."}
                </p>
              )}
              {defaultCodeHint && !codeError && (
                <p id="access-code-hint" className="mt-1.5 text-[11px] text-white/40 leading-relaxed">
                  {ar
                    ? "الرمز الافتراضي: nexora — يمكن تغييره من إعدادات النشر."
                    : "Default code: nexora — change it in your deployment settings."}
                </p>
              )}
            </div>
          )}
        </div>
        <p className="text-center text-[10.5px] text-white/35 mt-6 tracking-wide">{ar ? "شبكة الأعمال الذكية — للشركاء فقط" : "The Intelligent Business Network — partners only"}</p>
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

/* ================= Sticky footer ================= */
function StickyFooter() {
  const { lang } = useNexora();
  const t = makeT(lang);
  return (
    <footer className="mt-auto border-t border-border bg-card">
      <div className="flex items-center justify-between gap-4 px-4 md:px-6 h-10 pb-[env(safe-area-inset-bottom)]">
        <p className="text-[11px] text-muted-foreground tracking-wide">
          NEXORA — {lang === "ar" ? "الاتصال الذي يصنع الفرص" : "Connections. Intelligence. Opportunity."}
        </p>
        <p className="text-[11px] text-muted-foreground/70 font-tnum">{t("footerDeployment")}</p>
      </div>
    </footer>
  );
}
