"use client";

import * as React from "react";
import { motion } from "framer-motion";
import { useNexora } from "@/lib/store";
import { makeT } from "@/lib/i18n";
import { api, type Person, type CompanyRow, type IntroRow } from "@/lib/api-client";
import { SPRINGS, useMotionSafe } from "@/lib/motion";
import { Stagger, StaggerItem, Shimmer } from "../motion-primitives";
import { VisibilityBadge, ErrorState, EmptyState, UserAvatar, KV, InlineSpinner, LoadingRows } from "../shared";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Switch } from "@/components/ui/switch";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription } from "@/components/ui/dialog";
import { Sheet, SheetContent, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { useToast } from "@/hooks/use-toast";
import {
  ArrowRight,
  Building2,
  ChevronRight,
  MapPin,
  Network as NetworkIcon,
  Plus,
  Search,
  UserPlus,
  Users as UsersIcon,
  X,
} from "lucide-react";

interface PathResult {
  via: { id: string; name: string; title?: string | null; company?: { name: string } | null };
  via2?: { id: string; name: string; title?: string | null; company?: { name: string } | null };
  hops: number;
  strength: number;
  note?: string;
}

/** Bilingual labels for the relationship-kind enum (schema: colleague | client | …). */
const RELATIONSHIP_KINDS: Record<string, { en: string; ar: string }> = {
  colleague: { en: "Colleague", ar: "زميل عمل" },
  client: { en: "Client", ar: "عميل" },
  supplier: { en: "Supplier", ar: "مورّد" },
  investor: { en: "Investor", ar: "مستثمر" },
  friend: { en: "Friend", ar: "صديق" },
  partner: { en: "Partner", ar: "شريك" },
  other: { en: "Other", ar: "أخرى" },
};

/** Bilingual labels for the introduction-status enum (schema: REQUESTED | MADE | ACCEPTED | DECLINED). */
const INTRO_STATUS_LABELS: Record<string, { en: string; ar: string }> = {
  REQUESTED: { en: "Requested", ar: "مطلوب" },
  MADE: { en: "Made", ar: "تمّ" },
  ACCEPTED: { en: "Accepted", ar: "مقبول" },
  DECLINED: { en: "Declined", ar: "مرفوض" },
};

/** Intro-status chip tone — amber=waiting, primary=done, teal=positive, red=declined. */
const INTRO_TONES: Record<string, string> = {
  REQUESTED: "bg-amber/10 text-amber-strong border-amber/25",
  MADE: "bg-primary/8 text-primary border-primary/20",
  ACCEPTED: "bg-teal/10 text-teal-strong border-teal/25",
  DECLINED: "bg-destructive/10 text-destructive border-destructive/20",
};

/** Intro-row leading accent bar tint per status (echoes INTRO_TONES). */
const INTRO_BAR: Record<string, string> = {
  REQUESTED: "bg-amber",
  MADE: "bg-primary",
  ACCEPTED: "bg-teal",
  DECLINED: "bg-destructive",
};

/** Company-card accent bar tint — same deterministic hue index as the monogram. */
const COMPANY_BARS = ["bg-blue", "bg-teal", "bg-amber", "bg-violet"] as const;

/** Company monogram tone — deterministic brand hue from the name. */
const MONOGRAM_TONES = [
  "from-blue/12 to-blue/[0.04] text-blue ring-blue/25",
  "from-teal/12 to-teal/[0.04] text-teal-strong ring-teal/25",
  "from-amber/12 to-amber/[0.04] text-amber-strong ring-amber/25",
  "from-violet/12 to-violet/[0.04] text-violet-strong ring-violet/25",
];

/* ---------- View-local bilingual strings ---------- */
const EYEBROW: { en: string; ar: string } = { en: "Relationship graph", ar: "خريطة العلاقات" };
const CONTACTS_COUNT: { en: string; ar: string } = { en: "contacts", ar: "جهة اتصال" };
const CLEAR_SEARCH_ARIA: { en: string; ar: string } = { en: "Clear search", ar: "مسح البحث" };
/** Search-scoped empty state (contacts exist but none match the query). */
const EMPTY_SEARCH_TITLE: { en: string; ar: string } = { en: "No contacts match your search", ar: "لا جهات اتصال تطابق بحثك" };
const EMPTY_SEARCH_SUB: { en: string; ar: string } = { en: "Try a different name, title, company or city.", ar: "جرّب اسمًا أو منصبًا أو شركة أو مدينة أخرى." };
const FORM_IDENTITY: { en: string; ar: string } = { en: "Identity", ar: "الهوية" };
const FORM_REACH: { en: string; ar: string } = { en: "Reach", ar: "التواصل" };
const FORM_DETAILS: { en: string; ar: string } = { en: "Details", ar: "التفاصيل" };

interface ContactDetail {
  relationships: Array<{ id: string; kind: string; strength: number; note?: string | null; from: { id: string; name: string } | null; to: { id: string; name: string } | null }>;
  paths: PathResult[];
}

/* ---------- Helpers ---------- */

/** Deterministic hue fallback when no owner hue exists on the row. */
function hueFromString(s: string): number {
  let hash = 0;
  for (let i = 0; i < s.length; i += 1) hash = (hash * 31 + s.charCodeAt(i)) >>> 0;
  return hash % 360;
}

/** Bilingual relative time — Intl.RelativeTimeFormat, Gregorian date fallback. */
function RelativeTime({ date, lang }: { date: string; lang: "en" | "ar" }) {
  const text = React.useMemo(() => {
    const locale = lang === "ar" ? "ar-SA" : "en-US";
    const then = new Date(date).getTime();
    if (Number.isNaN(then)) return "—";
    const diffMin = Math.round((Date.now() - then) / 60000);
    const rtf = new Intl.RelativeTimeFormat(locale, { numeric: "auto" });
    if (Math.abs(diffMin) < 60) return rtf.format(-diffMin, "minute");
    const diffH = Math.round(diffMin / 60);
    if (Math.abs(diffH) < 24) return rtf.format(-diffH, "hour");
    const diffD = Math.round(diffH / 24);
    if (Math.abs(diffD) < 7) return rtf.format(-diffD, "day");
    return new Date(date).toLocaleDateString(locale, { calendar: "gregory", month: "short", day: "numeric" });
  }, [date, lang]);
  return <span className="tnum">{text}</span>;
}

/** Tags are stored as a JSON string array — parse defensively for display only. */
function parseTags(raw: string | null | undefined): string[] {
  try {
    const parsed: unknown = JSON.parse(raw || "[]");
    return Array.isArray(parsed) ? parsed.filter((tg): tg is string => typeof tg === "string") : [];
  } catch {
    return [];
  }
}

/** Logo-less company monogram tile — deterministic brand tone from the name. */
function CompanyMonogram({ name }: { name: string }) {
  const initials = name
    .split(" ")
    .map((p) => p[0])
    .filter(Boolean)
    .slice(0, 2)
    .join("")
    .toUpperCase();
  const tone = MONOGRAM_TONES[hueFromString(name) % MONOGRAM_TONES.length];
  return (
    <span
      aria-hidden
      className={`grid size-10 shrink-0 place-items-center rounded-xl bg-gradient-to-br text-[12.5px] font-semibold ring-1 ring-inset ${tone}`}
    >
      {initials}
    </span>
  );
}

/** Art-directed page header — editorial serif title (font-display). */
function ViewHeader({
  eyebrow,
  title,
  sub,
  action,
}: {
  eyebrow: string;
  title: string;
  sub?: string;
  action?: React.ReactNode;
}) {
  return (
    <header>
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          {eyebrow && <p className="text-[11px] font-medium uppercase tracking-[0.14em] text-muted-foreground">{eyebrow}</p>}
          <h2 className="font-display mt-1.5 text-[26px] font-medium leading-[1.08] tracking-display md:text-[30px]">{title}</h2>
          {sub && <p className="mt-1.5 max-w-xl text-[12.5px] leading-relaxed text-muted-foreground">{sub}</p>}
        </div>
        {action != null && <div className="shrink-0 pt-2">{action}</div>}
      </div>
      <div className="hairline mt-4" />
    </header>
  );
}

/** Tabs — sliding layoutId pill (spring), counts in tabular numerals, RTL-safe. */
function NetworkTabs({
  value,
  onChange,
  peopleCount,
  companiesCount,
}: {
  value: "people" | "companies";
  onChange: (v: "people" | "companies") => void;
  peopleCount: number;
  companiesCount: number;
}) {
  const { lang } = useNexora();
  const t = makeT(lang);
  const layoutId = React.useId();
  const safe = useMotionSafe();
  const options: Array<{ value: "people" | "companies"; label: string; icon: React.ComponentType<{ className?: string }>; count: number }> = [
    { value: "people", label: t("people"), icon: UsersIcon, count: peopleCount },
    { value: "companies", label: t("companies"), icon: Building2, count: companiesCount },
  ];
  return (
    <div
      role="tablist"
      aria-label={t("network")}
      className="inline-flex max-w-full items-center gap-1 overflow-x-auto rounded-xl border border-border bg-muted/50 p-1 nexora-scroll"
    >
      {options.map((opt) => {
        const Icon = opt.icon;
        const active = value === opt.value;
        return (
          <button
            key={opt.value}
            role="tab"
            aria-selected={active}
            onClick={() => onChange(opt.value)}
            className={`relative flex h-7 shrink-0 items-center gap-1.5 rounded-lg px-3 text-[12.5px] font-medium transition-colors ${
              active ? "text-foreground" : "text-muted-foreground hover:text-foreground"
            }`}
          >
            {active &&
              (safe ? (
                <motion.span
                  layoutId={layoutId}
                  className="absolute inset-0 rounded-lg bg-card shadow-sm ring-1 ring-border"
                  transition={{ type: "spring", stiffness: SPRINGS.soft.stiffness, damping: SPRINGS.soft.damping }}
                />
              ) : (
                <span className="absolute inset-0 rounded-lg bg-card shadow-sm ring-1 ring-border" />
              ))}
            <span className="relative z-10 flex items-center gap-1.5">
              <Icon className={`size-3.5 ${active ? "text-primary" : "opacity-70"}`} aria-hidden />
              {opt.label}
            </span>
            <span className={`relative z-10 tnum text-[11px] ${active ? "text-primary" : "text-muted-foreground/70"}`}>
              {opt.count}
            </span>
          </button>
        );
      })}
    </div>
  );
}

/** Shimmer skeleton shaped like the active tab's content. */
function NetworkSkeleton({ tab }: { tab: "people" | "companies" }) {
  if (tab === "companies") {
    return (
      <div role="status" aria-label="Loading" aria-busy="true" className="grid gap-3 sm:grid-cols-2">
        {Array.from({ length: 4 }).map((_, i) => (
          <div key={i} className="surface-card rounded-xl bg-card p-4" style={{ opacity: 1 - i * 0.12 }}>
            <div className="flex items-center gap-3">
              <Shimmer className="size-10 rounded-xl" />
              <div className="min-w-0 flex-1 space-y-2">
                <Shimmer className="h-3 w-1/2 rounded-full" />
                <Shimmer className="h-3 w-2/3 rounded-full" />
              </div>
            </div>
            <div className="mt-3 space-y-2">
              <Shimmer className="h-3 w-3/4 rounded-full" />
              <Shimmer className="h-3 w-1/2 rounded-full" />
            </div>
          </div>
        ))}
      </div>
    );
  }
  return (
    <div role="status" aria-label="Loading" aria-busy="true" className="space-y-2">
      {Array.from({ length: 5 }).map((_, i) => (
        <div key={i} className="surface-card rounded-xl bg-card p-3.5" style={{ opacity: 1 - i * 0.12 }}>
          <div className="flex items-center gap-3">
            <Shimmer className="size-10 rounded-full" />
            <div className="min-w-0 flex-1 space-y-2">
              <Shimmer className="h-3 w-1/3 rounded-full" />
              <Shimmer className="h-3 w-2/3 rounded-full" />
            </div>
            <Shimmer className="h-5 w-14 rounded-full" />
          </div>
        </div>
      ))}
    </div>
  );
}

export function NetworkView() {
  const { lang, user } = useNexora();
  const t = makeT(lang);
  const { toast } = useToast();
  const [tab, setTab] = React.useState<"people" | "companies">("people");
  const [contacts, setContacts] = React.useState<Person[] | null>(null);
  const [companies, setCompanies] = React.useState<CompanyRow[] | null>(null);
  const [intros, setIntros] = React.useState<IntroRow[]>([]);
  const [error, setError] = React.useState<string | null>(null);
  const [loading, setLoading] = React.useState(true);
  const [q, setQ] = React.useState("");
  const [selected, setSelected] = React.useState<Person | null>(null);
  const [detail, setDetail] = React.useState<ContactDetail | null>(null);
  const [detailLoading, setDetailLoading] = React.useState(false);
  const [dialogOpen, setDialogOpen] = React.useState(false);
  const [introMessage, setIntroMessage] = React.useState("");
  const [requesting, setRequesting] = React.useState(false);

  const load = React.useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [c, co, it] = await Promise.all([
        api<{ contacts: Person[] }>("/api/contacts"),
        api<{ companies: CompanyRow[] }>("/api/companies"),
        api<{ introductions: IntroRow[] }>("/api/introductions"),
      ]);
      setContacts(c.contacts);
      setCompanies(co.companies);
      setIntros(it.introductions);
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setLoading(false);
    }
  }, []);

  React.useEffect(() => {
    load();
    const onRefresh = () => load();
    window.addEventListener("nexora:refresh", onRefresh);
    return () => window.removeEventListener("nexora:refresh", onRefresh);
  }, [load]);

  const openDetail = async (p: Person) => {
    setSelected(p);
    setDetail(null);
    setDetailLoading(true);
    try {
      const [d, paths] = await Promise.all([
        api<ContactDetail>(`/api/contacts/${p.id}`),
        api<{ paths: PathResult[] }>(`/api/relationships/paths?targetContactId=${p.id}`),
      ]);
      setDetail({ ...d, paths: paths.paths });
    } catch {
      setDetail({ relationships: [], paths: [] });
    } finally {
      setDetailLoading(false);
    }
  };

  const setVisibility = async (p: Person, shared: boolean) => {
    try {
      await api(`/api/contacts/${p.id}`, { method: "PATCH", json: { visibility: shared ? "SHARED" : "PRIVATE" } });
      setContacts((prev) => prev?.map((c) => (c.id === p.id ? { ...c, visibility: shared ? "SHARED" : "PRIVATE" } : c)) ?? null);
      setSelected((s) => (s?.id === p.id ? { ...s, visibility: shared ? "SHARED" : "PRIVATE" } : s));
      toast({ title: shared ? t("shared") : t("private"), description: p.name });
    } catch (e) {
      toast({ title: t("errorTitle"), description: e instanceof Error ? e.message : String(e), variant: "destructive" });
    }
  };

  const requestIntro = async (p: Person, viaId: string) => {
    setRequesting(true);
    try {
      await api("/api/introductions", {
        method: "POST",
        json: { targetContactId: p.id, viaContactId: viaId, message: introMessage || undefined },
      });
      toast({ title: t("requestIntro"), description: `${p.name} — ${t("viaConnection")}` });
      setIntroMessage("");
      const it = await api<{ introductions: IntroRow[] }>("/api/introductions");
      setIntros(it.introductions);
    } catch (e) {
      toast({ title: t("errorTitle"), description: e instanceof Error ? e.message : String(e), variant: "destructive" });
    } finally {
      setRequesting(false);
    }
  };

  const visibleContacts = (contacts ?? []).filter((c) => {
    if (!q.trim()) return true;
    const hay = `${c.name} ${c.title ?? ""} ${c.company?.name ?? ""} ${c.city ?? ""}`.toLowerCase();
    return hay.includes(q.trim().toLowerCase());
  });

  return (
    <div className="p-4 md:p-6 max-w-[900px]">
      <ViewHeader
        eyebrow={EYEBROW[lang]}
        title={t("network")}
        sub={t("networkSub")}
        action={
          <Button size="sm" className="press h-8 gap-1.5 text-[12.5px]" onClick={() => setDialogOpen(true)}>
            <Plus className="h-3.5 w-3.5" aria-hidden /> {t("addContact")}
          </Button>
        }
      />

      {/* Toolbar: tabs + people search */}
      <div className="mt-4 flex flex-wrap items-center gap-2">
        <NetworkTabs value={tab} onChange={setTab} peopleCount={contacts?.length ?? 0} companiesCount={companies?.length ?? 0} />
        {tab === "people" && (
          <div className="relative min-w-[180px] flex-1">
            <Search className="pointer-events-none absolute start-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" aria-hidden />
            <Input
              value={q}
              onChange={(e) => setQ(e.target.value)}
              placeholder={t("search")}
              aria-label={t("search")}
              className="h-9 pe-8 ps-9 text-[13px] focus-visible:border-primary/45 focus-visible:ring-primary/20"
            />
            {q && (
              <button
                onClick={() => setQ("")}
                className="press absolute end-2 top-1/2 grid size-5 -translate-y-1/2 place-items-center rounded-full text-muted-foreground hover:bg-muted hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/50"
                aria-label={CLEAR_SEARCH_ARIA[lang]}
              >
                <X className="size-3" aria-hidden />
              </button>
            )}
          </div>
        )}
      </div>

      {error && <div className="mt-4"><ErrorState message={error} onRetry={load} retryLabel={t("retry")} /></div>}
      {loading && <div className="mt-4"><NetworkSkeleton tab={tab} /></div>}

      {tab === "people" && !loading && !error && (
        <>
          {visibleContacts.length === 0 ? (
            <div className="mt-4">
              {(contacts?.length ?? 0) > 0 ? (
                <div className="animate-scale-in flex flex-col items-center rounded-xl border border-dashed border-border bg-card/60 px-6 py-10 text-center">
                  <span aria-hidden className="mb-3 grid size-11 place-items-center rounded-full bg-muted/60 ring-1 ring-inset ring-border/60">
                    <Search className="size-4 text-muted-foreground" />
                  </span>
                  <p className="text-[14px] font-medium">{EMPTY_SEARCH_TITLE[lang]}</p>
                  <p className="mt-1 max-w-sm text-[12.5px] leading-relaxed text-muted-foreground">{EMPTY_SEARCH_SUB[lang]}</p>
                  <Button size="sm" variant="outline" className="press mt-4" onClick={() => setQ("")}>
                    {CLEAR_SEARCH_ARIA[lang]}
                  </Button>
                </div>
              ) : (
                <EmptyState icon={UsersIcon} title={t("emptyTitle")} sub={t("networkEmptySub")}
                  action={<Button size="sm" variant="outline" className="press" onClick={() => setDialogOpen(true)}><Plus className="h-3.5 w-3.5" aria-hidden /> {t("addContact")}</Button>} />
              )}
            </div>
          ) : (
            <Stagger as="ul" className="mt-4 space-y-2">
              {visibleContacts.map((c) => {
                const mine = c.ownerId === user?.id;
                const tags = parseTags(c.tags);
                return (
                  <StaggerItem as="li" key={c.id}>
                    <button
                      onClick={() => openDetail(c)}
                      aria-label={`${c.name}${c.title ? ` — ${c.title}` : ""}`}
                      className="group surface-card surface-card-hover flex w-full items-center gap-3 rounded-xl bg-card p-3.5 text-start transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/50"
                    >
                      <UserAvatar name={c.name} hue={c.owner?.hue ?? hueFromString(c.name)} size={40} />
                      <div className="min-w-0 flex-1">
                        <div className="flex items-baseline gap-2">
                          <p className="truncate text-[13.5px] font-semibold tracking-tight">{c.name}</p>
                          {!mine && c.owner && (
                            <span className="truncate text-[10.5px] text-muted-foreground">· {c.owner.name}</span>
                          )}
                        </div>
                        <p className="mt-0.5 truncate text-[12px] text-muted-foreground">{c.title ?? "—"}</p>
                        <div className="mt-1.5 flex flex-wrap items-center gap-1">
                          {c.company && (
                            <span className="inline-flex items-center rounded-full bg-blue/10 px-2 py-0.5 text-[10.5px] font-medium text-blue ring-1 ring-inset ring-blue/20">
                              <Building2 className="me-1 size-2.5" aria-hidden />
                              {c.company.name}
                            </span>
                          )}
                          {c.city && (
                            <span className="inline-flex items-center gap-1 text-[10.5px] text-muted-foreground">
                              <MapPin className="size-2.5" aria-hidden /> {c.city}
                            </span>
                          )}
                          {tags.slice(0, 2).map((tg) => (
                            <span key={tg} className="rounded-full border border-border/80 bg-background/60 px-1.5 py-0.5 text-[10px] text-muted-foreground">
                              {tg}
                            </span>
                          ))}
                        </div>
                      </div>
                      <span className="flex shrink-0 items-center gap-1.5">
                        <VisibilityBadge visibility={c.visibility} label={t(c.visibility === "PRIVATE" ? "private" : "shared")} />
                        <ChevronRight
                          className="size-3.5 shrink-0 text-muted-foreground/50 opacity-0 transition-opacity group-hover:opacity-100 group-focus-within:opacity-100 rtl:-scale-x-100"
                          aria-hidden
                        />
                      </span>
                    </button>
                  </StaggerItem>
                );
              })}
            </Stagger>
          )}

          {intros.length > 0 && (
            <div className="mt-6">
              <p className="mb-2 text-[11px] font-medium uppercase tracking-[0.14em] text-muted-foreground">{t("introRequests")}</p>
              <Stagger as="ul" className="space-y-2">
                {intros.map((it) => (
                  <StaggerItem as="li" key={it.id}>
                    <div className="relative flex items-center gap-3 overflow-hidden rounded-xl border border-border bg-card py-2.5 pe-3.5 ps-4 transition-colors hover:bg-muted/40">
                      {/* Status-tinted accent bar — the intro's leading rhythm */}
                      <span aria-hidden className={`absolute inset-y-2 start-0 w-[3px] rounded-full ${INTRO_BAR[it.status] ?? "bg-border"}`} />
                      <span className="grid size-6 shrink-0 place-items-center rounded-full bg-primary/10 text-primary" aria-hidden>
                        <ArrowRight className="size-3 rtl:-scale-x-100" />
                      </span>
                      <p className="min-w-0 flex-1 truncate text-[12.5px]">
                        <span className="font-medium">{it.target?.name}</span> <span className="text-muted-foreground">{t("viaLabel")}</span>{" "}
                        <span className="font-medium">{it.via?.name}</span>
                      </p>
                      <span className="hidden shrink-0 text-[10.5px] text-muted-foreground sm:block">
                        <RelativeTime date={it.createdAt} lang={lang} />
                      </span>
                      <Badge
                        variant="outline"
                        className={`shrink-0 text-[10.5px] ${INTRO_TONES[it.status] ?? ""}`}
                      >
                        {INTRO_STATUS_LABELS[it.status]?.[lang] ?? it.status}
                      </Badge>
                    </div>
                  </StaggerItem>
                ))}
              </Stagger>
            </div>
          )}
        </>
      )}

      {tab === "companies" && !loading && !error && (
        <Stagger as="div" className="mt-4 grid gap-3 sm:grid-cols-2">
          {(companies ?? []).map((co) => (
            <StaggerItem key={co.id} className="h-full">
              <div className="surface-card relative flex h-full flex-col rounded-xl bg-card p-4">
                {/* Deterministic tone accent — each company carries its monogram hue */}
                <span
                  aria-hidden
                  className={`absolute inset-y-3 start-0 w-[3px] rounded-full opacity-40 ${
                    COMPANY_BARS[hueFromString(co.name) % COMPANY_BARS.length]
                  }`}
                />
                <div className="flex items-center gap-3">
                  <CompanyMonogram name={co.name} />
                  <div className="min-w-0">
                    <p className="truncate text-[13.5px] font-semibold tracking-tight">{co.name}</p>
                    <p className="truncate text-[12px] text-muted-foreground">{co.industry ?? "—"}{co.location ? ` · ${co.location}` : ""}</p>
                  </div>
                </div>
                {co.contacts.length > 0 && (
                  <div className="mt-3 flex flex-wrap items-center gap-x-2.5 gap-y-1.5">
                    {/* Overlapping avatar cluster — breadth at a glance */}
                    <span className="flex shrink-0 items-center -space-x-1.5 rtl:space-x-reverse">
                      {co.contacts.slice(0, 4).map((c) => (
                        <UserAvatar key={c.id} name={c.name} hue={hueFromString(c.name)} size={22} />
                      ))}
                    </span>
                    <p className="min-w-0 flex-1 truncate text-[12px] text-muted-foreground">
                      {co.contacts.slice(0, 2).map((c) => c.name).join(" · ")}
                      {co.contacts.length > 2 && (
                        <span className="tnum"> · +{co.contacts.length - 2} {t("moreContacts")}</span>
                      )}
                    </p>
                  </div>
                )}
                <div className="mt-auto pt-3">
                  <div className="hairline" />
                  <div className="mt-2.5 flex items-center gap-1.5">
                    <span className="tnum text-[11.5px] font-medium text-foreground/80">
                      {co.contacts.length} {CONTACTS_COUNT[lang]}
                    </span>
                    <span className="ms-auto flex items-center gap-1.5">
                      <VisibilityBadge visibility={co.visibility} label={t(co.visibility === "PRIVATE" ? "private" : "shared")} />
                      {co.owner && <span className="text-[11px] text-muted-foreground">· {co.owner.name}</span>}
                    </span>
                  </div>
                </div>
              </div>
            </StaggerItem>
          ))}
          {(companies ?? []).length === 0 && (
            <div className="sm:col-span-2">
              <EmptyState icon={Building2} title={t("emptyTitle")} sub={t("companiesEmptySub")} />
            </div>
          )}
        </Stagger>
      )}

      {/* Contact detail */}
      <Sheet open={!!selected} onOpenChange={(open) => !open && setSelected(null)}>
        <SheetContent className="w-full overflow-y-auto p-0 nexora-scroll sm:max-w-lg" side={lang === "ar" ? "left" : "right"}>
          {selected && (
            <div className="p-5">
              <SheetHeader className="space-y-3 p-0">
                <div className="flex items-center gap-3">
                  <UserAvatar name={selected.name} hue={selected.owner?.hue ?? hueFromString(selected.name)} size={42} />
                  <div className="min-w-0">
                    <SheetTitle className="font-display text-[17px] leading-snug tracking-display">{selected.name}</SheetTitle>
                    <p className="mt-0.5 text-[12.5px] text-muted-foreground">{selected.title ?? "—"}{selected.company ? ` · ${selected.company.name}` : ""}</p>
                  </div>
                </div>
              </SheetHeader>

              {selected.ownerId !== user?.id && selected.owner && (
                <p className="mt-3 text-[12px] text-muted-foreground">{t("owner")}: {selected.owner.name}</p>
              )}

              <div className="mt-4 grid grid-cols-2 gap-x-4 gap-y-3">
                <KV label={t("email")}><span className="break-all">{selected.email ?? "—"}</span></KV>
                <KV label={t("phone")}><span className="tnum">{selected.phone ?? "—"}</span></KV>
                <KV label={t("city")}>{selected.city ?? "—"}</KV>
                <KV label={t("tags")}>
                  <div className="flex flex-wrap gap-1">
                    {parseTags(selected.tags).map((tg) => (
                      <Badge key={tg} variant="outline" className="text-[10.5px]">{tg}</Badge>
                    ))}
                    {parseTags(selected.tags).length === 0 && "—"}
                  </div>
                </KV>
              </div>

              {selected.notes !== undefined && selected.ownerId === user?.id && (
                <div className="mt-4">
                  <KV label={t("notes")}>
                    <p className="text-[13px] leading-relaxed text-foreground/90">{selected.notes ?? "—"}</p>
                  </KV>
                </div>
              )}

              {selected.ownerId === user?.id && (
                <div className="mt-4 flex items-center justify-between rounded-xl border border-border p-3">
                  <div>
                    <p className="text-[13px] font-medium">{t("visibility")}</p>
                    <p className="text-[11.5px] text-muted-foreground">{selected.visibility === "SHARED" ? t("partnerSeesToo") : t("onlyYouSee")}</p>
                  </div>
                  <Switch checked={selected.visibility === "SHARED"} onCheckedChange={(v) => setVisibility(selected, v)} aria-label={t("visibility")} />
                </div>
              )}

              {/* Relationships */}
              <div className="mt-5">
                <p className="mb-2 text-[11px] font-medium uppercase tracking-[0.08em] text-muted-foreground">{t("relationships")}</p>
                {detailLoading ? (
                  <LoadingRows rows={2} />
                ) : detail && detail.relationships.length > 0 ? (
                  <div className="space-y-1.5">
                    {detail.relationships.map((r) => {
                      const other = r.from?.id === selected.id ? r.to : r.from;
                      if (!other) return null;
                      return (
                        <div key={r.id} className="flex items-center gap-2.5 rounded-xl border border-border px-3 py-2">
                          <UserAvatar name={other.name} size={22} />
                          <div className="min-w-0 flex-1">
                            <p className="truncate text-[12.5px] font-medium">{other.name}</p>
                            <p className="text-[11px] text-muted-foreground">{RELATIONSHIP_KINDS[r.kind]?.[lang] ?? r.kind}</p>
                          </div>
                          <div className="flex gap-0.5" aria-label={`${t("strengthLabel")} ${r.strength}/5`}>
                            {Array.from({ length: 5 }).map((_, i) => (
                              <span
                                key={i}
                                aria-hidden
                                className={`size-1.5 rounded-full ${
                                  i < r.strength
                                    ? r.strength >= 4
                                      ? "bg-teal"
                                      : r.strength === 3
                                        ? "bg-blue"
                                        : "bg-amber"
                                    : "bg-border"
                                }`}
                              />
                            ))}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                ) : (
                  <p className="text-[12.5px] text-muted-foreground">{t("noRelationships")}</p>
                )}
              </div>

              {/* Relationship paths */}
              {detail && detail.paths.length > 0 && (
                <div className="mt-5">
                  <p className="mb-2 text-[11px] font-medium uppercase tracking-[0.08em] text-muted-foreground">{t("whoCanIntroduce")}</p>
                  <div className="space-y-1.5">
                    {detail.paths.map((p, idx) => (
                      <div key={idx} className="flex items-center gap-2.5 rounded-xl border border-border px-3 py-2">
                        <NetworkIcon className="size-3.5 shrink-0" style={{ color: "var(--teal)" }} aria-hidden />
                        <div className="min-w-0 flex-1">
                          <p className="flex items-center gap-1 truncate text-[12.5px] font-medium">
                            <span className="truncate">{p.via.name}</span>
                            {p.via2 && (
                              <>
                                <ArrowRight className="size-3 shrink-0 text-muted-foreground/60 rtl:-scale-x-100" aria-hidden />
                                <span className="truncate text-muted-foreground">{p.via2.name}</span>
                              </>
                            )}
                          </p>
                          <p className="truncate text-[11px] text-muted-foreground">
                            {p.hops === 1 ? t("directConnection") : t("twoHops")}{p.note ? ` · ${p.note}` : ""}
                          </p>
                        </div>
                        <Button
                          variant="outline"
                          size="sm"
                          className="press h-7 shrink-0 gap-1 text-[11.5px]"
                          disabled={requesting}
                          onClick={() => requestIntro(selected, p.via.id)}
                        >
                          <UserPlus className="h-3 w-3" aria-hidden /> {t("requestIntro")}
                        </Button>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>
          )}
        </SheetContent>
      </Sheet>

      <NewContactDialog open={dialogOpen} onOpenChange={setDialogOpen} onCreated={load} />
    </div>
  );
}

/** Form section eyebrow — hairline-underlined uppercase micro-header. */
function FormSection({ eyebrow, children }: { eyebrow: string; children: React.ReactNode }) {
  return (
    <section>
      <p className="border-b border-border/70 pb-1.5 text-[10.5px] font-semibold uppercase tracking-[0.14em] text-muted-foreground">{eyebrow}</p>
      <div className="mt-3 space-y-3">{children}</div>
    </section>
  );
}

function NewContactDialog({ open, onOpenChange, onCreated }: { open: boolean; onOpenChange: (v: boolean) => void; onCreated: () => void }) {
  const { lang, user } = useNexora();
  const t = makeT(lang);
  const { toast } = useToast();
  const [saving, setSaving] = React.useState(false);
  const [nameError, setNameError] = React.useState(false);
  const [form, setForm] = React.useState({ name: "", title: "", email: "", phone: "", city: "", companyId: "", notes: "", tags: "", visibility: "PRIVATE", language: "EN" });
  const [companies, setCompanies] = React.useState<CompanyRow[]>([]);

  React.useEffect(() => {
    if (open) {
      setNameError(false);
      api<{ companies: CompanyRow[] }>("/api/companies").then((d) => setCompanies(d.companies)).catch(() => {});
    }
  }, [open]);

  const set = (k: keyof typeof form) => (v: string) => setForm((f) => ({ ...f, [k]: v }));

  const submit = async () => {
    if (!form.name.trim()) {
      setNameError(true);
      toast({ title: t("errorTitle"), description: t("nameRequired"), variant: "destructive" });
      return;
    }
    setSaving(true);
    try {
      await api("/api/contacts", {
        method: "POST",
        json: { ...form, tags: form.tags ? form.tags.split(",").map((s) => s.trim()).filter(Boolean) : [] },
      });
      toast({ title: t("newContact"), description: form.name });
      onOpenChange(false);
      setForm({ name: "", title: "", email: "", phone: "", city: "", companyId: "", notes: "", tags: "", visibility: "PRIVATE", language: "EN" });
      onCreated();
    } catch (e) {
      toast({ title: t("errorTitle"), description: e instanceof Error ? e.message : String(e), variant: "destructive" });
    } finally {
      setSaving(false);
    }
  };

  const fieldGlow = "focus-visible:border-primary/45 focus-visible:ring-primary/20";

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[90vh] overflow-y-auto nexora-scroll sm:max-w-md">
        <DialogHeader>
          <DialogTitle className="text-[15px] tracking-display">{t("addContact")}</DialogTitle>
          <DialogDescription className="text-[12.5px]">{t("nameOnlyHint")}</DialogDescription>
        </DialogHeader>
        <div className="space-y-5">
          <FormSection eyebrow={FORM_IDENTITY[lang]}>
            <div className="space-y-1.5">
              <Label className="text-[12px]">{t("name")} *</Label>
              <Input
                value={form.name}
                onChange={(e) => { setNameError(false); set("name")(e.target.value); }}
                className={`h-9 text-[13px] ${fieldGlow}`}
                aria-invalid={nameError || undefined}
                dir="auto"
              />
              {nameError && <p className="text-[11.5px] text-destructive">{t("nameRequired")}</p>}
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <Label className="text-[12px]">{t("jobTitle")}</Label>
                <Input value={form.title} onChange={(e) => set("title")(e.target.value)} className={`h-9 text-[13px] ${fieldGlow}`} dir="auto" />
              </div>
              <div className="space-y-1.5">
                <Label className="text-[12px]">{t("company")}</Label>
                <Select value={form.companyId || "none"} onValueChange={(v) => set("companyId")(v === "none" ? "" : v)}>
                  <SelectTrigger className="h-9 text-[13px]"><SelectValue /></SelectTrigger>
                  <SelectContent>
                    <SelectItem value="none">—</SelectItem>
                    {companies.map((c) => <SelectItem key={c.id} value={c.id}>{c.name}</SelectItem>)}
                  </SelectContent>
                </Select>
              </div>
            </div>
          </FormSection>

          <FormSection eyebrow={FORM_REACH[lang]}>
            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <Label className="text-[12px]">{t("email")}</Label>
                <Input type="email" value={form.email} onChange={(e) => set("email")(e.target.value)} className={`h-9 text-[13px] ${fieldGlow}`} />
              </div>
              <div className="space-y-1.5">
                <Label className="text-[12px]">{t("phone")}</Label>
                <Input value={form.phone} onChange={(e) => set("phone")(e.target.value)} className={`h-9 tnum text-[13px] ${fieldGlow}`} />
              </div>
            </div>
            <div className="space-y-1.5">
              <Label className="text-[12px]">{t("city")}</Label>
              <Input value={form.city} onChange={(e) => set("city")(e.target.value)} className={`h-9 text-[13px] ${fieldGlow}`} />
            </div>
          </FormSection>

          <FormSection eyebrow={FORM_DETAILS[lang]}>
            <div className="space-y-1.5">
              <Label className="text-[12px]">{t("visibility")}</Label>
              <Select value={form.visibility} onValueChange={set("visibility")}>
                <SelectTrigger className="h-9 text-[13px]"><SelectValue /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="PRIVATE">{t("private")}</SelectItem>
                  <SelectItem value="SHARED">{t("shared")}</SelectItem>
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-1.5">
              <Label className="text-[12px]">{t("tags")}</Label>
              <Input value={form.tags} onChange={(e) => set("tags")(e.target.value)} className={`h-9 text-[13px] ${fieldGlow}`} placeholder="logistics, key-account" />
            </div>
            <div className="space-y-1.5">
              <Label className="text-[12px]">{t("notes")}</Label>
              <Textarea value={form.notes} onChange={(e) => set("notes")(e.target.value)} rows={2} className={`text-[13px] ${fieldGlow}`} />
            </div>
          </FormSection>

          <div className="flex justify-end gap-2 pt-1">
            <Button variant="ghost" size="sm" className="press" onClick={() => onOpenChange(false)}>{t("cancel")}</Button>
            <Button size="sm" className="press gap-1.5" onClick={submit} disabled={saving}>
              {saving ? <><InlineSpinner className="h-3.5 w-3.5" /> {t("loading")}</> : t("create")}
            </Button>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}
