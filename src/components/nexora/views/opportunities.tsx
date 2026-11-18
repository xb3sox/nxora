"use client";

import * as React from "react";
import { useNexora, type OpportunityDraft } from "@/lib/store";
import { makeT, type Lang } from "@/lib/i18n";
import { api, type Opportunity, type EvidenceRow, type TaskRow, type Person } from "@/lib/api-client";
import { formatMoney } from "@/lib/money";
import { Reveal, Stagger, StaggerItem, Shimmer, CountUp } from "../motion-primitives";
import {
  StatusBadge,
  PriorityBadge,
  VisibilityBadge,
  OriginBadge,
  ErrorState,
  EmptyState,
  KV,
  UserAvatar,
  InlineSpinner,
  ViewHeader,
  Segmented,
  hueFromString,
  statusLabels,
  priorityLabels,
} from "../shared";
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
  ArrowUpRight,
  Banknote,
  CalendarClock,
  Flag,
  History,
  MapPin,
  Pencil,
  Plus,
  Search,
  ShieldCheck,
  Target,
  User,
  X,
} from "lucide-react";

const CATEGORIES = ["BUYER", "SELLER", "INVESTOR", "PARTNERSHIP", "INTERMEDIARY", "OTHER"] as const;
const STATUSES = ["OPEN", "MATCHED", "NEGOTIATION", "WON", "LOST", "ARCHIVED"] as const;
const PRIORITIES = ["LOW", "MEDIUM", "HIGH", "URGENT"] as const;
/** Owner-driven pipeline transitions (ARCHIVED stays a filter-only state). */
const OWNER_STATUSES = ["OPEN", "MATCHED", "NEGOTIATION", "WON", "LOST"] as const;
/** Priority ladder for the sort control: URGENT > HIGH > MEDIUM > LOW. */
const PRIORITY_RANK: Record<string, number> = { URGENT: 0, HIGH: 1, MEDIUM: 2, LOW: 3 };
const CURRENCIES = ["SAR", "USD", "EUR", "AED", "KWD", "GBP"] as const;
/** Blank create-form baseline — every submission restarts from here. */
const BLANK_FORM = {
  title: "", category: "BUYER", description: "", requirements: "", offer: "",
  budget: "", currency: "SAR", location: "", timeline: "", priority: "MEDIUM",
  visibility: "PRIVATE", contactId: "",
};
type OppSort = "RECENT" | "BUDGET" | "PRIORITY";

/* ---------- View-local bilingual strings ---------- */
const EYEBROW: { en: string; ar: string } = { en: "Deal flow", ar: "تدفّق الفرص" };
const RESULT_UNIT_ONE: { en: string; ar: string } = { en: "opportunity", ar: "فرصة" };
const RESULT_UNIT_MANY: { en: string; ar: string } = { en: "opportunities", ar: "فرصة" };
const TOTAL_VALUE_LABEL: { en: string; ar: string } = { en: "total value", ar: "إجمالي القيمة" };
const CLEAR_SEARCH_ARIA: { en: string; ar: string } = { en: "Clear search", ar: "مسح البحث" };
/** Filter-scoped empty state (data exists but the current filters exclude it). */
const EMPTY_FILTER_TITLE: { en: string; ar: string } = { en: "No matches under these filters", ar: "لا نتائج مطابقة للتصنيفات" };
const EMPTY_FILTER_SUB: { en: string; ar: string } = { en: "Try a different status, category or search term.", ar: "جرّب حالة أو تصنيفًا أو مصطلح بحث مختلفًا." };
const CLEAR_FILTERS: { en: string; ar: string } = { en: "Clear filters", ar: "مسح التصنيفات" };
const FORM_BASICS: { en: string; ar: string } = { en: "Basics", ar: "الأساسيات" };
const FORM_STRUCTURE: { en: string; ar: string } = { en: "Structured details", ar: "تفاصيل منظَّمة" };
const FORM_VALUE: { en: string; ar: string } = { en: "Value & timing", ar: "القيمة والتوقيت" };
const FORM_LINKING: { en: string; ar: string } = { en: "Linking", ar: "الربط" };
const EDIT: { en: string; ar: string } = { en: "Edit", ar: "تحرير" };
const EDIT_TITLE: { en: string; ar: string } = { en: "Edit opportunity", ar: "تحرير الفرصة" };
const EDIT_SUB: { en: string; ar: string } = { en: "Adjust the details — changes apply to the live record.", ar: "عدّل التفاصيل — تُطبَّق التغييرات على السجل مباشرة." };
const CHANGES_SAVED: { en: string; ar: string } = { en: "Changes saved", ar: "تم حفظ التغييرات" };
const STATUS_UPDATED: { en: string; ar: string } = { en: "Status updated", ar: "تم تحديث الحالة" };
const PIPELINE_STATUS: { en: string; ar: string } = { en: "Pipeline status", ar: "حالة المسار" };
const PIPELINE_FLOW: { en: string; ar: string } = { en: "Open, then Matched, Negotiation, Won or Lost", ar: "مفتوحة، ثم مطابَقة، فتفاوض، ثم ناجحة أو خاسرة" };
const MATCH_REFRESH_HINT: { en: string; ar: string } = { en: "match suggestions refresh automatically", ar: "تتحدّث مقترحات المطابقة تلقائيًا" };
const SORT_ARIA: { en: string; ar: string } = { en: "Sort opportunities", ar: "ترتيب الفرص" };
const SORT_RECENT: { en: string; ar: string } = { en: "Recent", ar: "الأحدث" };
const SORT_BUDGET: { en: string; ar: string } = { en: "Budget", ar: "الميزانية" };
const SORT_PRIORITY: { en: string; ar: string } = { en: "Priority", ar: "الأولوية" };
const FILTER_STATUS_ARIA: { en: string; ar: string } = { en: "Filter by status", ar: "تصفية حسب الحالة" };

/** Category chip tone — token-based functional hues. */
const CATEGORY_TONES: Record<string, string> = {
  BUYER: "bg-primary/10 text-primary ring-primary/25",
  SELLER: "bg-emerald-600/10 text-emerald-700 dark:text-emerald-400 ring-emerald-600/25",
  INVESTOR: "bg-amber-500/10 text-amber-700 dark:text-amber-400 ring-amber-500/25",
  PARTNERSHIP: "bg-primary/8 text-primary ring-primary/25",
  INTERMEDIARY: "bg-muted text-muted-foreground ring-foreground/10",
  OTHER: "bg-muted text-muted-foreground ring-foreground/10",
};

/** Card accent bar tint per category (echoes CATEGORY_TONES). */
const CATEGORY_BAR: Record<string, string> = {
  BUYER: "bg-primary",
  SELLER: "bg-emerald-600",
  INVESTOR: "bg-amber-500",
  PARTNERSHIP: "bg-primary",
  INTERMEDIARY: "bg-muted-foreground/40",
  OTHER: "bg-muted-foreground/40",
};

/** Pipeline legend dot per status (mirrors shared statusDots). */
const STATUS_DOT: Record<string, string> = {
  OPEN: "bg-primary",
  MATCHED: "bg-emerald-600",
  NEGOTIATION: "bg-amber-500",
  WON: "bg-emerald-600",
  LOST: "bg-destructive",
};

/* ---------- Local building blocks ---------- */

/** updatedAt, newest first — the list's default order. */
function byUpdatedDesc(a: Opportunity, b: Opportunity): number {
  return (Date.parse(b.updatedAt) || 0) - (Date.parse(a.updatedAt) || 0);
}

function CategoryChip({ category, label }: { category: string; label: string }) {
  const tone = CATEGORY_TONES[category] ?? CATEGORY_TONES.OTHER;
  return (
    <span className={`inline-flex items-center rounded-full px-2 py-0.5 text-[10.5px] font-medium ring-1 ring-inset ${tone}`}>
      {label}
    </span>
  );
}

/** Hero money: CountUp spring over the exact amount, formatted like Money, mono + tabular. */
function MoneyHero({
  cents,
  currency,
  lang,
  className = "text-[15px]",
}: {
  cents: number;
  currency: string;
  lang: Lang;
  className?: string;
}) {
  return (
    <CountUp
      value={cents}
      locale={lang === "ar" ? "ar-SA" : "en-US"}
      format={(n) => formatMoney(Math.round(n), currency, lang === "ar" ? "ar" : "en")}
      className={`font-mono font-semibold tracking-tight text-foreground ${className}`}
    />
  );
}

/** Card-shaped shimmer skeleton matching the grid. */
function OppSkeleton() {
  return (
    <div role="status" aria-label="Loading" aria-busy="true" className="grid gap-3 sm:grid-cols-2">
      {Array.from({ length: 4 }).map((_, i) => (
        <div key={i} className=" rounded-xl bg-card p-4" style={{ opacity: 1 - i * 0.12 }}>
          <div className="flex items-center gap-2">
            <Shimmer className="h-5 w-20 rounded-full" />
            <Shimmer className="ms-auto h-5 w-14 rounded-full" />
          </div>
          <Shimmer className="mt-3 h-4 w-3/4 rounded-full" />
          <Shimmer className="mt-2 h-3 w-full rounded-full" />
          <Shimmer className="mt-1.5 h-3 w-2/3 rounded-full" />
          <div className="mt-4 flex items-center gap-2">
            <Shimmer className="size-6 rounded-full" />
            <Shimmer className="ms-auto h-5 w-16 rounded-full" />
          </div>
        </div>
      ))}
    </div>
  );
}

export function OpportunitiesView() {
  const { lang, user, focus, clearFocus, oppDraft, clearOppDraft } = useNexora();
  const t = makeT(lang);
  const { toast } = useToast();
  const [opps, setOpps] = React.useState<Opportunity[] | null>(null);
  const [error, setError] = React.useState<string | null>(null);
  const [loading, setLoading] = React.useState(true);
  const [q, setQ] = React.useState("");
  const [statusF, setStatusF] = React.useState("ALL");
  const [catF, setCatF] = React.useState("ALL");
  const [sort, setSort] = React.useState<OppSort>("RECENT");
  const [selected, setSelected] = React.useState<Opportunity | null>(null);
  const [detail, setDetail] = React.useState<{ evidence: EvidenceRow[]; tasks: TaskRow[] } | null>(null);
  const [detailError, setDetailError] = React.useState<string | null>(null);
  const [dialogOpen, setDialogOpen] = React.useState(false);
  const [editing, setEditing] = React.useState<Opportunity | null>(null);
  const [prefill, setPrefill] = React.useState<OpportunityDraft | null>(null);
  /** Monotonic token so a stale detail fetch can never paint the wrong sheet. */
  const detailReq = React.useRef(0);

  const load = React.useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const d = await api<{ opportunities: Opportunity[] }>("/api/opportunities");
      setOpps(d.opportunities);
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

  const openDetail = React.useCallback(async (o: Opportunity) => {
    const req = ++detailReq.current;
    setSelected(o);
    setDetail(null);
    setDetailError(null);
    try {
      const d = await api<{ evidence: EvidenceRow[]; tasks: TaskRow[] }>(`/api/opportunities/${o.id}`);
      if (detailReq.current !== req) return; // a newer open superseded this fetch
      setDetail({ evidence: d.evidence, tasks: d.tasks });
    } catch (e) {
      if (detailReq.current !== req) return;
      setDetailError(e instanceof Error ? e.message : String(e));
    }
  }, []);

  // Cross-view focus: Command Center (or search) can open THIS opportunity's sheet.
  // Unknown ids are consumed silently — a stale focus never lingers.
  React.useEffect(() => {
    if (!focus || focus.kind !== "opportunity" || loading) return;
    clearFocus();
    const opp = (opps ?? []).find((o) => o.id === focus.id);
    if (opp) void openDetail(opp);
  }, [focus, opps, loading, clearFocus, openDetail]);

  // Inbox bridge: an AI-extracted draft opens the create dialog prefilled.
  React.useEffect(() => {
    if (!oppDraft) return;
    setEditing(null);
    setPrefill(oppDraft);
    setDialogOpen(true);
    clearOppDraft();
  }, [oppDraft, clearOppDraft]);

  const share = async (o: Opportunity, shared: boolean) => {
    try {
      await api(`/api/opportunities/${o.id}/share`, { method: "POST", json: { visibility: shared ? "SHARED" : "PRIVATE" } });
      setOpps((prev) => prev?.map((x) => (x.id === o.id ? { ...x, visibility: shared ? "SHARED" : "PRIVATE" } : x)) ?? null);
      setSelected((s) => (s?.id === o.id ? { ...s, visibility: shared ? "SHARED" : "PRIVATE" } : s));
      toast({ title: shared ? t("shared") : t("private"), description: shared ? `${o.title} → ${t("partnerShort")}` : o.title });
    } catch (e) {
      toast({ title: t("errorTitle"), description: e instanceof Error ? e.message : String(e), variant: "destructive" });
    }
  };

  /** Owner pipeline transition — optimistic on list + sheet, reverted on failure. */
  const setStatus = async (o: Opportunity, status: string) => {
    const prev = o.status;
    if (status === prev) return;
    setOpps((list) => list?.map((x) => (x.id === o.id ? { ...x, status } : x)) ?? null);
    setSelected((s) => (s && s.id === o.id ? { ...s, status } : s));
    try {
      const d = await api<{ opportunity: Opportunity }>(`/api/opportunities/${o.id}`, { method: "PATCH", json: { status } });
      if (d.opportunity) {
        const saved = d.opportunity;
        setOpps((list) => list?.map((x) => (x.id === o.id ? { ...x, ...saved } : x)) ?? null);
        setSelected((s) => (s && s.id === o.id ? { ...s, ...saved } : s));
      }
      toast({ title: STATUS_UPDATED[lang], description: `${o.title} — ${statusLabels[status]?.[lang] ?? status}` });
    } catch (e) {
      setOpps((list) => list?.map((x) => (x.id === o.id ? { ...x, status: prev } : x)) ?? null);
      setSelected((s) => (s && s.id === o.id ? { ...s, status: prev } : s));
      toast({ title: t("errorTitle"), description: e instanceof Error ? e.message : String(e), variant: "destructive" });
    }
  };

  const visible = (opps ?? []).filter((o) => {
    if (statusF !== "ALL" && o.status !== statusF) return false;
    if (catF !== "ALL" && o.category !== catF) return false;
    if (q.trim()) {
      const hay = `${o.title} ${o.description ?? ""} ${o.location ?? ""}`.toLowerCase();
      if (!hay.includes(q.trim().toLowerCase())) return false;
    }
    return true;
  });

  /* Result-count line: totals only when every budget shares one currency (never fabricated). */
  const budgeted = visible.filter((o) => o.budgetCents != null);
  const currencies = Array.from(new Set(budgeted.map((o) => o.currency)));
  const singleCurrency = currencies.length === 1 ? currencies[0] : null;
  const totalCents = singleCurrency ? budgeted.reduce((sum, o) => sum + (o.budgetCents ?? 0), 0) : null;

  /* Client-side sort — Recent (updatedAt desc) · Budget (desc, nulls last) · Priority (ladder then recency). */
  const sorted =
    sort === "BUDGET"
      ? [...visible].sort((a, b) => (b.budgetCents ?? -1) - (a.budgetCents ?? -1) || byUpdatedDesc(a, b))
      : sort === "PRIORITY"
        ? [...visible].sort((a, b) => (PRIORITY_RANK[a.priority] ?? 9) - (PRIORITY_RANK[b.priority] ?? 9) || byUpdatedDesc(a, b))
        : [...visible].sort(byUpdatedDesc);

  const selectedIsOwner = !!user && !!selected && (selected.ownerId === user.id || selected.owner?.id === user.id);

  const openCreate = () => {
    setEditing(null);
    setPrefill(null);
    setDialogOpen(true);
  };
  const handleDialog = (v: boolean) => {
    setDialogOpen(v);
    if (!v) {
      setEditing(null);
      setPrefill(null);
    }
  };

  return (
    <div className="mx-auto w-full max-w-[1600px] p-4 md:p-6">
      <ViewHeader
        eyebrow={EYEBROW[lang]}
        title={t("opportunities")}
        sub={t("opportunitiesSub")}
        action={
          <Button size="sm" className="press h-8 gap-1.5 text-[12.5px]" onClick={openCreate}>
            <Plus className="h-3.5 w-3.5" aria-hidden /> {t("newOpportunity")}
          </Button>
        }
      />

      {/* Toolbar */}
      <div className="mt-4 flex flex-wrap items-center gap-2">
        <div className="relative min-w-[200px] flex-1">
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
        <Select value={statusF} onValueChange={setStatusF}>
          <SelectTrigger className="h-9 w-[130px] text-[12.5px]" aria-label={t("status")}><SelectValue /></SelectTrigger>
          <SelectContent>
            <SelectItem value="ALL">{t("allStatuses")}</SelectItem>
            {STATUSES.map((s) => <SelectItem key={s} value={s}>{statusLabels[s]?.[lang] ?? s}</SelectItem>)}
          </SelectContent>
        </Select>
        <Select value={catF} onValueChange={setCatF}>
          <SelectTrigger className="h-9 w-[140px] text-[12.5px]" aria-label={t("category")}><SelectValue /></SelectTrigger>
          <SelectContent>
            <SelectItem value="ALL">{t("allCategories")}</SelectItem>
            {CATEGORIES.map((c) => <SelectItem key={c} value={c}>{t(c.toLowerCase() as never)}</SelectItem>)}
          </SelectContent>
        </Select>
        <Segmented
          value={sort}
          onChange={setSort}
          ariaLabel={SORT_ARIA[lang]}
          options={[
            { value: "RECENT", label: SORT_RECENT[lang], icon: History },
            { value: "BUDGET", label: SORT_BUDGET[lang], icon: Banknote },
            { value: "PRIORITY", label: SORT_PRIORITY[lang], icon: Flag },
          ]}
        />
      </div>

      {/* Pipeline pulse — count, single-currency total and a status legend, all from visible data */}
      {!loading && !error && visible.length > 0 && (
        <Reveal y={8} className="mt-4 flex flex-wrap items-center gap-x-5 gap-y-2">
          <p className="flex items-baseline gap-1.5">
            <span className="tnum text-[22px] font-semibold leading-none tracking-tight">{visible.length}</span>
            <span className="text-[12px] text-muted-foreground">
              {visible.length === 1 ? RESULT_UNIT_ONE[lang] : RESULT_UNIT_MANY[lang]}
            </span>
          </p>
          {singleCurrency && totalCents != null && (
            <p className="flex items-baseline gap-1.5">
              <span className="text-[10.5px] font-medium uppercase tracking-[0.08em] text-muted-foreground">
                {TOTAL_VALUE_LABEL[lang]}
              </span>
              <MoneyHero cents={totalCents} currency={singleCurrency} lang={lang} className="text-[15px]" />
            </p>
          )}
          <span className="ms-auto flex flex-wrap items-center gap-x-2 gap-y-1">
            {["OPEN", "MATCHED", "NEGOTIATION", "WON", "LOST"].map((s) => {
              const n = visible.filter((o) => o.status === s).length;
              if (n === 0) return null;
              const active = statusF === s;
              return (
                <button
                  key={s}
                  type="button"
                  onClick={() => setStatusF(active ? "ALL" : s)}
                  aria-pressed={active}
                  aria-label={`${FILTER_STATUS_ARIA[lang]}: ${statusLabels[s]?.[lang] ?? s}`}
                  className={`press inline-flex items-center gap-1.5 rounded-full px-2 py-0.5 text-[11px] transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/50 ${
                    active
                      ? "bg-primary/10 text-primary ring-1 ring-inset ring-primary/25"
                      : "text-muted-foreground hover:bg-muted hover:text-foreground"
                  }`}
                >
                  <span aria-hidden className={`size-1.5 rounded-full ring-2 ring-current/15 ${STATUS_DOT[s]}`} />
                  <span className={`tnum font-medium ${active ? "text-primary" : "text-foreground/80"}`}>{n}</span>
                  {statusLabels[s]?.[lang] ?? s}
                </button>
              );
            })}
          </span>
        </Reveal>
      )}

      <div className="mt-3">
        {error && <ErrorState message={error} onRetry={load} retryLabel={t("retry")} />}
        {loading && <OppSkeleton />}
        {!loading && !error && visible.length === 0 && (
          (opps?.length ?? 0) > 0 ? (
            <div className="animate-scale-in flex flex-col items-center rounded-xl border border-dashed border-border bg-card/60 px-6 py-10 text-center">
              <span aria-hidden className="mb-3 grid size-11 place-items-center rounded-full bg-muted/60 ring-1 ring-inset ring-border/60">
                <Search className="size-4 text-muted-foreground" />
              </span>
              <p className="text-[14px] font-medium">{EMPTY_FILTER_TITLE[lang]}</p>
              <p className="mt-1 max-w-sm text-[12.5px] leading-relaxed text-muted-foreground">{EMPTY_FILTER_SUB[lang]}</p>
              <Button
                size="sm"
                variant="outline"
                className="press mt-4"
                onClick={() => { setQ(""); setStatusF("ALL"); setCatF("ALL"); }}
              >
                {CLEAR_FILTERS[lang]}
              </Button>
            </div>
          ) : (
            <EmptyState
              icon={Target}
              title={t("emptyTitle")}
              sub={t("emptyOpportunities")}
              action={<Button size="sm" variant="outline" className="press" onClick={openCreate}><Plus className="h-3.5 w-3.5" aria-hidden /> {t("newOpportunity")}</Button>}
            />
          )
        )}
        {!loading && !error && visible.length > 0 && (
          <Stagger as="div" step={0.06} className="grid gap-3 sm:grid-cols-2">
            {sorted.map((o) => (
              <StaggerItem key={o.id} className="h-full">
                <button
                  onClick={() => openDetail(o)}
                  aria-label={o.title}
                  className="group relative flex h-full w-full flex-col rounded-xl border border-border bg-card p-4 text-start transition-colors hover:bg-accent/50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/50"
                >
                  {/* Category accent — always-on rhythm, blooms on hover */}
                  <span
                    aria-hidden
                    className={`absolute inset-y-3 start-0 w-[3px] rounded-full transition-opacity duration-200 group-hover:opacity-100 opacity-25 ${
 CATEGORY_BAR[o.category] ?? CATEGORY_BAR.OTHER
 }`}
                  />
                  <div className="flex items-center gap-1.5">
                    <CategoryChip category={o.category} label={t(o.category.toLowerCase() as never)} />
                    <span className="ms-auto flex items-center gap-1.5">
                      <VisibilityBadge visibility={o.visibility} label={t(o.visibility === "PRIVATE" ? "private" : "shared")} />
                      <PriorityBadge priority={o.priority} />
                    </span>
                  </div>
                  <h3 className="mt-2.5 line-clamp-2 text-[14.5px] font-semibold leading-snug tracking-tight">{o.title}</h3>
                  {o.description && (
                    <p className="mt-1 line-clamp-2 text-[12.5px] leading-relaxed text-muted-foreground">{o.description}</p>
                  )}
                  {/* Money-forward anchor — the budget is the card's hero */}
                  {o.budgetCents != null && o.budgetCents > 0 && (
                    <div className="mt-3 flex items-baseline justify-between gap-2">
                      <MoneyHero cents={o.budgetCents} currency={o.currency} lang={lang} className="text-[20px]" />
                      {o.timeline && (
                        <span className="inline-flex shrink-0 items-center gap-1 text-[11px] text-muted-foreground">
                          <CalendarClock className="size-3" aria-hidden /> {o.timeline}
                        </span>
                      )}
                    </div>
                  )}
                  <div className="mt-3 flex flex-wrap items-center gap-x-3 gap-y-1 text-[11.5px] text-muted-foreground">
                    {o.location && (
                      <span className="inline-flex items-center gap-1">
                        <MapPin className="size-3" aria-hidden /> {o.location}
                      </span>
                    )}
                    {o.budgetCents == null && o.timeline && (
                      <span className="inline-flex items-center gap-1">
                        <CalendarClock className="size-3" aria-hidden /> {o.timeline}
                      </span>
                    )}
                    {o.contact && (
                      <span className="inline-flex items-center gap-1">
                        <User className="size-3" aria-hidden /> {o.contact.name}
                      </span>
                    )}
                  </div>
                  <div className="mt-auto pt-3">
                    <div className="hairline" />
                    <div className="mt-2.5 flex items-center gap-2">
                      {o.owner && (
                        <>
                          {/* Owner + linked contact as an overlapping avatar cluster */}
                          <span className="flex shrink-0 -space-x-1.5 rtl:space-x-reverse">
                            <UserAvatar name={o.owner.name} hue={o.owner.hue} size={22} />
                            {o.contact && <UserAvatar name={o.contact.name} hue={hueFromString(o.contact.name)} size={22} />}
                          </span>
                          <span className="truncate text-[11.5px] text-muted-foreground">{o.owner.name}</span>
                        </>
                      )}
                      <span className="ms-auto flex items-center gap-1.5">
                        <StatusBadge status={o.status} />
                        <ArrowUpRight
                          className="size-4 shrink-0 -translate-x-0.5 translate-y-0.5 text-muted-foreground opacity-0 transition-all rtl:-scale-x-100 group-hover:translate-x-0 group-hover:translate-y-0 group-hover:opacity-100"
                          aria-hidden
                        />
                      </span>
                    </div>
                  </div>
                </button>
              </StaggerItem>
            ))}
          </Stagger>
        )}
      </div>

      {/* Detail sheet */}
      <Sheet open={!!selected} onOpenChange={(open) => !open && setSelected(null)}>
        <SheetContent className="w-full overflow-y-auto p-0 nexora-scroll sm:max-w-lg" side={lang === "ar" ? "left" : "right"}>
          {selected && (
            <div className="p-5">
              <SheetHeader className="space-y-2.5 p-0">
                <div className="flex items-center gap-1.5 flex-wrap">
                  <CategoryChip category={selected.category} label={t(selected.category.toLowerCase() as never)} />
                  <PriorityBadge priority={selected.priority} />
                  <StatusBadge status={selected.status} />
                  <span className="ms-auto flex items-center gap-1.5">
                    {selectedIsOwner && (
                      <Button
                        size="sm"
                        variant="outline"
                        className="press h-7 gap-1.5 px-2.5 text-[12px]"
                        onClick={() => { setPrefill(null); setEditing(selected); setDialogOpen(true); }}
                      >
                        <Pencil className="size-3" aria-hidden /> {EDIT[lang]}
                      </Button>
                    )}
                    <VisibilityBadge visibility={selected.visibility} label={t(selected.visibility === "PRIVATE" ? "private" : "shared")} />
                  </span>
                </div>
                <SheetTitle className=" text-[17.5px] leading-snug tracking-tight">{selected.title}</SheetTitle>
                {selected.owner && (
                  <div className="flex items-center gap-2">
                    <UserAvatar name={selected.owner.name} hue={selected.owner.hue} size={24} />
                    <span className="text-[12px] text-muted-foreground">{t("owner")}: {selected.owner.name}</span>
                  </div>
                )}
              </SheetHeader>

              {selected.budgetCents != null && selected.budgetCents > 0 && (
                <div className="mt-4 rounded-xl border border-border bg-muted/40 px-4 py-3.5">
                  <p className="text-[11px] font-medium uppercase tracking-[0.08em] text-muted-foreground">{t("budget")}</p>
                  <p className="mt-1">
                    <MoneyHero cents={selected.budgetCents} currency={selected.currency} lang={lang} className="text-[22px]" />
                  </p>
                </div>
              )}

              <div className="mt-4 grid grid-cols-2 gap-x-4 gap-y-3">
                <KV label={t("location")}>{selected.location ?? "—"}</KV>
                <KV label={t("timeline")}>{selected.timeline ?? "—"}</KV>
                <KV label={t("source")} className="col-span-2">{selected.source ?? "—"}</KV>
              </div>

              {selected.description && (
                <div className="mt-4">
                  <KV label={t("description")}>
                    <p className="text-[13px] leading-relaxed text-foreground/90">{selected.description}</p>
                  </KV>
                </div>
              )}

              {(selected.requirements || selected.offer) && <div className="hairline my-4" />}

              <div className="space-y-4">
                {selected.requirements && (
                  <KV label={t("requirements")}>
                    <p className="whitespace-pre-line text-[13px] leading-relaxed text-foreground/90">{selected.requirements}</p>
                  </KV>
                )}
                {selected.requirements && selected.offer && <div className="hairline" />}
                {selected.offer && (
                  <KV label={t("offer")}>
                    <p className="whitespace-pre-line text-[13px] leading-relaxed text-foreground/90">{selected.offer}</p>
                  </KV>
                )}
              </div>

              {selectedIsOwner && (
                <div className="mt-4 flex items-center justify-between gap-3 rounded-xl border border-border p-3">
                  <div className="min-w-0">
                    <p className="text-[13px] font-medium">{PIPELINE_STATUS[lang]}</p>
                    <p className="text-[11.5px] text-muted-foreground">{PIPELINE_FLOW[lang]}</p>
                  </div>
                  <Select value={selected.status} onValueChange={(v) => setStatus(selected, v)}>
                    <SelectTrigger className="h-8 w-[150px] shrink-0 text-[12.5px]" aria-label={t("status")}>
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      {(OWNER_STATUSES as readonly string[]).includes(selected.status)
                        ? OWNER_STATUSES.map((s) => <SelectItem key={s} value={s}>{statusLabels[s]?.[lang] ?? s}</SelectItem>)
                        : [selected.status, ...OWNER_STATUSES].map((s) => <SelectItem key={s} value={s}>{statusLabels[s]?.[lang] ?? s}</SelectItem>)}
                    </SelectContent>
                  </Select>
                </div>
              )}

              {selectedIsOwner && (
                <div className="mt-4 flex items-center justify-between rounded-xl border border-border p-3">
                  <div>
                    <p className="text-[13px] font-medium">{t("shareWithPartner")}</p>
                    <p className="text-[11.5px] text-muted-foreground">{selected.visibility === "SHARED" ? t("partnerSeesToo") : t("onlyYouSee")}</p>
                  </div>
                  <Switch
                    checked={selected.visibility === "SHARED"}
                    onCheckedChange={(v) => share(selected, v)}
                    aria-label={t("shareWithPartner")}
                  />
                </div>
              )}

              {!detail && !detailError && (
                <p className="mt-5 flex items-center gap-2 text-[12.5px] text-muted-foreground" role="status">
                  <InlineSpinner className="h-3.5 w-3.5" /> {t("loading")}
                </p>
              )}

              {detailError && (
                <div className="mt-5">
                  <ErrorState
                    title={t("errorTitle")}
                    message={detailError}
                    retryLabel={t("retry")}
                    onRetry={() => { if (selected) void openDetail(selected); }}
                  />
                </div>
              )}

              {detail && detail.evidence.length > 0 && (
                <div className="mt-5">
                  <p className="mb-2 text-[11px] font-medium uppercase tracking-[0.08em] text-muted-foreground">{t("evidenceNotes")}</p>
                  <div className="space-y-2">
                    {detail.evidence.map((ev) => (
                      <div
                        key={ev.id}
                        className={`rounded-xl border border-border p-3 ${
 ev.origin === "AI_EXTRACTED" ? "border-s-2 border-s-primary/50" : "border-s-2 border-s-foreground/15"
                        }`}
                      >
                        <div className="mb-1 flex items-center gap-1.5 flex-wrap">
                          <OriginBadge origin={ev.origin} label={ev.origin === "AI_EXTRACTED" ? t("aiExtracted") : t("userProvided")} />
                          <StatusBadge status={ev.status} />
                          {ev.confidence != null && <span className="tnum text-[10.5px] text-muted-foreground">{t("confidenceShort")} {ev.confidence}%</span>}
                        </div>
                        <p className="text-[12.5px] leading-relaxed text-foreground/90 line-clamp-3">{ev.content.slice(0, 200)}</p>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {detail && detail.tasks.length > 0 && (
                <div className="mt-5">
                  <p className="mb-2 text-[11px] font-medium uppercase tracking-[0.08em] text-muted-foreground">{t("followUps")}</p>
                  <div className="space-y-1.5">
                    {detail.tasks.map((tk) => (
                      <div key={tk.id} className="flex items-center gap-2 rounded-xl border border-border px-3 py-2 text-[12.5px]">
                        <ShieldCheck className="h-3.5 w-3.5 shrink-0 text-muted-foreground" aria-hidden />
                        <span className="min-w-0 flex-1 truncate">{tk.title}</span>
                        <StatusBadge status={tk.status} />
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>
          )}
        </SheetContent>
      </Sheet>

      <OpportunityFormDialog
        open={dialogOpen}
        onOpenChange={handleDialog}
        editing={editing}
        prefill={prefill}
        onCreated={load}
        onUpdated={(o) => {
          setOpps((prev) => prev?.map((x) => (x.id === o.id ? { ...x, ...o } : x)) ?? null);
          setSelected((s) => (s && s.id === o.id ? { ...s, ...o } : s));
        }}
      />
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

function OpportunityFormDialog({
  open,
  onOpenChange,
  editing,
  prefill,
  onCreated,
  onUpdated,
}: {
  open: boolean;
  onOpenChange: (v: boolean) => void;
  /** Non-null → edit mode: prefills from this record and PATCHes on save. */
  editing: Opportunity | null;
  /** One-shot create prefill (Inbox AI-extracted draft). */
  prefill: OpportunityDraft | null;
  onCreated: () => void;
  onUpdated: (o: Opportunity) => void;
}) {
  const { lang } = useNexora();
  const t = makeT(lang);
  const { toast } = useToast();
  const [saving, setSaving] = React.useState(false);
  const [titleError, setTitleError] = React.useState(false);
  const [form, setForm] = React.useState(BLANK_FORM);
  const [contacts, setContacts] = React.useState<Person[]>([]);

  // Every open starts from a known state: edit prefill, draft prefill, or blank.
  React.useEffect(() => {
    if (!open) return;
    setTitleError(false);
    if (editing) {
      setForm({
        title: editing.title,
        category: (CATEGORIES as readonly string[]).includes(editing.category) ? editing.category : "BUYER",
        description: editing.description ?? "",
        requirements: editing.requirements ?? "",
        offer: editing.offer ?? "",
        budget: editing.budgetCents != null ? String(editing.budgetCents / 100) : "",
        currency: editing.currency || "SAR",
        location: editing.location ?? "",
        timeline: editing.timeline ?? "",
        priority: (PRIORITIES as readonly string[]).includes(editing.priority) ? editing.priority : "MEDIUM",
        visibility: editing.visibility === "SHARED" ? "SHARED" : "PRIVATE",
        contactId: editing.contactId ?? "",
      });
    } else if (prefill) {
      setForm({
        ...BLANK_FORM,
        title: prefill.title ?? "",
        category: prefill.category != null && (CATEGORIES as readonly string[]).includes(prefill.category) ? prefill.category : "BUYER",
        description: prefill.description ?? "",
        requirements: prefill.requirements ?? "",
        offer: prefill.offer ?? "",
        budget: prefill.budget ?? "",
        currency: prefill.currency != null && (CURRENCIES as readonly string[]).includes(prefill.currency) ? prefill.currency : "SAR",
        location: prefill.location ?? "",
        timeline: prefill.timeline ?? "",
      });
    } else {
      setForm(BLANK_FORM);
    }
    api<{ contacts: Person[] }>("/api/contacts").then((d) => setContacts(d.contacts)).catch(() => {});
  }, [open, editing, prefill]);

  const set = (k: keyof typeof form) => (v: string) => setForm((f) => ({ ...f, [k]: v }));

  // A record created elsewhere may carry a currency outside the standard set — keep it selectable.
  const currencyOptions = (CURRENCIES as readonly string[]).includes(form.currency)
    ? [...CURRENCIES]
    : [form.currency, ...CURRENCIES];

  const submit = async () => {
    if (!form.title.trim()) {
      setTitleError(true); // inline hint only — one feedback channel, no duplicate toast
      return;
    }
    setSaving(true);
    try {
      const payload = { ...form, budget: form.budget || null, contactId: form.contactId || null };
      if (editing) {
        const d = await api<{ opportunity: Opportunity }>(`/api/opportunities/${editing.id}`, { method: "PATCH", json: payload });
        toast({ title: CHANGES_SAVED[lang], description: form.title });
        onOpenChange(false);
        onUpdated(d.opportunity ?? editing);
      } else {
        await api("/api/opportunities", { method: "POST", json: payload });
        toast({ title: t("newOpportunity"), description: `${form.title} — ${MATCH_REFRESH_HINT[lang]}` });
        onOpenChange(false);
        setForm(BLANK_FORM); // full reset — nothing leaks into the next capture
        onCreated();
      }
    } catch (e) {
      toast({ title: t("errorTitle"), description: e instanceof Error ? e.message : String(e), variant: "destructive" });
    } finally {
      setSaving(false);
    }
  };

  const fieldGlow = "focus-visible:border-primary/45 focus-visible:ring-primary/20";

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[90vh] overflow-y-auto nexora-scroll sm:max-w-lg">
        <DialogHeader>
          <DialogTitle className="text-[15px] tracking-tight">{editing ? EDIT_TITLE[lang] : t("newOpportunity")}</DialogTitle>
          <DialogDescription className="text-[12.5px]">{editing ? EDIT_SUB[lang] : t("captureNote")}</DialogDescription>
        </DialogHeader>
        <div className="space-y-5">
          <FormSection eyebrow={FORM_BASICS[lang]}>
            <div className="space-y-1.5">
              <Label className="text-[12px]">{t("name")} *</Label>
              <Input
                value={form.title}
                onChange={(e) => { setTitleError(false); set("title")(e.target.value); }}
                className={`h-9 text-[13px] ${fieldGlow}`}
                aria-invalid={titleError || undefined}
                placeholder={t("oppTitlePlaceholder")}
              />
              {titleError && <p className="text-[11.5px] text-destructive">{t("titleRequired")}</p>}
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <Label className="text-[12px]">{t("category")}</Label>
                <Select value={form.category} onValueChange={set("category")}>
                  <SelectTrigger className="h-9 text-[13px]"><SelectValue /></SelectTrigger>
                  <SelectContent>{CATEGORIES.map((c) => <SelectItem key={c} value={c}>{t(c.toLowerCase() as never)}</SelectItem>)}</SelectContent>
                </Select>
              </div>
              <div className="space-y-1.5">
                <Label className="text-[12px]">{t("priority")}</Label>
                <Select value={form.priority} onValueChange={set("priority")}>
                  <SelectTrigger className="h-9 text-[13px]"><SelectValue /></SelectTrigger>
                  <SelectContent>{PRIORITIES.map((p) => <SelectItem key={p} value={p}>{priorityLabels[p]?.[lang] ?? p}</SelectItem>)}</SelectContent>
                </Select>
              </div>
            </div>
            <div className="space-y-1.5">
              <Label className="text-[12px]">{t("description")}</Label>
              <Textarea value={form.description} onChange={(e) => set("description")(e.target.value)} rows={2} className={`text-[13px] ${fieldGlow}`} />
            </div>
          </FormSection>

          <FormSection eyebrow={FORM_STRUCTURE[lang]}>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div className="space-y-1.5">
                <Label className="text-[12px]">{t("requirements")}</Label>
                <Textarea value={form.requirements} onChange={(e) => set("requirements")(e.target.value)} rows={2} className={`text-[13px] ${fieldGlow}`} placeholder={t("requirementsPlaceholder")} />
              </div>
              <div className="space-y-1.5">
                <Label className="text-[12px]">{t("offer")}</Label>
                <Textarea value={form.offer} onChange={(e) => set("offer")(e.target.value)} rows={2} className={`text-[13px] ${fieldGlow}`} placeholder={t("offerPlaceholder")} />
              </div>
            </div>
          </FormSection>

          <FormSection eyebrow={FORM_VALUE[lang]}>
            <div className="grid grid-cols-3 gap-3">
              <div className="space-y-1.5">
                <Label className="text-[12px]">{t("budget")}</Label>
                <Input type="number" min="0" value={form.budget} onChange={(e) => set("budget")(e.target.value)} className={`h-9 tnum text-[13px] ${fieldGlow}`} aria-label={t("budget")} placeholder="0" />
              </div>
              <div className="space-y-1.5">
                <Label className="text-[12px]">{t("currency")}</Label>
                <Select value={form.currency} onValueChange={set("currency")}>
                  <SelectTrigger className="h-9 text-[13px]"><SelectValue /></SelectTrigger>
                  <SelectContent>{currencyOptions.map((c) => <SelectItem key={c} value={c}>{c}</SelectItem>)}</SelectContent>
                </Select>
              </div>
              <div className="space-y-1.5">
                <Label className="text-[12px]">{t("location")}</Label>
                <Input value={form.location} onChange={(e) => set("location")(e.target.value)} className={`h-9 text-[13px] ${fieldGlow}`} aria-label={t("location")} placeholder="Riyadh" />
              </div>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <Label className="text-[12px]">{t("timeline")}</Label>
                <Input value={form.timeline} onChange={(e) => set("timeline")(e.target.value)} className={`h-9 text-[13px] ${fieldGlow}`} placeholder={t("timelinePlaceholder")} />
              </div>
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
            </div>
          </FormSection>

          <FormSection eyebrow={FORM_LINKING[lang]}>
            <div className="space-y-1.5">
              <Label className="text-[12px]">{t("relatedPerson")}</Label>
              <Select value={form.contactId || "none"} onValueChange={(v) => set("contactId")(v === "none" ? "" : v)}>
                <SelectTrigger className="h-9 text-[13px]"><SelectValue /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="none">—</SelectItem>
                  {contacts.map((c) => <SelectItem key={c.id} value={c.id}>{c.name}</SelectItem>)}
                </SelectContent>
              </Select>
            </div>
          </FormSection>

          <div className="flex justify-end gap-2 pt-1">
            <Button variant="ghost" size="sm" className="press" onClick={() => onOpenChange(false)}>{t("cancel")}</Button>
            <Button size="sm" className="press gap-1.5" onClick={submit} disabled={saving}>
              {saving ? <><InlineSpinner className="h-3.5 w-3.5" /> {t("loading")}</> : editing ? t("save") : t("create")}
            </Button>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}
