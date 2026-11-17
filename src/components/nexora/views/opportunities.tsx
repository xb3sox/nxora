"use client";

import * as React from "react";
import { useNexora } from "@/lib/store";
import { makeT, type Lang } from "@/lib/i18n";
import { api, type Opportunity, type EvidenceRow, type TaskRow, type Person } from "@/lib/api-client";
import { formatMoney } from "@/lib/money";
import { Stagger, StaggerItem, Shimmer, CountUp } from "../motion-primitives";
import {
  StatusBadge,
  PriorityBadge,
  VisibilityBadge,
  OriginBadge,
  ErrorState,
  EmptyState,
  SectionTitle,
  Money,
  KV,
  UserAvatar,
  InlineSpinner,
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
  CalendarClock,
  MapPin,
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

/* ---------- View-local bilingual strings ---------- */
const EYEBROW: { en: string; ar: string } = { en: "Deal flow", ar: "تدفّق الفرص" };
const RESULT_UNIT_ONE: { en: string; ar: string } = { en: "opportunity", ar: "فرصة" };
const RESULT_UNIT_MANY: { en: string; ar: string } = { en: "opportunities", ar: "فرصة" };
const TOTAL_VALUE_LABEL: { en: string; ar: string } = { en: "total value", ar: "إجمالي القيمة" };
const CLEAR_SEARCH_ARIA: { en: string; ar: string } = { en: "Clear search", ar: "مسح البحث" };
const FORM_BASICS: { en: string; ar: string } = { en: "Basics", ar: "الأساسيات" };
const FORM_STRUCTURE: { en: string; ar: string } = { en: "Structured details", ar: "تفاصيل منظَّمة" };
const FORM_VALUE: { en: string; ar: string } = { en: "Value & timing", ar: "القيمة والتوقيت" };
const FORM_LINKING: { en: string; ar: string } = { en: "Linking", ar: "الربط" };

/** Category chip tone — brand hues, violet reserved for AI contexts. */
const CATEGORY_TONES: Record<string, string> = {
  BUYER: "bg-blue/10 text-blue ring-blue/25",
  SELLER: "bg-teal/10 text-teal-strong ring-teal/25",
  INVESTOR: "bg-amber/10 text-amber-strong ring-amber/25",
  PARTNERSHIP: "bg-primary/8 text-primary ring-primary/25",
  INTERMEDIARY: "bg-muted text-muted-foreground ring-foreground/10",
  OTHER: "bg-muted text-muted-foreground ring-foreground/10",
};

/* ---------- Local building blocks ---------- */

function CategoryChip({ category, label }: { category: string; label: string }) {
  const tone = CATEGORY_TONES[category] ?? CATEGORY_TONES.OTHER;
  return (
    <span className={`inline-flex items-center rounded-full px-2 py-0.5 text-[10.5px] font-medium ring-1 ring-inset ${tone}`}>
      {label}
    </span>
  );
}

/** Hero money: CountUp spring over the exact amount, formatted like Money, mono + tabular. */
function MoneyHero({ cents, currency, lang }: { cents: number; currency: string; lang: Lang }) {
  return (
    <CountUp
      value={cents}
      locale={lang === "ar" ? "ar-SA" : "en-US"}
      format={(n) => formatMoney(Math.round(n), currency, lang === "ar" ? "ar" : "en")}
      className="font-mono text-[15px] font-semibold tracking-tight text-foreground"
    />
  );
}

/** Card-shaped shimmer skeleton matching the grid. */
function OppSkeleton() {
  return (
    <div role="status" aria-label="Loading" aria-busy="true" className="grid gap-3 sm:grid-cols-2">
      {Array.from({ length: 4 }).map((_, i) => (
        <div key={i} className="surface-card rounded-xl bg-card p-4" style={{ opacity: 1 - i * 0.12 }}>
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
  const { lang, user } = useNexora();
  const t = makeT(lang);
  const { toast } = useToast();
  const [opps, setOpps] = React.useState<Opportunity[] | null>(null);
  const [error, setError] = React.useState<string | null>(null);
  const [loading, setLoading] = React.useState(true);
  const [q, setQ] = React.useState("");
  const [statusF, setStatusF] = React.useState("ALL");
  const [catF, setCatF] = React.useState("ALL");
  const [selected, setSelected] = React.useState<Opportunity | null>(null);
  const [detail, setDetail] = React.useState<{ evidence: EvidenceRow[]; tasks: TaskRow[] } | null>(null);
  const [dialogOpen, setDialogOpen] = React.useState(false);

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

  const openDetail = async (o: Opportunity) => {
    setSelected(o);
    setDetail(null);
    try {
      const d = await api<{ evidence: EvidenceRow[]; tasks: TaskRow[] }>(`/api/opportunities/${o.id}`);
      setDetail({ evidence: d.evidence, tasks: d.tasks });
    } catch {
      /* detail loads best-effort */
    }
  };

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

  return (
    <div className="p-4 md:p-6 max-w-[900px]">
      <SectionTitle
        eyebrow={EYEBROW[lang]}
        title={t("opportunities")}
        sub={t("opportunitiesSub")}
        action={
          <Button size="sm" className="press h-8 gap-1.5 text-[12.5px]" onClick={() => setDialogOpen(true)}>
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
      </div>

      {/* Result-count line — computed from visible data only */}
      {!loading && !error && visible.length > 0 && (
        <p className="mt-3 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[12px] text-muted-foreground">
          <span>
            <span className="tnum font-semibold text-foreground">{visible.length}</span>{" "}
            {visible.length === 1 ? RESULT_UNIT_ONE[lang] : RESULT_UNIT_MANY[lang]}
          </span>
          {singleCurrency && totalCents != null && (
            <>
              <span aria-hidden className="text-border">·</span>
              <span className="inline-flex items-center gap-1">
                {TOTAL_VALUE_LABEL[lang]}: <Money cents={totalCents} currency={singleCurrency} />
              </span>
            </>
          )}
        </p>
      )}

      <div className="mt-3">
        {error && <ErrorState message={error} onRetry={load} retryLabel={t("retry")} />}
        {loading && <OppSkeleton />}
        {!loading && !error && visible.length === 0 && (
          <EmptyState
            icon={Target}
            title={t("emptyTitle")}
            sub={t("emptyOpportunities")}
            action={<Button size="sm" variant="outline" className="press" onClick={() => setDialogOpen(true)}><Plus className="h-3.5 w-3.5" aria-hidden /> {t("newOpportunity")}</Button>}
          />
        )}
        {!loading && !error && visible.length > 0 && (
          <Stagger as="div" className="grid gap-3 sm:grid-cols-2">
            {visible.map((o) => (
              <StaggerItem key={o.id} className="h-full">
                <button
                  onClick={() => openDetail(o)}
                  aria-label={o.title}
                  className="group surface-card surface-card-hover flex h-full w-full flex-col rounded-xl bg-card p-4 text-start transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/50"
                >
                  <div className="flex items-center gap-1.5">
                    <CategoryChip category={o.category} label={t(o.category.toLowerCase() as never)} />
                    <span className="ms-auto flex items-center gap-1.5">
                      <VisibilityBadge visibility={o.visibility} label={t(o.visibility === "PRIVATE" ? "private" : "shared")} />
                      <PriorityBadge priority={o.priority} />
                    </span>
                  </div>
                  <h3 className="mt-2 line-clamp-2 text-[14px] font-semibold leading-snug tracking-display">{o.title}</h3>
                  {o.description && (
                    <p className="mt-1 line-clamp-2 text-[12.5px] leading-relaxed text-muted-foreground">{o.description}</p>
                  )}
                  {o.budgetCents != null && o.budgetCents > 0 && (
                    <p className="mt-2.5 flex items-baseline">
                      <MoneyHero cents={o.budgetCents} currency={o.currency} lang={lang} />
                    </p>
                  )}
                  <div className="mt-3 flex flex-wrap items-center gap-x-3 gap-y-1 text-[11.5px] text-muted-foreground">
                    {o.location && (
                      <span className="inline-flex items-center gap-1">
                        <MapPin className="size-3" aria-hidden /> {o.location}
                      </span>
                    )}
                    {o.timeline && (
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
                          <UserAvatar name={o.owner.name} hue={o.owner.hue} size={22} />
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
                  <span className="ms-auto">
                    <VisibilityBadge visibility={selected.visibility} label={t(selected.visibility === "PRIVATE" ? "private" : "shared")} />
                  </span>
                </div>
                <SheetTitle className="text-[16.5px] leading-snug tracking-display">{selected.title}</SheetTitle>
                {selected.owner && (
                  <div className="flex items-center gap-2">
                    <UserAvatar name={selected.owner.name} hue={selected.owner.hue} size={24} />
                    <span className="text-[12px] text-muted-foreground">{t("owner")}: {selected.owner.name}</span>
                  </div>
                )}
              </SheetHeader>

              {selected.budgetCents != null && selected.budgetCents > 0 && (
                <div className="mt-4 rounded-xl border border-border bg-muted/40 px-4 py-3">
                  <p className="text-[11px] font-medium uppercase tracking-[0.08em] text-muted-foreground">{t("budget")}</p>
                  <p className="mt-1 font-mono text-[19px] font-semibold tracking-tight">
                    <Money cents={selected.budgetCents} currency={selected.currency} />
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

              {selected.ownerId === user?.id && (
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

              {!detail && (
                <p className="mt-5 flex items-center gap-2 text-[12.5px] text-muted-foreground" role="status">
                  <InlineSpinner className="h-3.5 w-3.5" /> {t("loading")}
                </p>
              )}

              {detail && detail.evidence.length > 0 && (
                <div className="mt-5">
                  <p className="mb-2 text-[11px] font-medium uppercase tracking-[0.08em] text-muted-foreground">{t("evidenceNotes")}</p>
                  <div className="space-y-2">
                    {detail.evidence.map((ev) => (
                      <div key={ev.id} className="rounded-xl border border-border p-3">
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

      <NewOpportunityDialog open={dialogOpen} onOpenChange={setDialogOpen} onCreated={() => { load(); }} />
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

function NewOpportunityDialog({ open, onOpenChange, onCreated }: { open: boolean; onOpenChange: (v: boolean) => void; onCreated: () => void }) {
  const { lang, user } = useNexora();
  const t = makeT(lang);
  const { toast } = useToast();
  const [saving, setSaving] = React.useState(false);
  const [titleError, setTitleError] = React.useState(false);
  const [form, setForm] = React.useState({
    title: "", category: "BUYER", description: "", requirements: "", offer: "",
    budget: "", currency: "SAR", location: "", timeline: "", priority: "MEDIUM",
    visibility: "PRIVATE", contactId: "",
  });
  const [contacts, setContacts] = React.useState<Person[]>([]);

  React.useEffect(() => {
    if (open) {
      setTitleError(false);
      api<{ contacts: Person[] }>("/api/contacts").then((d) => setContacts(d.contacts)).catch(() => {});
    }
  }, [open]);

  const set = (k: keyof typeof form) => (v: string) => setForm((f) => ({ ...f, [k]: v }));

  const submit = async () => {
    if (!form.title.trim()) {
      setTitleError(true);
      toast({ title: t("errorTitle"), description: t("titleRequired"), variant: "destructive" });
      return;
    }
    setSaving(true);
    try {
      await api("/api/opportunities", {
        method: "POST",
        json: { ...form, budget: form.budget || null, contactId: form.contactId || null },
      });
      toast({ title: t("newOpportunity"), description: form.title });
      onOpenChange(false);
      setForm((f) => ({ ...f, title: "", description: "", requirements: "", offer: "", budget: "" }));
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
      <DialogContent className="max-h-[90vh] overflow-y-auto nexora-scroll sm:max-w-lg">
        <DialogHeader>
          <DialogTitle className="text-[15px] tracking-display">{t("newOpportunity")}</DialogTitle>
          <DialogDescription className="text-[12.5px]">{t("captureNote")}</DialogDescription>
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
                  <SelectContent>{["SAR", "USD", "EUR", "AED", "KWD", "GBP"].map((c) => <SelectItem key={c} value={c}>{c}</SelectItem>)}</SelectContent>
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
              {saving ? <><InlineSpinner className="h-3.5 w-3.5" /> {t("loading")}</> : t("create")}
            </Button>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}
