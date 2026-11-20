"use client";

import * as React from "react";
import { useNexora, type DealDraft } from "@/lib/store";
import { makeT, localDigits } from "@/lib/i18n";
import { api, type DealRow, type LedgerRow, type Opportunity } from "@/lib/api-client";
import { formatMoney, formatMajor, currencyLabel } from "@/lib/money";
import { cn } from "@/lib/utils";
import { SPRINGS, staggerItems, useMotionSafe } from "@/lib/motion";
import { motion } from "framer-motion";
import { StatusBadge, LoadingRows, ErrorState, EmptyState, SectionTitle, Money, UserAvatar, ViewHeader, StatTile, PageContainer, hueFromString, relativeTime } from "../shared";
import { CountUp, Reveal, Stagger, StaggerItem } from "../motion-primitives";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription } from "@/components/ui/dialog";
import { Sheet, SheetContent, SheetHeader, SheetTitle, SheetDescription } from "@/components/ui/sheet";
import { Badge } from "@/components/ui/badge";
import { useToast } from "@/hooks/use-toast";
import { Plus, Handshake, Link2, Users, TrendingUp, ArrowUpRight, CheckCircle2, FileText } from "lucide-react";

const ENTRY_TYPES = ["EXPECTED", "EARNED", "PAYMENT", "ADJUSTMENT", "NOTE"] as const;

/** Bilingual labels for the ledger entry-type enum (EXPECTED | EARNED | PAYMENT | ADJUSTMENT | NOTE | AGREEMENT). */
const LEDGER_LABELS: Record<string, { en: string; ar: string }> = {
  EXPECTED: { en: "Expected", ar: "متوقعة" },
  EARNED: { en: "Earned", ar: "مكتسبة" },
  PAYMENT: { en: "Payment", ar: "دفعة" },
  ADJUSTMENT: { en: "Adjustment", ar: "تسوية" },
  NOTE: { en: "Note", ar: "ملاحظة" },
  AGREEMENT: { en: "Agreement", ar: "اتفاق" },
};

/** Semantic chip tints for ledger entry types (token-based). */
const LEDGER_TONES: Record<string, { chip: string; amount?: string }> = {
  EXPECTED: { chip: "bg-amber-500/10 text-amber-700 dark:text-amber-400 border-amber-500/25", amount: "text-amber-700 dark:text-amber-400" },
  EARNED: { chip: "bg-emerald-600/10 text-emerald-700 dark:text-emerald-400 border-emerald-600/25", amount: "text-emerald-700 dark:text-emerald-400" },
  PAYMENT: { chip: "bg-secondary text-secondary-foreground ring-1 ring-inset ring-foreground/10", amount: undefined },
  ADJUSTMENT: { chip: "bg-muted text-muted-foreground border-border" },
  NOTE: { chip: "bg-muted text-muted-foreground border-border" },
  AGREEMENT: { chip: "bg-emerald-600/10 text-emerald-700 dark:text-emerald-400 border-emerald-600/25" },
};

/** Commission basis (CommissionAgreement.basis) → bilingual label. */
const BASIS_LABELS: Record<string, { en: string; ar: string }> = {
  collected: { en: "collected", ar: "محصّلة" },
  earned: { en: "earned", ar: "مكتسبة" },
};

function basisLabel(basis: string | undefined, lang: "en" | "ar"): string {
  if (!basis) return "—";
  return BASIS_LABELS[basis]?.[lang] ?? basis;
}

/** Arabic plural-aware count labels (agreements + ledger-entries surfaces):
 *  ٢ اتفاقات → اتفاقيتان، ٤ قيدًا → ٤ قيود — natural Arabic counts. */
function arCount(n: number, one: string, two: string, few: string, many: string): string {
  if (n === 1) return one;
  if (n === 2) return two;
  return `${localDigits("ar", n)} ${n >= 3 && n <= 10 ? few : many}`;
}

/* ---------------- local bilingual strings (view-scoped) ---------------- */

const L = {
  bandEyebrow: { en: "Deal portfolio", ar: "محفظة الصفقات" },
  bandHint: {
    en: "Live commission positions across your deal portfolio.",
    ar: "مواقف العمولات الحية عبر محفظة صفقاتك.",
  },
  unassigned: { en: "Unassigned", ar: "غير مُخصَّصة" },
  splitOverLimit: {
    en: "Total exceeds 100% — reduce a share before saving.",
    ar: "المجموع يتجاوز 100٪ — خفّض أحد الأنصبة قبل الحفظ.",
  },
  activeDeals: { en: "Active deals", ar: "صفقات نشطة" },
  portfolioValue: { en: "Portfolio value", ar: "قيمة المحفظة" },
  portfolioHint: { en: "active + won deals", ar: "النشطة والناجحة" },
  collectedTile: { en: "Collected", ar: "المُحصَّلة" },
  collectedHint: { en: "payments recorded", ar: "دفعات مسجّلة" },
  wonTile: { en: "Won", ar: "ناجحة" },
  settledTile: { en: "Settled", ar: "مسوّاة" },
  splitsTile: { en: "Commission splits", ar: "توزيع العمولات" },
  splitsHint: { en: "commission agreements", ar: "اتفاقيات عمولة" },
  settlementDoc: { en: "Settlement statement", ar: "كشف التسوية" },
  participants: { en: "Participants", ar: "المشاركون" },
  summary: { en: "Summary", ar: "الملخص" },
  ledger: { en: "Ledger", ar: "السجل" },
  agreementsShort: { en: "agreements", ar: "اتفاقات" },
  opportunityChip: { en: "Opportunity", ar: "الفرصة" },
  sourceOpportunity: { en: "Source opportunity", ar: "الفرصة المصدر" },
  entriesWord: { en: "entries", ar: "قيدًا" },
  entriesLabel: { en: "Entries", ar: "القيود" },
  settledChip: { en: "Settled", ar: "مسوّاة" },
  openChip: { en: "Awaiting settlement", ar: "قيد التسوية" },
  netReceived: { en: "Net received", ar: "صافي المُستلَم" },
  netReceivedHint: {
    en: "Earned + payments − adjustments. Expected commissions are not included.",
    ar: "المكتسب + الدفعات − التسويات. لا تشمل العمولات المتوقعة.",
  },
  valueLabel: { en: "Deal value", ar: "قيمة الصفقة" },
  splitBasis: { en: "Basis", ar: "الأساس" },
} as const;

function lt(map: (typeof L)[keyof typeof L], lang: "en" | "ar"): string {
  return map[lang];
}

/* ---------------- hero money: display-serif amount + spring CountUp ---------------- */

function HeroMoney({ cents, currency, className }: { cents: number; currency: string; className?: string }) {
  const { lang } = useNexora();
  const symbol = formatMoney(0, currency, lang === "ar" ? "ar" : "en").replace(/[\d\u0660-\u0669.,\u066C\s]/gu, "").trim() || currency;
  // Animated frames route through the shared fraction rule (formatMajor) so
  // spring interpolation never renders a lone halala digit (e.g. 4,248,620.1).
  const fmt = React.useCallback(
    (n: number) => formatMajor(n, lang === "ar" ? "ar" : "en"),
    [lang]
  );
  return (
    <span className={cn("tnum inline-flex items-baseline gap-1.5", className)}>
      <span className="text-[0.5em] font-semibold tracking-wide text-muted-foreground">{symbol}</span>
      {/* Portfolio cards render many money figures at once — skip the entrance
          spring (the detail sheet's statement figures are static by design). */}
      <CountUp
        value={cents / 100}
        format={fmt}
        immediate
        className="text-[1.5em] font-semibold leading-none tracking-tight"
      />
    </span>
  );
}

/* ---------------- ledger type chip ---------------- */

function LedgerTypeChip({ type, lang }: { type: LedgerRow["type"]; lang: "en" | "ar" }) {
  const tone = LEDGER_TONES[type] ?? { chip: "bg-muted text-muted-foreground border-border" };
  const label = LEDGER_LABELS[type]?.[lang] ?? type;
  return (
    <Badge variant="outline" className={cn("shrink-0 gap-1 text-[10.5px] font-medium", tone.chip)}>
      {type === "AGREEMENT" ? (
        <Handshake className="h-3 w-3" aria-hidden />
      ) : type === "EARNED" ? (
        <TrendingUp className="h-3 w-3" aria-hidden />
      ) : null}
      {label}
    </Badge>
  );
}

export function DealRoomView() {
  const { lang, user, setView, focus, clearFocus, openRecord, dealDraft, clearDealDraft } = useNexora();
  const t = makeT(lang);
  const [deals, setDeals] = React.useState<DealRow[] | null>(null);
  const [error, setError] = React.useState<string | null>(null);
  const [loading, setLoading] = React.useState(true);
  const [selected, setSelected] = React.useState<DealRow | null>(null);
  const [commission, setCommission] = React.useState<{ collectedCents: number; earnedPoolCents: number; outstandingCents: number; perUser: Array<{ userId: string; percent: number; basis: string; entitledCents: number; user: { name: string; hue: number } }> } | null>(null);
  const [dialogOpen, setDialogOpen] = React.useState(false);
  const [entryOpen, setEntryOpen] = React.useState(false);
  const [splitOpen, setSplitOpen] = React.useState(false);
  /** One-shot New-deal prefill (accepted-match bridge / opportunities view). */
  const [dealPrefill, setDealPrefill] = React.useState<DealDraft | null>(null);

  const load = React.useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const d = await api<{ deals: DealRow[] }>("/api/deals");
      setDeals(d.deals);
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

  const openDeal = async (deal: DealRow) => {
    setSelected(deal);
    try {
      const d = await api<{ deal: DealRow; commission: NonNullable<typeof commission> }>(`/api/deals/${deal.id}`);
      setSelected(d.deal);
      setCommission(d.commission);
    } catch {
      setCommission(null);
    }
  };

  // Cross-view focus: Command Center (or search) can open THIS deal's sheet.
  // Unknown ids are consumed silently — a stale focus never lingers.
  React.useEffect(() => {
    if (!focus || focus.kind !== "deal" || loading) return;
    clearFocus();
    const deal = (deals ?? []).find((d) => d.id === focus.id);
    if (deal) void openDeal(deal);
  }, [focus, deals, loading]);

  // Accepted-match bridge: a prefilled deal draft opens the New-deal dialog.
  React.useEffect(() => {
    if (!dealDraft) return;
    setDealPrefill(dealDraft);
    setDialogOpen(true);
    clearDealDraft();
  }, [dealDraft, clearDealDraft]);

  const dealList = deals ?? [];

  /* Money-first settlement band. A commission product's header must answer
     "how much is at stake and how much has been collected" — counts alone
     hide the business. Currency-grouped sums of stored values only (no
     agreement-entitlement math here — that lives in the settlement statement
     where each deal's basis is verified). Never sums mixed currencies. */
  const activeCount = dealList.filter((d) => d.status === "ACTIVE").length;
  const wonCount = dealList.filter((d) => d.status === "WON").length;
  const settledCount = dealList.filter((d) => d.status === "SETTLED").length;
  const splitsCount = dealList.reduce((sum, d) => sum + d.agreements.length, 0);
  const portfolioByCurrency = dealList
    .filter((d) => d.status === "ACTIVE" || d.status === "WON")
    .reduce<Record<string, number>>((acc, d) => {
      acc[d.currency] = (acc[d.currency] ?? 0) + d.valueCents;
      return acc;
    }, {});
  const collectedByCurrency = dealList
    .flatMap((d) => d.ledger ?? [])
    .filter((l) => l.type === "PAYMENT")
    .reduce<Record<string, number>>((acc, l) => {
      acc[l.currency] = (acc[l.currency] ?? 0) + l.amountCents;
      return acc;
    }, {});
  const portfolioEntries = Object.entries(portfolioByCurrency);
  const collectedEntries = Object.entries(collectedByCurrency);

  return (
    <PageContainer>
      {/* Settlement band — the Deal Room header with flat KPI tiles */}
      <ViewHeader
        eyebrow={lt(L.bandEyebrow, lang)}
        title={t("dealRoom")}
        sub={lt(L.bandHint, lang)}
        action={
          <Button
            size="sm"
            className="press h-8 shrink-0 gap-1.5 text-[12.5px]"
            onClick={() => setDialogOpen(true)}
          >
            <Plus className="h-3.5 w-3.5" aria-hidden /> {t("newDeal")}
          </Button>
        }
      />

      {/* settlement tiles — money first, counts second (currency-grouped, never mixed) */}
      <div className="mt-6 grid grid-cols-2 gap-3 lg:grid-cols-4">
        {/* Portfolio value — the money at stake */}
        <Reveal delay={staggerItems(0, 0.05, 0.3)} y={10}>
          <StatTile
            label={lt(L.portfolioValue, lang)}
            icon={TrendingUp}
            tone="neutral"
            loading={loading}
            hint={portfolioEntries.length > 0 ? `${localDigits(lang, activeCount + wonCount)} ${lt(L.portfolioHint, lang)}` : undefined}
            value={
              portfolioEntries.length > 0 ? (
                <>
                  {portfolioEntries.map(([currency, cents]) => (
                    <span key={currency} className="block">
                      <Money cents={cents} currency={currency} />
                    </span>
                  ))}
                </>
              ) : (
                <span className="text-muted-foreground/60">—</span>
              )
            }
          />
        </Reveal>

        {/* Collected — payments actually recorded */}
        <Reveal delay={staggerItems(1, 0.05, 0.3)} y={10}>
          <StatTile
            label={lt(L.collectedTile, lang)}
            icon={CheckCircle2}
            tone="positive"
            loading={loading}
            hint={collectedEntries.length > 0 ? lt(L.collectedHint, lang) : undefined}
            value={
              collectedEntries.length > 0 ? (
                <>
                  {collectedEntries.map(([currency, cents]) => (
                    <span key={currency} className="block text-emerald-700 dark:text-emerald-400">
                      <Money cents={cents} currency={currency} />
                    </span>
                  ))}
                </>
              ) : (
                <span className="text-muted-foreground/60">—</span>
              )
            }
          />
        </Reveal>

        {/* Active deals — the working set */}
        <Reveal delay={staggerItems(2, 0.05, 0.3)} y={10}>
          <StatTile
            label={lt(L.activeDeals, lang)}
            icon={Handshake}
            tone="neutral"
            loading={loading}
            hint={`${lt(L.wonTile, lang)} ${localDigits(lang, wonCount)} · ${lt(L.settledTile, lang)} ${localDigits(lang, settledCount)}`}
            value={activeCount}
          />
        </Reveal>

        {/* Commission splits */}
        <Reveal delay={staggerItems(3, 0.05, 0.3)} y={10}>
          <StatTile
            label={lt(L.splitsTile, lang)}
            icon={Users}
            tone="contrast"
            loading={loading}
            hint={lt(L.splitsHint, lang)}
            value={splitsCount}
          />
        </Reveal>
      </div>
      <div className="hairline mt-6" />

      <div className="mt-6">
        {error && <ErrorState message={error} onRetry={load} retryLabel={t("retry")} title={t("errorTitle")} />}
        {loading && <LoadingRows rows={3} />}
        {!loading && !error && dealList.length === 0 && (
          <EmptyState
            icon={Handshake}
            title={t("emptyTitle")}
            sub={t("dealsEmpty")}
            action={<Button size="sm" variant="outline" className="press" onClick={() => setDialogOpen(true)}><Plus className="h-3.5 w-3.5" aria-hidden /> {t("newDeal")}</Button>}
          />
        )}
        {!loading && !error && dealList.length > 0 && (
          <Stagger as="div" className="grid grid-cols-[minmax(0,1fr)] gap-3 sm:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]" step={0.06}>
            {dealList.map((d) => (
              <StaggerItem key={d.id} as="div">
                <div
                  role="button"
                  tabIndex={0}
                  onClick={() => openDeal(d)}
                  onKeyDown={(e) => {
                    if (e.key === "Enter" || e.key === " ") {
                      e.preventDefault();
                      openDeal(d);
                    }
                  }}
                  aria-label={`${d.title} — ${t("counterparty")}: ${d.counterparty ?? "—"}`}
                  className="group flex w-full cursor-pointer flex-col rounded-xl border border-border bg-card p-4 text-start transition-colors hover:bg-accent/50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/50"
                >
                  {/* top row: title + status */}
                  <div className="flex items-start justify-between gap-2.5">
                    <div className="min-w-0">
                      <p dir="auto" className="tracking-tight truncate text-[14px] font-semibold leading-snug">{d.title}</p>
                      <div className="mt-0.5 flex min-w-0 items-center gap-2">
                        {d.counterparty && (
                          <p dir="auto" className="min-w-0 truncate text-[11.5px] text-muted-foreground">
                            {t("counterparty")}: {d.counterparty}
                          </p>
                        )}
                        {/* Record age — same relative-time treatment as the
                            app's other meta rows (muted, tnum, inline end). */}
                        <time
                          dateTime={d.createdAt}
                          className="tnum ms-auto shrink-0 text-[11px] text-muted-foreground"
                        >
                          {relativeTime(d.createdAt, lang)}
                        </time>
                      </div>
                    </div>
                    {/* status + open affordance — arrow slides into place on hover (transform-only, mirrored for RTL) */}
                    <span className="flex shrink-0 items-center gap-1.5">
                      <StatusBadge status={d.status} className="shrink-0" />
                      <ArrowUpRight
                        aria-hidden
                        className="h-3.5 w-3.5 -translate-x-0.5 translate-y-0.5 text-muted-foreground opacity-0 transition-all duration-200 group-hover:translate-x-0 group-hover:translate-y-0 group-hover:text-muted-foreground/70 group-hover:opacity-100 rtl:translate-x-0.5 rtl:group-hover:translate-x-0"
                      />
                    </span>
                  </div>

                  {/* hero value */}
                  <div className="mt-3 flex items-end justify-between gap-3">
                    <div className="min-w-0">
                      <p className="text-[11px] font-medium uppercase tracking-[0.14em] text-muted-foreground">{lt(L.valueLabel, lang)}</p>
                      <HeroMoney
                        cents={d.valueCents}
                        currency={d.currency}
                        className="mt-1.5 text-[22px] text-foreground"
                      />
                    </div>
                    {/* participants avatar stack */}
                    {d.participants.length > 0 && (
                      <div className="flex shrink-0 items-center -space-x-2 rtl:space-x-reverse" aria-label={`${lt(L.participants, lang)}: ${d.participants.map((p) => p.user.name).join(", ")}`}>
                        {d.participants.slice(0, 4).map((p) => (
                          <span key={p.userId} className="rounded-full ring-2 ring-card">
                            <UserAvatar name={p.user.name} hue={p.user.hue} size={24} />
                          </span>
                        ))}
                        {d.participants.length > 4 && (
                          <span className="tnum grid size-6 place-items-center rounded-full bg-muted text-[9.5px] font-semibold text-muted-foreground ring-2 ring-card">
                            +{localDigits(lang, d.participants.length - 4)}
                          </span>
                        )}
                      </div>
                    )}
                  </div>

                  {/* link-back + agreement chips */}
                  {(d.opportunity || d.agreements.length > 0) && (
                    <div className="mt-3 border-t border-border pt-3 flex flex-wrap items-center gap-1.5">
                      {d.opportunity && (
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            setView("opportunities");
                          }}
                          aria-label={`${lt(L.opportunityChip, lang)}: ${d.opportunity.title}`}
                          className="press inline-flex max-w-[220px] items-center gap-1 rounded-full border border-border bg-muted px-2 py-0.5 text-[10.5px] font-medium text-muted-foreground transition-colors hover:bg-accent hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/50"
                        >
                          <Link2 className="h-3 w-3 shrink-0 text-primary" aria-hidden />
                          <span dir="auto" className="truncate">{d.opportunity.title}</span>
                          <ArrowUpRight className="h-2.5 w-2.5 shrink-0 opacity-60" aria-hidden />
                        </button>
                      )}
                      {d.agreements.length > 0 && (
                        <span className="inline-flex items-center gap-1 rounded-full border border-emerald-600/25 bg-emerald-600/10 px-2 py-0.5 text-[10.5px] font-medium text-emerald-700 dark:text-emerald-400">
                          <Handshake className="h-3 w-3" aria-hidden />
                          <span className="tnum">{localDigits(lang, d.agreements.length)}</span>
                          {lt(L.agreementsShort, lang)}
                          <span className="tnum text-emerald-700/80 dark:text-emerald-400/80">
                            · {localDigits(lang, d.agreements.slice(0, 3).map((a) => `${a.percent}%`).join(" / "))}
                            {d.agreements.length > 3 ? " …" : ""}
                          </span>
                        </span>
                      )}
                    </div>
                  )}
                </div>
              </StaggerItem>
            ))}
          </Stagger>
        )}
      </div>

      {/* Deal detail */}
      <Sheet open={!!selected} onOpenChange={(open) => !open && setSelected(null)}>
        <SheetContent className="w-full sm:max-w-xl overflow-y-auto nexora-scroll p-0" side={lang === "ar" ? "left" : "right"}>
          {selected && (
            <div className="space-y-6 p-5">
              <SheetHeader className="space-y-1 p-0">
                <SheetTitle dir="auto" className="tracking-tight text-[16px] leading-snug">{selected.title}</SheetTitle>
                <SheetDescription className="tnum text-[12px]">
                  {selected.counterparty ?? "—"} · <Money cents={selected.valueCents} currency={selected.currency} />
                </SheetDescription>
              </SheetHeader>

              <div className="flex flex-wrap items-center gap-2">
                <StatusBadge status={selected.status} />
                {selected.owner && <span className="text-[12px] text-muted-foreground">{t("owner")}: {selected.owner.name}</span>}
              </div>

              {/* Source opportunity — provenance chip; opens the record it came from. */}
              {selected.opportunity && (
                <button
                  type="button"
                  onClick={() => openRecord("opportunity", selected.opportunity!.id)}
                  aria-label={`${lt(L.sourceOpportunity, lang)}: ${selected.opportunity.title}`}
                  className="press inline-flex max-w-full items-center gap-1.5 rounded-full border border-border bg-muted px-2.5 py-1 text-[11.5px] font-medium text-muted-foreground transition-colors hover:bg-accent hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/50"
                >
                  <Link2 className="size-3 shrink-0 text-primary" aria-hidden />
                  <span className="shrink-0">{lt(L.sourceOpportunity, lang)}:</span>
                  <span dir="auto" className="min-w-0 truncate">{selected.opportunity.title}</span>
                  <ArrowUpRight className="size-2.5 shrink-0 opacity-60 rtl:-scale-x-100" aria-hidden />
                </button>
              )}

              {/* Summary — the commission settlement document (hairline financial-statement treatment) */}
              {commission && (
                <section aria-label={lt(L.summary, lang)}>
                  <SectionTitle eyebrow={lt(L.summary, lang)} title={t("commissionSummary")} className="pb-2.5" />
                  <Reveal className="mt-3">
                    <div className="overflow-hidden rounded-xl border border-border bg-card">
                      {/* document masthead — heavy rule + settlement stamp */}
                      <div className="flex items-center justify-between gap-3 border-b border-foreground/15 bg-muted/40 px-4 py-2.5">
                        <p className="text-[11px] font-medium uppercase tracking-[0.14em] text-muted-foreground">
                          {lt(L.settlementDoc, lang)}
                        </p>
                        <span
                          className={cn(
                            "inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-[10.5px] font-medium",
                            commission.outstandingCents === 0 && commission.collectedCents > 0
                              ? "border-emerald-600/25 bg-emerald-600/10 text-emerald-700 dark:text-emerald-400"
                              : "border-amber-500/30 bg-amber-500/10 text-amber-700 dark:text-amber-400"
                          )}
                        >
                          <span
                            aria-hidden
                            className={cn(
                              "size-1.5 rounded-full",
                              commission.outstandingCents === 0 && commission.collectedCents > 0 ? "bg-emerald-600" : "bg-amber-500 motion-safe:animate-pulse"
                            )}
                          />
                          {commission.outstandingCents === 0 && commission.collectedCents > 0
                            ? lt(L.settledChip, lang)
                            : lt(L.openChip, lang)}
                        </span>
                      </div>

                      {/* settlement columns — hairline-divided figures, stacked on narrow sheets */}
                      <div className="grid grid-cols-1 divide-y divide-border px-3 py-3.5 sm:grid-cols-3 sm:divide-x sm:divide-y-0 rtl:sm:divide-x-reverse">
                        <div className="px-2.5 pb-2 sm:pb-0">
                          <p className="text-[11px] font-medium uppercase tracking-[0.14em] text-muted-foreground">{t("collected")}</p>
                          <p className=" tracking-tight mt-2 text-[21px] leading-none text-foreground">
                            <Money cents={commission.collectedCents} currency={selected.currency} />
                          </p>
                        </div>
                        <div className="px-2.5 py-2 sm:py-0">
                          <p className="text-[11px] font-medium uppercase tracking-[0.14em] text-muted-foreground">{t("earned")}</p>
                          <p className=" tracking-tight mt-2 text-[21px] leading-none text-foreground">
                            <Money cents={commission.earnedPoolCents} currency={selected.currency} />
                          </p>
                        </div>
                        <div className="px-2.5 pt-2 sm:pt-0">
                          <p className="text-[11px] font-medium uppercase tracking-[0.14em] text-muted-foreground">{t("outstanding")}</p>
                          <p className=" tracking-tight mt-2 text-[21px] leading-none text-foreground">
                            <Money
                              cents={commission.outstandingCents}
                              currency={selected.currency}
                              className={commission.outstandingCents > 0 ? "text-amber-700 dark:text-amber-400" : undefined}
                            />
                          </p>
                        </div>
                      </div>

                      {commission.perUser.length > 0 && (
                        <div className="border-t border-border p-4 pt-3">
                          <p className="mb-1 flex items-center gap-1.5 text-[11px] font-medium uppercase tracking-[0.14em] text-muted-foreground">
                            <Users className="h-3 w-3" aria-hidden /> {lt(L.participants, lang)}
                          </p>
                          <ul className="divide-y divide-border">
                            {commission.perUser.map((pu) => (
                              <li key={pu.userId} className="flex items-center gap-2.5 py-2 text-[12.5px] text-foreground/90">
                                <UserAvatar name={pu.user.name} hue={pu.user.hue} size={22} />
                                <span className="min-w-0 flex-1 truncate">{pu.user.name}</span>
                                <span className="tnum shrink-0 rounded-full bg-muted px-1.5 py-0.5 text-[10.5px] font-medium text-muted-foreground">{localDigits(lang, pu.percent)}%</span>
                                <span className="w-[96px] shrink-0 text-end tracking-tight">
                                  <Money cents={pu.entitledCents} currency={selected.currency} className="text-[12.5px]" />
                                </span>
                              </li>
                            ))}
                          </ul>
                        </div>
                      )}
                    </div>
                  </Reveal>
                </section>
              )}

              {/* Actions */}
              <div className="flex flex-wrap gap-2">
                <Button size="sm" className="press h-8 gap-1.5 text-[12px]" onClick={() => setEntryOpen(true)}>
                  <Plus className="h-3.5 w-3.5" aria-hidden /> {t("appendEntry")}
                </Button>
                {selected.ownerId === user?.id && (
                  <Button variant="outline" size="sm" className="press h-8 text-[12px]" onClick={() => setSplitOpen(true)}>
                    <Handshake className="h-3.5 w-3.5" aria-hidden /> {t("commissionAgreements")}
                  </Button>
                )}
              </div>

              {/* Agreements */}
              {selected.agreements.length > 0 && (
                <section aria-label={t("commissionAgreements")}>
                  <SectionTitle eyebrow={t("commissionAgreements")} title={lang === "ar" ? arCount(selected.agreements.length, "اتفاقية واحدة", "اتفاقيتان", "اتفاقيات", "اتفاقية") : `${localDigits(lang, selected.agreements.length)} ${lt(L.agreementsShort, lang)}`} className="pb-2.5" />
                  <ul className="mt-3 flex flex-wrap gap-1.5">
                    {selected.agreements.map((a) => (
                      <li
                        key={a.id}
                        className="inline-flex items-center gap-1.5 rounded-full border border-emerald-600/25 bg-emerald-600/10 px-2 py-0.5 text-[10.5px] font-medium text-emerald-700 dark:text-emerald-400"
                      >
                        <UserAvatar name={a.user.name} hue={a.user.hue} size={16} />
                        <span dir="auto" className="max-w-[140px] truncate">{a.user.name}</span>
                        <span className="tnum font-semibold">{localDigits(lang, a.percent)}%</span>
                        <span className="text-emerald-700/70 dark:text-emerald-400/70">· {basisLabel(a.basis, lang)}</span>
                      </li>
                    ))}
                  </ul>
                  <p className="mt-1.5 text-[10.5px] text-muted-foreground">{lt(L.splitBasis, lang)}: {basisLabel(selected.agreements[0]?.basis, lang)}</p>
                </section>
              )}

              {/* Ledger — append-only financial document */}
              <section aria-label={t("ledger")}>
                <SectionTitle eyebrow={lt(L.ledger, lang)} title={t("ledger")} sub={t("immutableNote")} className="pb-2.5" />
                <div className="mt-3 overflow-hidden rounded-xl border border-border bg-card">
                  {(selected.ledger ?? []).length > 0 && (
                    <div className="flex items-center justify-between border-b border-border bg-muted/40 px-3 py-2">
                      <span className="text-[11px] font-medium uppercase tracking-[0.14em] text-muted-foreground">{lt(L.entriesLabel, lang)}</span>
                      <span className="tnum text-[10.5px] font-medium text-muted-foreground">
                        {lang === "ar" ? arCount((selected.ledger ?? []).length, "قيد واحد", "قيدان", "قيود", "قيدًا") : `${localDigits(lang, (selected.ledger ?? []).length)} ${lt(L.entriesWord, lang)}`}
                      </span>
                    </div>
                  )}
                  <ul className="divide-y divide-border">
                    {(selected.ledger ?? []).map((e, idx) => {
                      const tone = LEDGER_TONES[e.type];
                      const hasAmount = e.type !== "AGREEMENT" && e.type !== "NOTE";
                      return (
                        <li key={e.id} className="flex items-start gap-3 px-3 py-2.5 transition-colors hover:bg-accent/50">
                          {/* statement line number — the ledger reads as a numbered financial document */}
                          <span aria-hidden className="tnum w-5 shrink-0 select-none self-start pt-0.5 text-end font-mono text-[10px] text-muted-foreground/50">
                            {localDigits(lang, String(idx + 1).padStart(2, "0"))}
                          </span>
                          <LedgerTypeChip type={e.type} lang={lang} />
                          <div className="min-w-0 flex-1">
                            <p dir="auto" className="break-words text-[12.5px] leading-snug">{e.note ?? LEDGER_LABELS[e.type]?.[lang] ?? e.type}</p>
                            <p className="mt-1 flex items-center gap-1.5 text-[10.5px] text-muted-foreground">
                              {e.actor && (
                                <span className="shrink-0">
                                  <UserAvatar name={e.actor.name} hue={hueFromString(e.actor.name)} size={15} />
                                </span>
                              )}
                              <time
                                dateTime={e.createdAt}
                                title={new Date(e.createdAt).toLocaleString(lang === "ar" ? "ar-SA" : "en-US", { calendar: "gregory", dateStyle: "medium", timeStyle: "short" })}
                                className="tnum truncate"
                              >
                                {relativeTime(e.createdAt, lang)}
                              </time>
                              {e.actor && <span dir="auto" className="truncate">{" ·\u00A0"}{e.actor.name}</span>}
                            </p>
                          </div>
                          {hasAmount && (
                            <span className={cn("tnum shrink-0 text-end text-[12.5px] font-semibold", tone?.amount)}>
                              {e.type === "ADJUSTMENT" ? "−" : ""}
                              <Money cents={e.amountCents} currency={e.currency} />
                            </span>
                          )}
                        </li>
                      );
                    })}
                  </ul>
                  {(selected.ledger ?? []).length === 0 && (
                    <EmptyState compact icon={FileText} title={t("noEntries")} />
                  )}
                  {(selected.ledger ?? []).length > 0 && (
                    <LedgerFooter ledger={selected.ledger} currency={selected.currency} lang={lang} />
                  )}
                </div>
              </section>
            </div>
          )}
        </SheetContent>
      </Sheet>

      <NewDealDialog
        open={dialogOpen}
        onOpenChange={(v) => {
          setDialogOpen(v);
          if (!v) setDealPrefill(null);
        }}
        prefill={dealPrefill}
        onCreated={load}
      />
      {selected && <LedgerEntryDialog open={entryOpen} onOpenChange={setEntryOpen} dealId={selected.id} currency={selected.currency} onDone={() => { openDeal(selected); load(); }} />}
      {selected && <SplitDialog open={splitOpen} onOpenChange={setSplitOpen} deal={selected} onDone={() => { openDeal(selected); load(); }} />}
    </PageContainer>
  );
}

/** Running-total footer for the ledger: earned + payments − adjustments, deal currency only. */
function LedgerFooter({ ledger, currency, lang }: { ledger: LedgerRow[]; currency: string; lang: "en" | "ar" }) {
  const safe = useMotionSafe();
  const total = ledger
    .filter((e) => e.currency === currency && e.type !== "EXPECTED" && e.type !== "NOTE" && e.type !== "AGREEMENT")
    .reduce((sum, e) => sum + (e.type === "ADJUSTMENT" ? -e.amountCents : e.amountCents), 0);
  return (
    <div className="border-t-2 border-foreground/20 bg-muted/40 px-3 py-2.5">
      {/* grand total under a heavy rule — single hairline below */}
      <div className="flex items-end justify-between gap-3 pb-2.5">
        <span className="text-[11px] font-medium uppercase tracking-[0.14em] text-muted-foreground">{lt(L.netReceived, lang)}</span>
        <span className=" tracking-tight tnum text-[17px] font-semibold leading-none">
          {safe ? (
            <motion.span
              key={total}
              initial={{ opacity: 0.4 }}
              animate={{ opacity: 1 }}
              transition={{ type: "spring", stiffness: SPRINGS.soft.stiffness, damping: SPRINGS.soft.damping }}
            >
              <Money cents={total} currency={currency} />
            </motion.span>
          ) : (
            <Money cents={total} currency={currency} />
          )}
        </span>
      </div>
      <div aria-hidden className="hairline" />
      <p className="mt-2 text-[10px] leading-relaxed text-muted-foreground/80">{lt(L.netReceivedHint, lang)}</p>
    </div>
  );
}

function NewDealDialog({ open, onOpenChange, prefill, onCreated }: { open: boolean; onOpenChange: (v: boolean) => void; prefill: DealDraft | null; onCreated: () => void }) {
  const { lang } = useNexora();
  const t = makeT(lang);
  const { toast } = useToast();
  const [saving, setSaving] = React.useState(false);
  const [form, setForm] = React.useState({ title: "", counterparty: "", value: "", currency: "SAR", opportunityId: "" });
  const [opportunities, setOpportunities] = React.useState<Opportunity[]>([]);

  // Every open starts from a known state: prefilled (accepted match) or blank.
  React.useEffect(() => {
    if (!open) return;
    if (prefill) {
      setForm({
        title: prefill.title ?? "",
        counterparty: prefill.counterparty ?? "",
        value: prefill.value ?? "",
        currency: prefill.currency ?? "SAR",
        opportunityId: prefill.opportunityId ?? "",
      });
    } else {
      setForm({ title: "", counterparty: "", value: "", currency: "SAR", opportunityId: "" });
    }
    api<{ opportunities: Opportunity[] }>("/api/opportunities").then((d) => setOpportunities(d.opportunities)).catch(() => {});
  }, [open, prefill]);

  const submit = async () => {
    if (!form.title.trim()) return;
    setSaving(true);
    try {
      await api("/api/deals", {
        method: "POST",
        json: {
          title: form.title,
          counterparty: form.counterparty || null,
          value: form.value || null,
          currency: form.currency,
          opportunityId: form.opportunityId || null,
        },
      });
      toast({
        title: t("newDeal"),
        description: form.opportunityId ? `${form.title} — ${t("dealLinkedToast")}` : form.title,
      });
      onOpenChange(false);
      setForm({ title: "", counterparty: "", value: "", currency: "SAR", opportunityId: "" });
      onCreated();
    } catch (e) {
      toast({ title: t("errorTitle"), description: e instanceof Error ? e.message : String(e), variant: "destructive" });
    } finally {
      setSaving(false);
    }
  };

  // A prefilled currency outside the standard set stays selectable.
  const currencyOptions = ["SAR", "USD", "EUR", "AED"].includes(form.currency)
    ? ["SAR", "USD", "EUR", "AED"]
    : [form.currency, "SAR", "USD", "EUR", "AED"];

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle className="tracking-tight text-[15px]">{t("newDeal")}</DialogTitle>
          <DialogDescription className="text-[12.5px]">{t("immutableNote")}</DialogDescription>
        </DialogHeader>
        <div className="space-y-3.5">
          <div className="space-y-1.5">
            <Label className="text-[12.5px]">{t("name")} *</Label>
            <Input value={form.title} onChange={(e) => setForm((f) => ({ ...f, title: e.target.value }))} className="h-9 text-[13px]" dir="auto" />
          </div>
          <div className="space-y-1.5">
            <Label className="text-[12.5px]">{t("counterparty")}</Label>
            <Input value={form.counterparty} onChange={(e) => setForm((f) => ({ ...f, counterparty: e.target.value }))} className="h-9 text-[13px]" dir="auto" />
          </div>
          <div className="space-y-1.5">
            <Label className="text-[12.5px]">{t("linkOpportunity")}</Label>
            <Select value={form.opportunityId || "none"} onValueChange={(v) => setForm((f) => ({ ...f, opportunityId: v === "none" ? "" : v }))}>
              <SelectTrigger className="h-9 text-[13px]" aria-label={t("linkOpportunity")}><SelectValue /></SelectTrigger>
              <SelectContent>
                <SelectItem value="none">{t("selectOpportunityNone")}</SelectItem>
                {opportunities.map((o) => <SelectItem key={o.id} value={o.id}>{o.title}</SelectItem>)}
              </SelectContent>
            </Select>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-1.5">
              <Label className="text-[12.5px]">{t("dealValue")}</Label>
              <Input type="number" min="0" value={form.value} onChange={(e) => setForm((f) => ({ ...f, value: e.target.value }))} className="tnum h-9 text-[13px]" aria-label={t("dealValue")} />
            </div>
            <div className="space-y-1.5">
              <Label className="text-[12.5px]">{t("currency")}</Label>
              <Select value={form.currency} onValueChange={(v) => setForm((f) => ({ ...f, currency: v }))}>
                <SelectTrigger className="h-9 text-[13px]"><SelectValue /></SelectTrigger>
                <SelectContent>{currencyOptions.map((c) => <SelectItem key={c} value={c}>{currencyLabel(c, lang === "ar" ? "ar" : "en")}</SelectItem>)}</SelectContent>
              </Select>
            </div>
          </div>
          <div className="flex justify-end gap-2">
            <Button variant="ghost" size="sm" className="press" onClick={() => onOpenChange(false)}>{t("cancel")}</Button>
            <Button size="sm" className="press" onClick={submit} disabled={saving}>{saving ? t("loading") : t("create")}</Button>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}

function LedgerEntryDialog({ open, onOpenChange, dealId, currency, onDone }: { open: boolean; onOpenChange: (v: boolean) => void; dealId: string; currency: string; onDone: () => void }) {
  const { lang } = useNexora();
  const t = makeT(lang);
  const { toast } = useToast();
  const [type, setType] = React.useState<string>("PAYMENT");
  const [amount, setAmount] = React.useState("");
  const [note, setNote] = React.useState("");
  const [saving, setSaving] = React.useState(false);

  const submit = async () => {
    setSaving(true);
    try {
      await api(`/api/deals/${dealId}/ledger`, { method: "POST", json: { type, amount: amount || undefined, note: note || undefined, currency } });
      toast({ title: t("appendEntry"), description: `${LEDGER_LABELS[type]?.[lang] ?? type} ${t("entryRecorded")}` });
      onOpenChange(false);
      setAmount("");
      setNote("");
      onDone();
    } catch (e) {
      toast({ title: t("errorTitle"), description: e instanceof Error ? e.message : String(e), variant: "destructive" });
    } finally {
      setSaving(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle className="tracking-tight text-[15px]">{t("appendEntry")}</DialogTitle>
          <DialogDescription className="text-[12.5px]">{t("immutableNote")}</DialogDescription>
        </DialogHeader>
        <div className="space-y-3.5">
          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-1.5">
              <Label className="text-[12.5px]">{t("entryType")}</Label>
              <Select value={type} onValueChange={setType}>
                <SelectTrigger className="h-9 text-[13px]"><SelectValue /></SelectTrigger>
                <SelectContent>{ENTRY_TYPES.map((ty) => <SelectItem key={ty} value={ty}>{LEDGER_LABELS[ty]?.[lang] ?? ty}</SelectItem>)}</SelectContent>
              </Select>
            </div>
            <div className="space-y-1.5">
              <Label className="text-[12.5px]">{t("amount")} ({currencyLabel(currency, lang === "ar" ? "ar" : "en")})</Label>
              <Input type="number" min="0" value={amount} onChange={(e) => setAmount(e.target.value)} className="tnum h-9 text-[13px]" disabled={type === "NOTE"} />
            </div>
          </div>
          <div className="space-y-1.5">
            <Label className="text-[12.5px]">{t("note")}</Label>
            <Input value={note} onChange={(e) => setNote(e.target.value)} className="h-9 text-[13px]" placeholder={t("ledgerNotePlaceholder")} />
          </div>
          <div className="flex justify-end gap-2">
            <Button variant="ghost" size="sm" className="press" onClick={() => onOpenChange(false)}>{t("cancel")}</Button>
            <Button size="sm" className="press" onClick={submit} disabled={saving}>{saving ? t("loading") : t("save")}</Button>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}

function SplitDialog({ open, onOpenChange, deal, onDone }: { open: boolean; onOpenChange: (v: boolean) => void; deal: DealRow; onDone: () => void }) {
  const { lang } = useNexora();
  const t = makeT(lang);
  const { toast } = useToast();
  const [splits, setSplits] = React.useState<Array<{ userId: string; percent: number }>>(
    deal.participants.map((p) => ({ userId: p.userId, percent: deal.agreements.find((a) => a.userId === p.userId)?.percent ?? 0 }))
  );
  const [saving, setSaving] = React.useState(false);
  const total = splits.reduce((s, x) => s + Number(x.percent || 0), 0);
  const unassigned = Math.max(0, 100 - total);

  const submit = async () => {
    setSaving(true);
    try {
      await api(`/api/deals/${deal.id}/ledger`, { method: "PUT", json: { splits } });
      // The remainder is part of the contract — say it out loud on partial saves.
      toast({
        title: t("commissionAgreements"),
        description:
          total < 100
            ? `${t("splitSaved")} (${localDigits(lang, total)}% · ${lt(L.unassigned, lang)} ${localDigits(lang, unassigned)}%)`
            : `${t("splitSaved")} (${localDigits(lang, total)}%)`,
      });
      onOpenChange(false);
      onDone();
    } catch (e) {
      toast({ title: t("errorTitle"), description: e instanceof Error ? e.message : String(e), variant: "destructive" });
    } finally {
      setSaving(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle className="tracking-tight text-[15px]">{t("commissionAgreements")}</DialogTitle>
          <DialogDescription className="text-[12.5px]">{t("splitNote")}</DialogDescription>
        </DialogHeader>
        <div className="space-y-3">
          {splits.map((s, i) => {
            const p = deal.participants.find((x) => x.userId === s.userId);
            return (
              <div key={s.userId} className="flex items-center gap-3">
                {p && <UserAvatar name={p.user.name} hue={p.user.hue} size={26} />}
                <span className="min-w-0 flex-1 truncate text-[13px]">{p?.user.name}</span>
                <Input
                  type="number"
                  min="0"
                  max="100"
                  value={String(s.percent)}
                  onChange={(e) => setSplits((prev) => prev.map((x, xi) => (xi === i ? { ...x, percent: Number(e.target.value) } : x)))}
                  className="tnum h-9 w-24 text-[13px]"
                />
                <span className="tnum text-[12px] text-muted-foreground">%</span>
              </div>
            );
          })}
          <p className={`tnum text-[12px] ${total > 100 ? "text-destructive" : "text-muted-foreground"}`}>
            {t("total")}: <span className="font-semibold">{localDigits(lang, total)}%</span>
          </p>
          {/* Live remainder — a partial split is valid, but never silent */}
          {total < 100 && (
            <p className="tnum text-[12px] text-amber-700 dark:text-amber-400" aria-live="polite">
              {lt(L.unassigned, lang)}: <span className="font-semibold">{localDigits(lang, unassigned)}%</span>
            </p>
          )}
          {total > 100 && (
            <p role="alert" className="text-[11.5px] text-destructive">
              {lt(L.splitOverLimit, lang)}
            </p>
          )}
          <div className="flex justify-end gap-2">
            <Button variant="ghost" size="sm" className="press" onClick={() => onOpenChange(false)}>{t("cancel")}</Button>
            <Button size="sm" className="press" onClick={submit} disabled={saving || total > 100 || total <= 0}>{saving ? t("loading") : t("save")}</Button>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}
