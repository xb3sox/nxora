"use client";

import * as React from "react";
import { useResourceRefresh } from "@/lib/use-refresh-stream";
import { useNexora, type DealDraft } from "@/lib/store";
import { makeT, localDigits, localPercent, biText } from "@/lib/i18n";
import { api, type DealRow, type LedgerRow, type Opportunity } from "@/lib/api-client";
import { downloadCsv } from "@/lib/download";
import { currencyLabel, percentOf } from "@/lib/money";
import { cn } from "@/lib/utils";
import { SPRINGS, staggerItems, useMotionSafe } from "@/lib/motion";
import { motion } from "framer-motion";
import { StatusBadge, LoadingRows, ErrorState, EmptyState, SectionTitle, Money, Eyebrow, UserAvatar, ViewHeader, StatTile, PageContainer, hueFromString, relativeTime, statusLabels, statusDots, InlineSpinner } from "../shared";
import { Reveal, Stagger, StaggerItem } from "../motion-primitives";
import { DealDoneSheet } from "../deal-done-sheet";
import { feeAlreadyRecorded } from "@/lib/deal-done";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription } from "@/components/ui/dialog";
import { Sheet, SheetContent, SheetHeader, SheetTitle, SheetDescription } from "@/components/ui/sheet";
import { useToast } from "@/hooks/use-toast";
import { Badge } from "@/components/ui/badge";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuLabel, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { Plus, Handshake, Link2, Users, TrendingUp, ArrowUpRight, CheckCircle2, FileText, HandCoins, ChevronRight, ChevronDown, Check, Download } from "lucide-react";

const ENTRY_TYPES = ["EXPECTED", "EARNED", "PAYMENT", "PAYOUT", "ADJUSTMENT", "NOTE"] as const;

/** Pipeline board order (P1-b) — the DealRow lifecycle in workflow order:
 *  ACTIVE → WON → SETTLED, with LOST as the terminal lane. */
const PIPELINE_STAGES = ["ACTIVE", "WON", "SETTLED", "LOST"] as const;

/** One-step advance target per stage (null = terminal — no advance arrow). */
const NEXT_STAGE: Record<DealRow["status"], DealRow["status"] | null> = {
  ACTIVE: "WON",
  WON: "SETTLED",
  SETTLED: null,
  LOST: null,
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

/** "1 agreement / 3 agreements" in EN; natural Arabic plurals via arCount. */
function agreementsLabel(n: number, lang: "en" | "ar"): string {
  if (lang === "ar") return arCount(n, "اتفاقية", "اتفاقيتان", "اتفاقيات", "اتفاقية");
  return `${localDigits("en", n)} ${n === 1 ? lt(L.agreementsOne, lang) : lt(L.agreementsShort, lang)}`;
}

/** "1 deal / 3 deals" in EN; natural Arabic plurals via arCount (column arias). */
function dealsCountLabel(n: number, lang: "en" | "ar"): string {
  if (lang === "ar") return arCount(n, "صفقة", "صفقتان", "صفقات", "صفقة");
  return `${localDigits("en", n)} ${n === 1 ? lt(L.dealOne, lang) : lt(L.dealsMany, lang)}`;
}

/* ---------------- local bilingual strings (view-scoped) ---------------- */

const L = {
  bandHint: {
    en: "Live commission positions across your deal portfolio.",
    ar: "مواقف العمولات الحية عبر محفظة صفقاتك.",
  },
  unassigned: { en: "Unassigned", ar: "غير مُخصَّصة" },
  overBy: { en: "Over by", ar: "زيادة بمقدار" },
  splitComplete: { en: "Fully assigned", ar: "مُوزَّعة بالكامل" },
  splitDialogNote: {
    en: "Split the commission between participants — shares are computed from the collected amount.",
    ar: "وزّع العمولة بين المشاركين — تُحسب الحصص من المبلغ المُحصَّل.",
  },
  previewBasisNote: {
    en: "Preview = participant % × collected amount",
    ar: "المعاينة = نسبة الشريك × المبلغ المُحصَّل",
  },
  payout: { en: "Payout", ar: "صرف" },
  paidOut: { en: "Paid out", ar: "المصروف" },
  outstandingPayout: { en: "Outstanding payout", ar: "مستحق الصرف" },
  settlementHint: {
    en: "Collected → recorded → paid out. Settled = all commission paid out.",
    ar: "محصَّل ← مسجَّل ← مصروف. «مسوّاة» = صرف كامل العمولة.",
  },
  participantsHint: {
    en: "Add EARNED entries as commission is confirmed.",
    ar: "سجّل قيود «مكتسبة» عند تأكيد العمولة.",
  },
  agreementsOne: { en: "agreement", ar: "اتفاقية" },
  createDealNote: {
    en: "Create a deal — its ledger and commission tracking start here.",
    ar: "أنشئ صفقة — يبدأ من هنا سجلّها وتتبّع عمولاتها.",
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
  /* pipeline board (P1-b) */
  boardAria: { en: "Deal pipeline board", ar: "لوحة مسار الصفقات" },
  moveToStage: { en: "Move to", ar: "النقل إلى" },
  changeStage: { en: "Change stage", ar: "تغيير المرحلة" },
  stageUpdated: { en: "Stage updated", ar: "تم تحديث المرحلة" },
  totalValue: { en: "Total value", ar: "إجمالي القيمة" },
  dealOne: { en: "deal", ar: "صفقة" },
  dealsMany: { en: "deals", ar: "صفقات" },
  /* pipeline drag-and-drop (B1) — pointer-path hint; the per-card stage menu
     covers touch and keyboard, and landed moves announce via the toast */
  dragHint: { en: "Drag deals between stages", ar: "اسحب الصفقات بين المراحل" },
  /* CSV export (B2) — header action; downloads the visible board. */
  exportCsv: { en: "Export CSV", ar: "تصدير CSV" },
} as const;

function lt(map: (typeof L)[keyof typeof L], lang: "en" | "ar"): string {
  return map[lang];
}

/** Ledger-type labels the shared dictionary does not carry (PAYOUT — money
 *  actually paid out to partners); everything else falls through to the
 *  shared statusLabels. */
const ENTRY_TYPE_LABELS: Record<string, { en: string; ar: string }> = {
  PAYOUT: L.payout,
};

function entryTypeLabel(type: string, lang: "en" | "ar"): string {
  return ENTRY_TYPE_LABELS[type]?.[lang] ?? statusLabels[type]?.[lang] ?? type;
}

/* ---------------- hero money + ledger chip: shared vocabulary ----------------
   Hero amounts render through <Money hero> (muted symbol + large semibold
   amount, static by design — money never counts up); ledger type chips
   render through the shared StatusBadge + statusLabels dictionaries. */

/** Amount accent for ledger lines (EXPECTED = caution, EARNED = positive). */
const LEDGER_AMOUNT_TEXT: Record<string, string> = {
  EXPECTED: "text-amber-700 dark:text-amber-400",
  EARNED: "text-emerald-700 dark:text-emerald-400",
};

/** Ledger types that never count toward "net received". PAYOUT rows arrive
 *  at runtime even though the shared LedgerRow union pre-dates them, so this
 *  is a Set lookup rather than literal comparisons. */
const NET_RECEIVED_EXCLUDED = new Set(["EXPECTED", "NOTE", "AGREEMENT", "PAYOUT"]);

function LedgerTypeChip({ type, lang }: { type: LedgerRow["type"] | "PAYOUT"; lang: "en" | "ar" }) {
  // PAYOUT post-dates the shared dictionaries — rendered locally, inside the
  // same visual grammar as the PAYMENT statement chip.
  if (type === "PAYOUT") {
    return (
      <Badge variant="outline" className="shrink-0 gap-1.5 border-foreground/15 bg-secondary text-[11px] font-medium text-secondary-foreground">
        <HandCoins className="h-3 w-3 shrink-0" aria-hidden />
        {lt(L.payout, lang)}
      </Badge>
    );
  }
  const icon = type === "AGREEMENT" ? Handshake : type === "EARNED" ? TrendingUp : undefined;
  return <StatusBadge status={type} icon={icon} className="shrink-0" />;
}

export function DealRoomView() {
  const { lang, user, focus, clearFocus, openRecord, dealDraft, clearDealDraft } = useNexora();
  const t = makeT(lang);
  const { toast } = useToast();
  const [deals, setDeals] = React.useState<DealRow[] | null>(null);
  const [error, setError] = React.useState<string | null>(null);
  const [loading, setLoading] = React.useState(true);
  const [selected, setSelected] = React.useState<DealRow | null>(null);
  const [commission, setCommission] = React.useState<{ collectedCents: number; earnedPoolCents: number; paidOutCents: number; outstandingCents: number; perUser: Array<{ userId: string; percent: number; basis: string; entitledCents: number; user: { name: string; nameAr?: string | null; hue: number } }> } | null>(null);
  const [dialogOpen, setDialogOpen] = React.useState(false);
  const [entryOpen, setEntryOpen] = React.useState(false);
  const [splitOpen, setSplitOpen] = React.useState(false);
  /** "Deal done" sheet (D72) for the open deal. */
  const [doneOpen, setDoneOpen] = React.useState(false);
  /** One-shot New-deal prefill (accepted-match bridge / opportunities view). */
  const [dealPrefill, setDealPrefill] = React.useState<DealDraft | null>(null);
  /** In-flight CSV export (B2) — drives the button's spinner + disabled state. */
  const [exporting, setExporting] = React.useState(false);

  /* Native HTML5 drag-and-drop (B1) — a desktop pointer enhancement layered
     on the SAME moveStage path (optimistic list update + owner-only PATCH +
     toast); no duplicated API logic. Touch and keyboard keep the per-card
     stage menu and advance arrows. This state only styles the in-flight drag:
     the ghost card and the hovered lane. */
  const [drag, setDrag] = React.useState<{ id: string; from: DealRow["status"] } | null>(null);
  const [dropStage, setDropStage] = React.useState<DealRow["status"] | null>(null);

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

  // Refresh orchestrator (D34): deal/ledger changes land live.
  useResourceRefresh(["deals", "opportunities"], load);

  React.useEffect(() => {
    // Initial fetch. `loading` starts true and `error` starts null, so the
    // synchronous flag flips inside `load` are no-ops on this mount-only run;
    // the call hops to a microtask so no setState runs in the effect body
    // (react-hooks v7 set-state-in-effect) — same tick, before paint.
    queueMicrotask(() => void load());
    const timer = setInterval(() => void load(), 120_000);
    return () => clearInterval(timer);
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

  /** Stage transition from the pipeline board — stage menu, advance arrow, or
   *  drag-and-drop drop (B1); all three land here. Optimistic on the list and
   *  the open sheet, reverted on failure. Reuses the server's deal PATCH
   *  (owner-only; stamps closedAt on terminal stages) — the same
   *  endpoint/payload the API exposes for status changes, no new surface.
   *  The 'deals' refresh the route publishes lands the canonical row after. */
  const moveStage = async (deal: DealRow, status: DealRow["status"]) => {
    const prev = deal.status;
    if (status === prev) return;
    setDeals((list) => (list ?? []).map((x) => (x.id === deal.id ? { ...x, status } : x)));
    setSelected((s) => (s && s.id === deal.id ? { ...s, status } : s));
    try {
      const d = await api<{ deal: DealRow }>(`/api/deals/${deal.id}`, { method: "PATCH", json: { status } });
      // The PATCH returns the scalar row — relations live on the list copy.
      if (d.deal) {
        const saved = d.deal;
        setDeals((list) => (list ?? []).map((x) => (x.id === deal.id ? { ...x, ...saved } : x)));
        setSelected((s) => (s && s.id === deal.id ? { ...s, ...saved } : s));
      }
      toast({ title: lt(L.stageUpdated, lang), description: `${biText(lang, deal.title, deal.titleAr) ?? deal.title} — ${statusLabels[status]?.[lang] ?? status}` });
    } catch (e) {
      setDeals((list) => (list ?? []).map((x) => (x.id === deal.id ? { ...x, status: prev } : x)));
      setSelected((s) => (s && s.id === deal.id ? { ...s, status: prev } : s));
      toast({ title: t("errorTitle"), description: e instanceof Error ? e.message : String(e), variant: "destructive" });
    }
  };

  /** Drag over, one way or another (drop or cancel). dragend may never arrive
   *  on the source card — the optimistic move can unmount it first — so the
   *  drop handler clears this state itself and dragend is just a backstop. */
  const endDrag = React.useCallback(() => {
    setDrag(null);
    setDropStage(null);
  }, []);

  /** dragstart on a card — payload is the bare deal id in text/plain (the most
   *  portable flavor); ghost styling keys off `drag.id`, never the payload. */
  const onDealDragStart = React.useCallback((deal: DealRow, e: React.DragEvent<HTMLDivElement>) => {
    e.dataTransfer.effectAllowed = "move";
    e.dataTransfer.setData("text/plain", deal.id);
    setDrag({ id: deal.id, from: deal.status });
  }, []);

  // Cross-view focus: Command Center (or search) can open THIS deal's sheet.
  // Unknown ids are consumed silently — a stale focus never lingers.
  React.useEffect(() => {
    if (!focus || focus.kind !== "deal" || loading) return;
    clearFocus();
    const deal = (deals ?? []).find((d) => d.id === focus.id);
    // openDeal flips `selected` synchronously — hop to a microtask so no
    // setState runs in the effect body (react-hooks v7 set-state-in-effect);
    // same tick, before paint.
    if (deal) queueMicrotask(() => void openDeal(deal));
  }, [focus, deals, loading]);

  // Accepted-match bridge: a prefilled deal draft opens the New-deal dialog.
  React.useEffect(() => {
    if (!dealDraft) return;
    // One-shot token consumption — the setStates + store clear hop to a
    // microtask so nothing runs synchronously in the effect body
    // (react-hooks v7 set-state-in-effect); same tick, before paint.
    queueMicrotask(() => {
      setDealPrefill(dealDraft);
      setDialogOpen(true);
      clearDealDraft();
    });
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

  // Settlement = commission actually paid OUT to partners (PAYOUT entries),
  // never money collected from the counterparty (PAYMENT entries).
  const settled = !!commission && commission.earnedPoolCents > 0 && commission.paidOutCents >= commission.earnedPoolCents;

  /** CSV export (B2) — the deal list has no filters (the board shows every
   *  visible deal), so only the UI language rides the request. Blob download
   *  via the shared helper; errors surface through the view's standard toast. */
  const exportCsv = async () => {
    if (exporting || dealList.length === 0) return;
    setExporting(true);
    try {
      const params = new URLSearchParams({ lang });
      await downloadCsv(
        `/api/deals/export?${params.toString()}`,
        `nexora-deals-${new Date().toISOString().slice(0, 10)}.csv`,
        lang,
      );
    } catch (e) {
      toast({ title: t("errorTitle"), description: e instanceof Error ? e.message : String(e), variant: "destructive" });
    } finally {
      setExporting(false);
    }
  };

  return (
    <PageContainer>
      {/* Settlement band — the Deal Room header with flat KPI tiles */}
      <ViewHeader
        title={t("dealRoom")}
        sub={lt(L.bandHint, lang)}
        action={
          <>
            <Button
              size="sm"
              variant="outline"
              aria-label={lt(L.exportCsv, lang)}
              disabled={exporting || dealList.length === 0}
              className="press h-8 max-sm:h-11 shrink-0 gap-1.5 text-[13px]"
              onClick={() => void exportCsv()}
            >
              {exporting ? <InlineSpinner className="h-4 w-4" /> : <Download className="size-4" aria-hidden />}{" "}
              {lt(L.exportCsv, lang)}
            </Button>
            <Button
              size="sm"
              className="press h-8 max-sm:h-11 shrink-0 gap-1.5 text-[13px]"
              onClick={() => setDialogOpen(true)}
            >
              <Plus className="h-3.5 w-3.5" aria-hidden /> {t("newDeal")}
            </Button>
          </>
        }
      />

      {/* Pipeline board (P1-b) — the Deal Room's primary surface. One column
          per lifecycle stage in workflow order (ACTIVE → WON → SETTLED, LOST
          as the terminal lane) with Attio-style per-column value totals
          (currency-grouped, never mixed) and compact deal rows. Lanes double
          as native HTML5 drop targets (B1) — every path (drag, advance arrow,
          stage menu) routes through the same owner-only deal PATCH. */}
      <div className="mt-6">
        {error && <ErrorState message={error} onRetry={load} retryLabel={t("retry")} title={t("errorTitle")} />}
        {loading && <LoadingRows rows={3} />}
        {!loading && !error && dealList.length === 0 && (
          <EmptyState
            icon={Handshake}
            title={t("emptyDeals")}
            primary={{ label: t("newDeal"), icon: Plus, onClick: () => setDialogOpen(true) }}
          />
        )}
        {!loading && !error && dealList.length > 0 && (
          <div
            role="region"
            aria-label={lt(L.boardAria, lang)}
            tabIndex={0}
            className="nexora-scroll -mx-1 overflow-x-auto rounded-xl px-1 pb-3 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/50"
          >
            {/* Pointer users get drag-and-drop; the per-card stage menu covers
                touch and keyboard, and landed moves announce via the toast. */}
            <p className="sr-only">{lt(L.dragHint, lang)}</p>
            {/* logical flex order — the row reads right-to-left with the document dir (RTL) */}
            <div className="flex min-w-max items-start gap-4">
              {PIPELINE_STAGES.map((stage, colIdx) => {
                const stageDeals = dealList.filter((d) => d.status === stage);
                const sumEntries = Object.entries(
                  stageDeals.reduce<Record<string, number>>((acc, d) => {
                    acc[d.currency] = (acc[d.currency] ?? 0) + d.valueCents;
                    return acc;
                  }, {})
                );
                const dot = statusDots[stage];
                // Live drop target only while an internal drag is in flight and
                // the stage would actually change — the source lane never
                // lights up (a same-stage drop is a no-op, so it accepts none).
                const isDropTarget = drag !== null && dropStage === stage && stage !== drag.from;
                return (
                  <section
                    key={stage}
                    aria-label={`${statusLabels[stage]?.[lang] ?? stage} — ${dealsCountLabel(stageDeals.length, lang)}`}
                    data-stage={stage}
                    onDragOver={
                      drag && stage !== drag.from
                        ? (e) => {
                            // preventDefault accepts the drop; dropEffect sets the cursor.
                            e.preventDefault();
                            e.dataTransfer.dropEffect = "move";
                            setDropStage(stage);
                          }
                        : undefined
                    }
                    onDragLeave={(e) => {
                      // Element-to-element hops inside the lane fire dragleave
                      // too — only clear on a true lane exit.
                      if (e.relatedTarget && e.currentTarget.contains(e.relatedTarget as Node)) return;
                      setDropStage((s) => (s === stage ? null : s));
                    }}
                    onDrop={(e) => {
                      e.preventDefault();
                      const id = e.dataTransfer.getData("text/plain");
                      endDrag();
                      const deal = id ? dealList.find((d) => d.id === id) : null;
                      // Foreign payload or same lane — a quiet no-op.
                      if (!deal || deal.status === stage) return;
                      void moveStage(deal, stage);
                    }}
                    className={cn(
                      // Resting border/bg are transparent so the ring costs no
                      // layout shift when it appears (150ms color transition).
                      "w-[272px] shrink-0 rounded-xl border border-transparent transition-colors duration-150 sm:w-[296px]",
                      isDropTarget && "border-emerald-600/40 bg-emerald-600/[0.04] dark:border-emerald-400/35 dark:bg-emerald-400/[0.06]",
                    )}
                  >
                    <Reveal delay={staggerItems(colIdx, 0.05, 0.3)} y={10}>
                      {/* column header — localized stage, deal count, currency-grouped value total */}
                      <header className="mb-3 flex flex-col gap-1 px-0.5">
                        <div className="flex items-center gap-2">
                          {dot && <span aria-hidden className={cn("size-2 shrink-0 rounded-full ring-2", dot.dot, dot.halo)} />}
                          <h3 className="text-[13px] font-semibold tracking-tight">{statusLabels[stage]?.[lang] ?? stage}</h3>
                          <span className="tnum ms-auto rounded-full bg-muted px-1.5 py-0.5 text-[11px] font-medium text-muted-foreground">{localDigits(lang, stageDeals.length)}</span>
                        </div>
                        <div title={lt(L.totalValue, lang)} className="flex min-h-[16px] flex-wrap items-baseline gap-x-2 text-[12px] text-muted-foreground">
                          {sumEntries.length > 0 ? (
                            sumEntries.map(([currency, cents]) => (
                              <Money key={currency} cents={cents} currency={currency} className="text-[12px]" />
                            ))
                          ) : (
                            <span aria-hidden className="text-muted-foreground/50">—</span>
                          )}
                        </div>
                      </header>
                      <Stagger as="ul" step={0.05} className="flex flex-col gap-2">
                        {/* thin insert indicator — the lane visibly catches the card */}
                        {isDropTarget && stageDeals.length > 0 && (
                          <li aria-hidden className="h-1 rounded-full bg-emerald-600/70 dark:bg-emerald-400/70" />
                        )}
                        {stageDeals.map((d) => (
                          <StaggerItem as="li" key={d.id}>
                            <DealBoardCard
                              deal={d}
                              lang={lang}
                              isOwner={d.ownerId === user?.id}
                              onOpen={() => void openDeal(d)}
                              onMove={moveStage}
                              dragging={drag?.id === d.id}
                              onDealDragStart={onDealDragStart}
                              onDealDragEnd={endDrag}
                            />
                          </StaggerItem>
                        ))}
                        {/* empty stage — quiet dashed lane; it tints emerald while
                            it is the live drop target (the lane is the indicator) */}
                        {stageDeals.length === 0 && (
                          <li
                            aria-hidden
                            className={cn(
                              "min-h-[132px] rounded-lg border border-dashed border-border/70",
                              isDropTarget && "border-emerald-600/40 bg-emerald-600/[0.04] dark:border-emerald-400/35 dark:bg-emerald-400/[0.06]",
                            )}
                          />
                        )}
                      </Stagger>
                    </Reveal>
                  </section>
                );
              })}
            </div>
          </div>
        )}
      </div>

      <div className="hairline mt-6" />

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
                <span className="text-muted-foreground">—</span>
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
                <span className="text-muted-foreground">—</span>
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

      {/* Deal detail */}
      <Sheet open={!!selected} onOpenChange={(open) => !open && setSelected(null)}>
        <SheetContent className="w-full sm:max-w-xl overflow-y-auto nexora-scroll p-0" side={lang === "ar" ? "left" : "right"}>
          {selected && (
            <div className="space-y-6 p-5">
              <SheetHeader className="space-y-1 p-0">
                <SheetTitle dir="auto" className="tracking-tight text-[17px] leading-snug">{biText(lang, selected.title, selected.titleAr) ?? ""}</SheetTitle>
                <SheetDescription dir="auto" className="tnum text-[12px]">
                  {biText(lang, selected.counterparty, selected.counterpartyAr) ?? "—"} · <Money cents={selected.valueCents} currency={selected.currency} />
                </SheetDescription>
              </SheetHeader>

              <div className="flex flex-wrap items-center gap-2">
                <StatusBadge status={selected.status} />
                {selected.owner && <span className="text-[12px] text-muted-foreground">{t("owner")}: <span dir="auto">{biText(lang, selected.owner.name, selected.owner.nameAr) ?? ""}</span></span>}
                {/* Deal done (D72): the short sheet, for the owner of a deal still in progress
                    whose ledger holds no fee yet — it would record the whole fee a second time on
                    top of an EARNED or PAYMENT entry. Everything below stays the detailed view. */}
                {selected.status === "ACTIVE" && selected.ownerId === user?.id && !feeAlreadyRecorded(selected.ledger) && (
                  <Button data-testid="deal-done-open" size="sm" className="press ms-auto h-8 max-sm:h-11 gap-1.5 text-[12px]" onClick={() => setDoneOpen(true)}>
                    <CheckCircle2 className="h-3.5 w-3.5" aria-hidden /> {t("dealDone")}
                  </Button>
                )}
              </div>

              {/* Source opportunity — provenance chip; opens the record it came from. */}
              {selected.opportunity && (
                <button
                  type="button"
                  onClick={() => openRecord("opportunity", selected.opportunity!.id)}
                  aria-label={`${lt(L.sourceOpportunity, lang)}: ${biText(lang, selected.opportunity.title, selected.opportunity.titleAr) ?? selected.opportunity.title}`}
                  title={biText(lang, selected.opportunity.title, selected.opportunity.titleAr) ?? selected.opportunity.title}
                  className="press inline-flex max-w-full items-center gap-1.5 rounded-full border border-border bg-muted px-3 py-1.5 text-[12px] font-medium text-muted-foreground transition-colors hover:bg-accent hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/50 sm:px-2.5 sm:py-1 sm:text-[11.5px]"
                >
                  <Link2 className="size-3 shrink-0 text-primary" aria-hidden />
                  <span className="shrink-0">{lt(L.sourceOpportunity, lang)}:</span>
                  <span dir="auto" className="min-w-0 truncate">{biText(lang, selected.opportunity.title, selected.opportunity.titleAr) ?? ""}</span>
                  <ArrowUpRight className="size-2.5 shrink-0 opacity-60 rtl:-scale-x-100" aria-hidden />
                </button>
              )}

              {/* Summary — the commission settlement document (hairline financial-statement treatment) */}
              {commission && (
                <section aria-label={lt(L.summary, lang)}>
                  <SectionTitle eyebrow={lt(L.summary, lang)} title={t("commissionSummary")} className="pb-2.5" />
                  <Reveal className="mt-3">
                    <div className="overflow-hidden rounded-xl border border-border bg-card elev-1">
                      {/* document masthead — heavy rule + settlement stamp */}
                      <div className="flex items-center justify-between gap-3 border-b border-foreground/15 bg-muted/40 px-4 py-2.5">
                        <Eyebrow>
                          {lt(L.settlementDoc, lang)}
                        </Eyebrow>
                        <span
                          title={lt(L.settlementHint, lang)}
                          className={cn(
                            "inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-[11px] font-medium",
                            settled
                              ? "border-emerald-600/25 bg-emerald-600/10 text-emerald-700 dark:text-emerald-400"
                              : "border-amber-500/30 bg-amber-500/10 text-amber-700 dark:text-amber-400"
                          )}
                        >
                          <span
                            aria-hidden
                            className={cn(
                              "size-1.5 rounded-full",
                              settled ? "bg-emerald-600" : "bg-amber-500 motion-safe:animate-pulse"
                            )}
                          />
                          {settled ? lt(L.settledChip, lang) : lt(L.openChip, lang)}
                        </span>
                      </div>

                      {/* settlement figures — 2×2 statement grid at the 26px stat tier;
                          amounts wrap (symbol above value) on very narrow sheets instead of colliding */}
                      <div className="grid grid-cols-2 px-3 py-3.5">
                        <div className="min-w-0 border-b border-e border-border px-2.5 pb-3.5">
                          <Eyebrow>{t("collected")}</Eyebrow>
                          <p className="tnum mt-2 text-[26px] font-semibold leading-tight tracking-tight text-foreground">
                            <Money cents={commission.collectedCents} currency={selected.currency} className="flex-wrap" />
                          </p>
                        </div>
                        <div className="min-w-0 border-b border-border px-2.5 pb-3.5">
                          <Eyebrow>{t("earned")}</Eyebrow>
                          <p className="tnum mt-2 text-[26px] font-semibold leading-tight tracking-tight text-foreground">
                            <Money cents={commission.earnedPoolCents} currency={selected.currency} className="flex-wrap" />
                          </p>
                        </div>
                        <div className="min-w-0 border-e border-border px-2.5 pt-3.5">
                          <Eyebrow>{lt(L.paidOut, lang)}</Eyebrow>
                          <p className="tnum mt-2 text-[26px] font-semibold leading-tight tracking-tight text-foreground">
                            <Money cents={commission.paidOutCents} currency={selected.currency} className="flex-wrap" />
                          </p>
                        </div>
                        <div className="min-w-0 px-2.5 pt-3.5">
                          <Eyebrow>{lt(L.outstandingPayout, lang)}</Eyebrow>
                          <p className="tnum mt-2 text-[26px] font-semibold leading-tight tracking-tight text-foreground">
                            <Money
                              cents={Math.max(0, commission.outstandingCents)}
                              currency={selected.currency}
                              className={cn("flex-wrap", commission.outstandingCents > 0 ? "text-amber-700 dark:text-amber-400" : undefined)}
                            />
                          </p>
                        </div>
                      </div>

                      {/* how to read this statement */}
                      <p className="border-t border-border px-4 py-2.5 text-[11px] leading-relaxed text-muted-foreground">
                        {lt(L.settlementHint, lang)}
                      </p>

                      {commission.perUser.length > 0 && (
                        <div className="border-t border-border p-4 pt-3">
                          <Eyebrow className="mb-1 flex items-center gap-1.5">
                            <Users className="h-3 w-3" aria-hidden /> {lt(L.participants, lang)}
                          </Eyebrow>
                          <p className="mb-1 text-[11px] leading-relaxed text-muted-foreground">{lt(L.participantsHint, lang)}</p>
                          <ul className="divide-y divide-border">
                            {commission.perUser.map((pu) => (
                              <li key={pu.userId} className="flex items-center gap-2.5 py-2 text-[13px] text-foreground/90">
                                <UserAvatar name={biText(lang, pu.user.name, pu.user.nameAr) ?? pu.user.name} hue={pu.user.hue} size={22} />
                                <span dir="auto" className="min-w-0 flex-1 truncate">{biText(lang, pu.user.name, pu.user.nameAr) ?? ""}</span>
                                <span className="tnum shrink-0 rounded-full bg-muted px-1.5 py-0.5 text-[11px] font-medium text-muted-foreground">{localPercent(lang, pu.percent)}</span>
                                <span className="max-w-[144px] shrink-0 truncate text-end tracking-tight">
                                  <Money cents={pu.entitledCents} currency={selected.currency} className="text-[13px]" />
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
                  <SectionTitle eyebrow={t("commissionAgreements")} title={agreementsLabel(selected.agreements.length, lang)} className="pb-2.5" />
                  <ul className="mt-3 flex flex-wrap gap-1.5">
                    {selected.agreements.map((a) => (
                      <li
                        key={a.id}
                        className="inline-flex items-center gap-1.5 rounded-full border border-emerald-600/25 bg-emerald-600/10 px-2 py-0.5 text-[11px] font-medium text-emerald-700 dark:text-emerald-400"
                      >
                        <UserAvatar name={biText(lang, a.user.name, a.user.nameAr) ?? a.user.name} hue={a.user.hue} size={16} />
                        <span dir="auto" className="max-w-[140px] truncate">{biText(lang, a.user.name, a.user.nameAr) ?? ""}</span>
                        <span className="tnum font-semibold">{localPercent(lang, a.percent)}</span>
                        <span className="text-emerald-700/70 dark:text-emerald-400/70">· {basisLabel(a.basis, lang)}</span>
                      </li>
                    ))}
                  </ul>
                  <p className="mt-1.5 text-[11px] text-muted-foreground">{lt(L.splitBasis, lang)}: {basisLabel(selected.agreements[0]?.basis, lang)}</p>
                </section>
              )}

              {/* Ledger — append-only financial document */}
              <section aria-label={t("ledger")}>
                {/* The immutability note lives once — in the append-entry dialog
                    where the commitment is actually made (say it once). */}
                <SectionTitle eyebrow={lt(L.ledger, lang)} title={t("ledger")} className="pb-2.5" />
                <div className="mt-3 overflow-hidden rounded-xl border border-border bg-card elev-1">
                  {(selected.ledger ?? []).length > 0 && (
                    <div className="flex items-center justify-between border-b border-border bg-muted/40 px-3 py-2">
                      <Eyebrow>{lt(L.entriesLabel, lang)}</Eyebrow>
                      <span className="tnum text-[11px] font-medium text-muted-foreground">
                        {lang === "ar" ? arCount((selected.ledger ?? []).length, "قيد واحد", "قيدان", "قيود", "قيدًا") : `${localDigits(lang, (selected.ledger ?? []).length)} ${lt(L.entriesWord, lang)}`}
                      </span>
                    </div>
                  )}
                  <ul className="divide-y divide-border">
                    {(selected.ledger ?? []).map((e, idx) => {
                      const amountTone = LEDGER_AMOUNT_TEXT[e.type];
                      const hasAmount = e.type !== "AGREEMENT" && e.type !== "NOTE";
                      return (
                        <li key={e.id} className="flex items-start gap-3 px-3 py-2.5 transition-colors hover:bg-accent/50">
                          {/* statement line number — the ledger reads as a numbered financial document */}
                          <span aria-hidden className="tnum w-5 shrink-0 select-none self-start pt-0.5 text-end font-mono text-[11px] text-muted-foreground/50">
                            {localDigits(lang, String(idx + 1).padStart(2, "0"))}
                          </span>
                          <LedgerTypeChip type={e.type} lang={lang} />
                          <div className="min-w-0 flex-1">
                            <p dir="auto" className="break-words text-[13px] leading-snug">{biText(lang, e.note, e.noteAr) ?? entryTypeLabel(e.type, lang)}</p>
                            <p className="mt-1 flex items-center gap-1.5 text-[11px] text-muted-foreground">
                              {e.actor && (
                                <span className="shrink-0">
                                  <UserAvatar name={biText(lang, e.actor.name, e.actor.nameAr) ?? e.actor.name} hue={hueFromString(e.actor.name)} size={15} />
                                </span>
                              )}
                              <time
                                dateTime={e.createdAt}
                                title={new Date(e.createdAt).toLocaleString(lang === "ar" ? "ar-SA" : "en-US", { calendar: "gregory", dateStyle: "medium", timeStyle: "short" })}
                                className="tnum truncate"
                              >
                                {relativeTime(e.createdAt, lang)}
                              </time>
                              {e.actor && <span dir="auto" className="truncate">{" ·\u00A0"}{biText(lang, e.actor.name, e.actor.nameAr) ?? ""}</span>}
                            </p>
                          </div>
                          {hasAmount && (
                            <span className={cn("tnum shrink-0 text-end text-[13px] font-semibold", amountTone)}>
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
      {selected && (
        <DealDoneSheet
          open={doneOpen}
          onOpenChange={setDoneOpen}
          draft={null}
          deal={selected}
          onSaved={() => { openDeal(selected); load(); }}
          onDetails={() => { openDeal(selected); load(); }}
        />
      )}
      {selected && <LedgerEntryDialog open={entryOpen} onOpenChange={setEntryOpen} dealId={selected.id} currency={selected.currency} onDone={() => { openDeal(selected); load(); }} />}
      {selected && <SplitDialog key={selected.id} open={splitOpen} onOpenChange={setSplitOpen} deal={selected} onDone={() => { openDeal(selected); load(); }} />}
    </PageContainer>
  );
}

/** Running-total footer for the ledger: earned + payments − adjustments, deal currency only. */
function LedgerFooter({ ledger, currency, lang }: { ledger: LedgerRow[]; currency: string; lang: "en" | "ar" }) {
  const safe = useMotionSafe();
  // Net received = earned + payments − adjustments. PAYOUT is money leaving
  // the deal (paid to partners) — excluded from "received"; it is reported
  // in the settlement statement instead.
  const total = ledger
    .filter((e) => e.currency === currency && !NET_RECEIVED_EXCLUDED.has(e.type))
    .reduce((sum, e) => sum + (e.type === "ADJUSTMENT" ? -e.amountCents : e.amountCents), 0);
  return (
    <div className="border-t-2 border-foreground/20 bg-muted/40 px-3 py-2.5">
      {/* grand total under a heavy rule — single hairline below */}
      <div className="flex items-end justify-between gap-3 pb-2.5">
        <Eyebrow as="span">{lt(L.netReceived, lang)}</Eyebrow>
        <span className="tracking-tight tnum text-[17px] font-semibold leading-none">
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
      <p className="mt-2 text-[11px] leading-relaxed text-muted-foreground">{lt(L.netReceivedHint, lang)}</p>
    </div>
  );
}

/** Compact pipeline card (P1-b) — a row, not a giant card: title, value, a
 *  quiet age chip and the counterpart's face. The advance arrow is one click
 *  to the next stage; the dropdown opens the full ladder (incl. LOST/reopen);
 *  owners can also drag the card to a lane (B1). Every path routes through
 *  `moveStage` — the owner-only deal PATCH. */
function DealBoardCard({ deal, lang, isOwner, onOpen, onMove, dragging, onDealDragStart, onDealDragEnd }: {
  deal: DealRow;
  lang: "en" | "ar";
  isOwner: boolean;
  onOpen: () => void;
  onMove: (deal: DealRow, status: DealRow["status"]) => void;
  /** True while this card is the in-flight HTML5 drag source (ghost styling). */
  dragging?: boolean;
  onDealDragStart?: (deal: DealRow, e: React.DragEvent<HTMLDivElement>) => void;
  onDealDragEnd?: () => void;
}) {
  const t = makeT(lang);
  const title = biText(lang, deal.title, deal.titleAr) ?? "";
  const next = NEXT_STAGE[deal.status];
  // Counterpart leads; deals without one fall back to the owner so every card
  // carries a face. Plain-string names get a deterministic hue.
  const faceName = biText(lang, deal.counterparty, deal.counterpartyAr) ?? biText(lang, deal.owner?.name, deal.owner?.nameAr) ?? "";
  const faceHue = deal.counterparty ? hueFromString(deal.counterparty) : (deal.owner?.hue ?? 220);
  // Terminal cards age from closedAt; active ones from creation. (No DueChip:
  // deals carry no due date — createdAt/closedAt would read as false alarms.)
  const dateIso = deal.status !== "ACTIVE" && deal.closedAt ? deal.closedAt : deal.createdAt;
  // Native drag is owner-only — the same gate as the stage controls (the deal
  // PATCH is owner-only; a non-owner drop would only bounce back).
  const draggable = isOwner && !!onDealDragStart;
  return (
    // #26 (axe nested-interactive): the card is no longer a role="button"
    // wrapping the stage buttons. The title is the keyboard/AT button; a
    // pointer click anywhere on the card still opens it.
    <div
      data-deal-id={deal.id}
      draggable={draggable}
      onDragStart={draggable ? (e) => onDealDragStart(deal, e) : undefined}
      onDragEnd={draggable ? onDealDragEnd : undefined}
      onClick={onOpen}
      className={cn(
        "group flex w-full cursor-pointer flex-col gap-2.5 rounded-lg border border-border bg-card p-3 text-start transition hover:bg-accent/50 has-[[data-deal-open]:focus-visible]:ring-2 has-[[data-deal-open]:focus-visible]:ring-ring/50",
        dragging
          ? // In-flight source: the browser carries the snapshot; the seat the
            // card leaves reads as a dashed, gently lifted ghost. No transform
            // under reduced motion — opacity carries the state alone.
            "elev-2 border-dashed opacity-60 motion-safe:scale-[1.02]"
          : "elev-1 elev-hover",
      )}
    >
      {/* row 1 — title + stage controls (owner-only, revealed on hover/focus) */}
      <div className="flex items-start gap-1.5">
        <button
          type="button"
          data-deal-open
          dir="auto"
          title={title || deal.title}
          onClick={(e) => {
            e.stopPropagation();
            onOpen();
          }}
          aria-label={`${title || deal.title} — ${t("counterparty")}: ${biText(lang, deal.counterparty, deal.counterpartyAr) ?? deal.counterparty ?? "—"}`}
          className="min-w-0 flex-1 truncate text-start text-[13px] font-semibold leading-snug focus-visible:outline-none"
        >
          {title}
        </button>
        {isOwner && (
          <span className="flex shrink-0 items-center gap-0.5">
            {next && (
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  onMove(deal, next);
                }}
                aria-label={`${lt(L.moveToStage, lang)} ${statusLabels[next]?.[lang] ?? next}`}
                title={`${lt(L.moveToStage, lang)} ${statusLabels[next]?.[lang] ?? next}`}
                className="press grid size-6 place-items-center rounded-md text-muted-foreground opacity-0 transition-opacity duration-200 hover:bg-accent hover:text-foreground focus-visible:opacity-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/50 group-hover:opacity-100"
              >
                <ChevronRight className="h-3.5 w-3.5 rtl:-scale-x-100" aria-hidden />
              </button>
            )}
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <button
                  type="button"
                  onClick={(e) => e.stopPropagation()}
                  aria-label={`${lt(L.changeStage, lang)} — ${title || deal.title}`}
                  title={lt(L.changeStage, lang)}
                  className="press grid size-6 place-items-center rounded-md text-muted-foreground opacity-0 transition-opacity duration-200 hover:bg-accent hover:text-foreground focus-visible:opacity-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/50 group-hover:opacity-100"
                >
                  <ChevronDown className="h-3.5 w-3.5" aria-hidden />
                </button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end" className="w-44">
                <DropdownMenuLabel className="text-[12px] text-muted-foreground">{lt(L.changeStage, lang)}</DropdownMenuLabel>
                {PIPELINE_STAGES.map((s) => (
                  <DropdownMenuItem key={s} disabled={s === deal.status} onClick={() => onMove(deal, s)} className="gap-2 text-[13px]">
                    <span aria-hidden className={cn("size-1.5 shrink-0 rounded-full ring-2", statusDots[s]?.dot, statusDots[s]?.halo)} />
                    <span dir="auto" className="flex-1">{statusLabels[s]?.[lang] ?? s}</span>
                    {s === deal.status && <Check className="size-3.5 shrink-0 text-muted-foreground" aria-hidden />}
                  </DropdownMenuItem>
                ))}
              </DropdownMenuContent>
            </DropdownMenu>
          </span>
        )}
      </div>
      {/* row 2 — value, age, face */}
      <div className="flex min-w-0 items-center gap-2">
        <Money cents={deal.valueCents} currency={deal.currency} className="text-[13px]" />
        <time
          dateTime={dateIso}
          title={new Date(dateIso).toLocaleString(lang === "ar" ? "ar-SA" : "en-US", { calendar: "gregory", dateStyle: "medium" })}
          className="tnum ms-auto shrink-0 text-[11px] text-muted-foreground"
        >
          {relativeTime(dateIso, lang)}
        </time>
        {faceName && (
          <span className="shrink-0" title={faceName}>
            <UserAvatar name={faceName} hue={faceHue} size={22} />
          </span>
        )}
      </div>
    </div>
  );
}

function NewDealDialog({ open, onOpenChange, prefill, onCreated }: { open: boolean; onOpenChange: (v: boolean) => void; prefill: DealDraft | null; onCreated: () => void }) {
  const { lang } = useNexora();
  const t = makeT(lang);
  const { toast } = useToast();
  const [saving, setSaving] = React.useState(false);
  const [form, setForm] = React.useState({ title: "", titleAr: "", counterparty: "", counterpartyAr: "", value: "", currency: "SAR", opportunityId: "" });
  const [opportunities, setOpportunities] = React.useState<Opportunity[]>([]);

  // Every open starts from a known state: prefilled (accepted match) or
  // blank. Applied during render on (open, prefill) transitions — react-hooks
  // v7 set-state-in-effect — with the same semantics the effect had (fresh
  // form on every open, re-prefill if the draft swaps while open).
  const [applied, setApplied] = React.useState<{ open: boolean; prefill: DealDraft | null } | null>(null);
  if (applied === null || applied.open !== open || applied.prefill !== prefill) {
    setApplied({ open, prefill });
    if (open) {
      setForm(
        prefill
          ? {
              title: prefill.title ?? "",
              titleAr: prefill.titleAr ?? "",
              counterparty: prefill.counterparty ?? "",
              counterpartyAr: prefill.counterpartyAr ?? "",
              value: prefill.value ?? "",
              currency: prefill.currency ?? "SAR",
              opportunityId: prefill.opportunityId ?? "",
            }
          : { title: "", titleAr: "", counterparty: "", counterpartyAr: "", value: "", currency: "SAR", opportunityId: "" }
      );
    }
  }

  React.useEffect(() => {
    if (!open) return;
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
          titleAr: form.titleAr || null,
          counterparty: form.counterparty || null,
          counterpartyAr: form.counterpartyAr || null,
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
      setForm({ title: "", titleAr: "", counterparty: "", counterpartyAr: "", value: "", currency: "SAR", opportunityId: "" });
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
          <DialogDescription className="text-[13px]">{lt(L.createDealNote, lang)}</DialogDescription>
        </DialogHeader>
        <div className="space-y-3.5">
          <div className="space-y-1.5">
            <Label className="text-[13px]">{t("name")} *</Label>
            <Input value={form.title} onChange={(e) => setForm((f) => ({ ...f, title: e.target.value }))} className="h-9 text-[13px]" dir="auto" />
          </div>
          <div className="space-y-1.5">
            <Label className="text-[13px]">{t("counterparty")}</Label>
            <Input value={form.counterparty} onChange={(e) => setForm((f) => ({ ...f, counterparty: e.target.value }))} className="h-9 text-[13px]" dir="auto" />
          </div>
          <div className="space-y-1.5">
            <Label className="text-[13px]">{t("linkOpportunity")}</Label>
            <Select value={form.opportunityId || "none"} onValueChange={(v) => setForm((f) => ({ ...f, opportunityId: v === "none" ? "" : v }))}>
              <SelectTrigger className="h-9 text-[13px]" aria-label={t("linkOpportunity")}><SelectValue /></SelectTrigger>
              <SelectContent>
                <SelectItem value="none">{t("selectOpportunityNone")}</SelectItem>
                {opportunities.map((o) => <SelectItem key={o.id} value={o.id}>{biText(lang, o.title, o.titleAr) ?? ""}</SelectItem>)}
              </SelectContent>
            </Select>
          </div>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div className="space-y-1.5">
              <Label className="text-[13px]">{t("dealValue")}</Label>
              <Input type="number" min="0" value={form.value} onChange={(e) => setForm((f) => ({ ...f, value: e.target.value }))} className="tnum h-9 text-[13px]" aria-label={t("dealValue")} />
              {/* live formatted preview — the input stays raw, the money reads human */}
              {Number(form.value) > 0 && (
                <p className="tnum text-[11.5px] text-muted-foreground">
                  ≈ <Money cents={Math.round(Number(form.value) * 100)} currency={form.currency} className="text-[11.5px]" />
                </p>
              )}
            </div>
            <div className="space-y-1.5">
              <Label className="text-[13px]">{t("currency")}</Label>
              <Select value={form.currency} onValueChange={(v) => setForm((f) => ({ ...f, currency: v }))}>
                <SelectTrigger className="h-9 text-[13px]"><SelectValue /></SelectTrigger>
                <SelectContent>{currencyOptions.map((c) => <SelectItem key={c} value={c}>{currencyLabel(c, lang === "ar" ? "ar" : "en")}</SelectItem>)}</SelectContent>
              </Select>
            </div>
          </div>
          <div className="flex justify-end gap-2">
            <Button variant="ghost" size="sm" className="press" onClick={() => onOpenChange(false)}>{t("cancel")}</Button>
            <Button size="sm" className="press" onClick={submit} disabled={saving}>{saving ? <><InlineSpinner className="h-3.5 w-3.5" /> {t("loading")}</> : t("create")}</Button>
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
      toast({ title: t("appendEntry"), description: `${entryTypeLabel(type, lang)} ${t("entryRecorded")}` });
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
          <DialogDescription className="text-[13px]">{t("immutableNote")}</DialogDescription>
        </DialogHeader>
        <div className="space-y-3.5">
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div className="space-y-1.5">
              <Label className="text-[13px]">{t("entryType")}</Label>
              <Select value={type} onValueChange={setType}>
                <SelectTrigger className="h-9 text-[13px]"><SelectValue /></SelectTrigger>
                <SelectContent>{ENTRY_TYPES.map((ty) => <SelectItem key={ty} value={ty}>{entryTypeLabel(ty, lang)}</SelectItem>)}</SelectContent>
              </Select>
            </div>
            <div className="space-y-1.5">
              <Label className="text-[13px]">{t("amount")} ({currencyLabel(currency, lang === "ar" ? "ar" : "en")})</Label>
              <Input type="number" min="0" value={amount} onChange={(e) => setAmount(e.target.value)} className="tnum h-9 text-[13px]" disabled={type === "NOTE"} />
            </div>
          </div>
          <div className="space-y-1.5">
            <Label className="text-[13px]">{t("note")}</Label>
            <Input value={note} onChange={(e) => setNote(e.target.value)} className="h-9 text-[13px]" placeholder={t("ledgerNotePlaceholder")} />
          </div>
          <div className="flex justify-end gap-2">
            <Button variant="ghost" size="sm" className="press" onClick={() => onOpenChange(false)}>{t("cancel")}</Button>
            <Button size="sm" className="press" onClick={submit} disabled={saving}>{saving ? <><InlineSpinner className="h-3.5 w-3.5" /> {t("loading")}</> : t("save")}</Button>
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
    deal.participants.map((p) => ({
      userId: p.userId,
      // Sole participant defaults to the whole commission; existing agreements always win.
      percent: deal.agreements.find((a) => a.userId === p.userId)?.percent ?? (deal.participants.length === 1 ? 100 : 0),
    }))
  );
  const [saving, setSaving] = React.useState(false);
  const total = splits.reduce((s, x) => s + Number(x.percent || 0), 0);
  const unassigned = Math.max(0, 100 - total);
  const over = Math.max(0, total - 100);
  // Entitlement preview basis mirrors the settlement statement (collected + adjustments).
  const basisCents = (deal.ledger ?? []).reduce(
    (sum, e) => sum + (e.type === "PAYMENT" || e.type === "ADJUSTMENT" ? e.amountCents : 0),
    0
  );

  const submit = async () => {
    setSaving(true);
    try {
      await api(`/api/deals/${deal.id}/ledger`, { method: "PUT", json: { splits } });
      // The remainder is part of the contract — say it out loud on partial saves.
      toast({
        title: t("commissionAgreements"),
        description:
          total < 100
            ? `${t("splitSaved")} (${localPercent(lang, total)} · ${lt(L.unassigned, lang)} ${localPercent(lang, unassigned)})`
            : `${t("splitSaved")} (${localPercent(lang, total)})`,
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
          <DialogDescription className="text-[13px]">{lt(L.splitDialogNote, lang)}</DialogDescription>
        </DialogHeader>
        <div className="space-y-3">
          {splits.map((s, i) => {
            const p = deal.participants.find((x) => x.userId === s.userId);
            return (
              <div key={s.userId} className="space-y-1">
                <div className="flex items-center gap-3">
                  {p && <UserAvatar name={biText(lang, p.user.name, p.user.nameAr) ?? p.user.name} hue={p.user.hue} size={26} />}
                  <span dir="auto" className="min-w-0 flex-1 truncate text-[13px]">{biText(lang, p?.user.name, p?.user.nameAr) ?? ""}</span>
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
                {/* live entitlement preview — split % × collected amount */}
                <p className="tnum ps-9 text-[11.5px] text-muted-foreground" title={lt(L.previewBasisNote, lang)}>
                  ≈ <Money cents={percentOf(basisCents, Math.max(0, Number(s.percent) || 0))} currency={deal.currency} className="text-[11.5px]" />
                </p>
              </div>
            );
          })}
          <p className="tnum text-[12px] text-muted-foreground">
            {t("total")}: <span className="font-semibold">{localPercent(lang, total)}</span>
          </p>
          {/* One coherent state at a time — never contradictory strings. This
              line is also WHY Save is disabled; it sits right beside the button. */}
          {total < 100 && (
            <p className="tnum text-[12px] text-amber-700 dark:text-amber-400" aria-live="polite">
              {lt(L.unassigned, lang)}: <span className="font-semibold">{localPercent(lang, unassigned)}</span>
            </p>
          )}
          {total > 100 && (
            <p role="alert" className="tnum text-[12px] text-destructive">
              {lt(L.overBy, lang)}: <span className="font-semibold">{localPercent(lang, over)}</span>
            </p>
          )}
          {total === 100 && (
            <p className="flex items-center gap-1 text-[11.5px] text-emerald-700 dark:text-emerald-400">
              <CheckCircle2 className="size-3.5" aria-hidden /> {lt(L.splitComplete, lang)}
            </p>
          )}
          <div className="flex justify-end gap-2">
            <Button variant="ghost" size="sm" className="press" onClick={() => onOpenChange(false)}>{t("cancel")}</Button>
            <Button size="sm" className="press" onClick={submit} disabled={saving || total > 100 || total <= 0}>{saving ? <><InlineSpinner className="h-3.5 w-3.5" /> {t("loading")}</> : t("save")}</Button>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}
