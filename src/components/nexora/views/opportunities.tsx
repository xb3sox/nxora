"use client";

import * as React from "react";
import { useResourceRefresh } from "@/lib/use-refresh-stream";
import { useNexora, type OpportunityDraft, type DealDraft } from "@/lib/store";
import { makeT, localDigits, localPercent, biText, timelineLabel, placeListLabel, sourceLabel, TIMELINE_OPTIONS, type Lang } from "@/lib/i18n";
import { api, type Opportunity, type EvidenceRow, type TaskRow, type Person, type ScopedMatchRow } from "@/lib/api-client";
import { downloadCsv } from "@/lib/download";
import { harajListingUrl } from "@/lib/listings/haraj-url";
import { harajOutreach } from "@/lib/listings/outreach";
import { harajReason } from "@/lib/listings/rank";
import { isOutreachState, notInterestedLast, outreachAfterSend, type OutreachState } from "@/lib/match-outreach";
import { currencyLabel } from "@/lib/money";
import { cn } from "@/lib/utils";
import { Reveal, Stagger, StaggerItem } from "../motion-primitives";
import {
  StatusBadge,
  PriorityBadge,
  OriginBadge,
  ErrorState,
  EmptyState,
  KV,
  UserAvatar,
  InlineSpinner,
  ViewHeader,
  Segmented,
  LoadingCards,
  PageContainer,
  FormSection,
  ScoreRing,
  Money,
  Eyebrow,
  Chip,
  hueFromString,
  relativeTime,
  statusLabels,
  statusDots,
  priorityLabels,
} from "../shared";
import { NewRequestSheet } from "../new-request-sheet";
import { DealDoneSheet } from "../deal-done-sheet";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Switch } from "@/components/ui/switch";
import { Checkbox } from "@/components/ui/checkbox";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription } from "@/components/ui/dialog";
import { Sheet, SheetContent, SheetHeader, SheetTitle, SheetDescription } from "@/components/ui/sheet";
import {
  AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription,
  AlertDialogFooter, AlertDialogHeader, AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { useToast } from "@/hooks/use-toast";
import {
  AlertTriangle,
  Archive,
  ArrowUpRight,
  Banknote,
  CalendarClock,
  Check,
  Copy,
  Download,
  ExternalLink,
  Flag,
  Handshake,
  History,
  ListChecks,
  MapPin,
  MessageCircle,
  ChevronDown,
  Pencil,
  Plus,
  SlidersHorizontal,
  Search,
  ShieldCheck,
  Sparkles,
  Target,
  Trash2,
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
/** Match-summary chip (opportunity sheet) — "Matches: 3 · best 80/100";
 *  counts in Arabic-Indic digits in AR. */
function matchSummaryLabel(count: number, best: number, lang: Lang): string {
  if (lang === "ar") return `المطابقات: ${localDigits("ar", count)} · الأفضل ${localDigits("ar", best)} من ${localDigits("ar", 100)}`;
  return `Matches: ${count} · best ${best}/100`;
}
const MATCH_CHIP_TITLE: { en: string; ar: string } = { en: "Jump to matches", ar: "الانتقال إلى المطابقات" };
/* CSV export (B2) — header action; downloads the CURRENT filtered list. */
const EXPORT_CSV: { en: string; ar: string } = { en: "Export CSV", ar: "تصدير CSV" };

/* ---------- Bulk selection (design audit #8 — Origin-UI row pattern) ---------- */
/** "3 selected" / "تم تحديد ٣" — count line for the bulk bar + dialogs. */
function selectedLine(n: number, lang: Lang): string {
  return lang === "ar" ? `تم تحديد ${localDigits("ar", n)}` : `${n} selected`;
}
const BULK_ARCHIVE_DONE: { en: string; ar: string } = { en: "Archived", ar: "تمت الأرشفة" };
const BULK_DELETE_DONE: { en: string; ar: string } = { en: "Deleted", ar: "تم الحذف" };
/** Honest partial-result description — "2 of 5 archived" when shared records 403. */
function bulkResultLine(verb: { en: string; ar: string }, ok: number, total: number, lang: Lang): string {
  const n = (x: number) => localDigits(lang, x);
  if (lang === "ar") return ok === total ? `${verb.ar} ${n(ok)}` : `${verb.ar} ${n(ok)} من ${n(total)}`;
  return ok === total ? `${n(ok)} ${verb.en}` : `${n(ok)} of ${n(total)} ${verb.en}`;
}

/** Duplicate-title soft warning — bilingual, date pre-localized by the caller. */
function dupTitleWarning(dateLabel: string, lang: Lang): string {
  return lang === "ar"
    ? `توجد فرصة بهذا العنوان بالفعل — أُنشئت في ${dateLabel}. تابع فقط إذا كان ذلك مقصودًا.`
    : `An opportunity with this title already exists — created ${dateLabel}. Continue only if this is intentional.`;
}
const DUP_ACK_LABEL: { en: string; ar: string } = { en: "Continue anyway", ar: "المتابعة على أي حال" };
/** Outreach state → dictionary key (D72). */
const OUTREACH_LABEL = { SENT: "outreachSent", INTERESTED: "outreachInterested", NOT_INTERESTED: "outreachNotInterested" } as const;

/** Medium Gregorian date — the app's standard date treatment (ar-SA stays Gregorian). */
function mediumDate(iso: string, lang: Lang): string {
  return new Date(iso).toLocaleDateString(lang === "ar" ? "ar-SA" : "en-US", { calendar: "gregory", dateStyle: "medium" });
}

/* ---------- Local building blocks ---------- */

/** updatedAt, newest first — the list's default order. */
function byUpdatedDesc(a: Opportunity, b: Opportunity): number {
  return (Date.parse(b.updatedAt) || 0) - (Date.parse(a.updatedAt) || 0);
}

/** Category chip — neutral by design: color is reserved for status, so every
 *  category (buyer, seller, investor…) reads with the same grammar. */
function CategoryChip({ label }: { label: string }) {
  return <Chip>{label}</Chip>;
}

export function OpportunitiesView() {
  const { lang, user, focus, clearFocus, oppDraft, clearOppDraft, startDealDraft, openRecord } = useNexora();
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
  const [detail, setDetail] = React.useState<{ evidence: EvidenceRow[]; tasks: TaskRow[]; matches: ScopedMatchRow[] } | null>(null);
  const [detailError, setDetailError] = React.useState<string | null>(null);
  const [deleteOpen, setDeleteOpen] = React.useState(false);
  const [deleting, setDeleting] = React.useState(false);
  /** In-flight CSV export (B2) — drives the button's spinner + disabled state. */
  const [exporting, setExporting] = React.useState(false);
  const [dialogOpen, setDialogOpen] = React.useState(false);
  const [editing, setEditing] = React.useState<Opportunity | null>(null);
  const [prefill, setPrefill] = React.useState<OpportunityDraft | null>(null);
  /* Bulk selection (audit #8) — mode-gated: zero chrome until the partner
   *  taps Select, then a quiet checkbox rail + floating bulk bar. */
  const [selectMode, setSelectMode] = React.useState(false);
  /** Phone-only: status/category/sort/export/select live in one sheet (#57). */
  const [filtersOpen, setFiltersOpen] = React.useState(false);
  const [selectedIds, setSelectedIds] = React.useState<Set<string>>(() => new Set());
  const [bulkBusy, setBulkBusy] = React.useState<"archive" | "delete" | null>(null);
  const [bulkDeleteOpen, setBulkDeleteOpen] = React.useState(false);
  /** "New request" sheet (D71) — the one-form capture of what a contact wants. */
  const [requestOpen, setRequestOpen] = React.useState(false);
  /** Pair key of the match decision in flight — its buttons are disabled meanwhile. */
  const [decidingKey, setDecidingKey] = React.useState<string | null>(null);
  /** Monotonic token so a stale detail fetch can never paint the wrong sheet. */
  const detailReq = React.useRef(0);
  /** "Deal done" sheet (D72) — the draft of the accepted match it was opened from. */
  const [dealDoneDraft, setDealDoneDraft] = React.useState<DealDraft | null>(null);
  const [dealDoneOpen, setDealDoneOpen] = React.useState(false);
  /** Scroll target for the match-summary chip — jumps the sheet to MATCHES. */
  const matchesRef = React.useRef<HTMLDivElement>(null);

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
    // `setOpps` is listed for react-hooks v7 preserve-manual-memoization: the
    // compiler infers it as a dependency (it is also referenced by the
    // onUpdated prop passed to the form dialog below). React guarantees the
    // setter identity is stable, so this never changes `load`'s identity.
  }, [setOpps]);

  // Refresh orchestrator (D34): shared-record changes (both partners)
  // refresh the list live; the 2-min safety poll covers a dead stream.
  useResourceRefresh(["opportunities", "contacts"], load);

  React.useEffect(() => {
    // Initial fetch. `loading` starts true and `error` starts null, so the
    // synchronous flag flips inside `load` are no-ops on this mount-only run;
    // the call hops to a microtask so no setState runs in the effect body
    // (react-hooks v7 set-state-in-effect) — same tick, before paint.
    queueMicrotask(() => void load());
    const timer = setInterval(() => void load(), 120_000);
    return () => clearInterval(timer);
  }, [load]);

  const openDetail = React.useCallback(async (o: Opportunity) => {
    const req = ++detailReq.current;
    setSelected(o);
    setDetail(null);
    setDetailError(null);
    try {
      const [d, m] = await Promise.all([
        api<{ evidence: EvidenceRow[]; tasks: TaskRow[] }>(`/api/opportunities/${o.id}`),
        // Matches are best-effort — evidence/tasks still render if they fail.
        api<{ matches: ScopedMatchRow[] }>(`/api/matches?opportunityId=${o.id}`).catch(() => ({ matches: [] as ScopedMatchRow[] })),
      ]);
      if (detailReq.current !== req) return; // a newer open superseded this fetch
      setDetail({ evidence: d.evidence, tasks: d.tasks, matches: m.matches });
    } catch (e) {
      if (detailReq.current !== req) return;
      setDetailError(e instanceof Error ? e.message : String(e));
    }
    // `setSelected` is listed for react-hooks v7 preserve-manual-memoization
    // (the compiler infers it — it is also referenced by the onUpdated prop
    // below); React guarantees the setter identity is stable.
  }, [setSelected]);

  // Cross-view focus: Command Center (or search) can open THIS opportunity's sheet.
  // Unknown ids are consumed silently — a stale focus never lingers.
  React.useEffect(() => {
    if (!focus || focus.kind !== "opportunity" || loading) return;
    clearFocus();
    const opp = (opps ?? []).find((o) => o.id === focus.id);
    // openDetail flips `selected` synchronously — hop to a microtask so no
    // setState runs in the effect body (react-hooks v7 set-state-in-effect);
    // same tick, before paint.
    if (opp) queueMicrotask(() => void openDetail(opp));
  }, [focus, opps, loading, clearFocus, openDetail]);

  // Inbox bridge: an AI-extracted draft opens the create dialog prefilled.
  React.useEffect(() => {
    if (!oppDraft) return;
    // One-shot token consumption — the setStates + store clear hop to a
    // microtask so nothing runs synchronously in the effect body
    // (react-hooks v7 set-state-in-effect); same tick, before paint.
    queueMicrotask(() => {
      setEditing(null);
      setPrefill(oppDraft);
      setDialogOpen(true);
      clearOppDraft();
    });
  }, [oppDraft, clearOppDraft]);

  const share = async (o: Opportunity, shared: boolean) => {
    try {
      await api(`/api/opportunities/${o.id}/share`, { method: "POST", json: { visibility: shared ? "SHARED" : "PRIVATE" } });
      setOpps((prev) => prev?.map((x) => (x.id === o.id ? { ...x, visibility: shared ? "SHARED" : "PRIVATE" } : x)) ?? null);
      setSelected((s) => (s?.id === o.id ? { ...s, visibility: shared ? "SHARED" : "PRIVATE" } : s));
      toast({ title: shared ? t("shared") : t("private"), description: shared ? `${biText(lang, o.title, o.titleAr) ?? o.title} → ${t("partnerShort")}` : biText(lang, o.title, o.titleAr) ?? o.title });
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
      toast({ title: STATUS_UPDATED[lang], description: `${biText(lang, o.title, o.titleAr) ?? o.title} — ${statusLabels[status]?.[lang] ?? status}` });
    } catch (e) {
      setOpps((list) => list?.map((x) => (x.id === o.id ? { ...x, status: prev } : x)) ?? null);
      setSelected((s) => (s && s.id === o.id ? { ...s, status: prev } : s));
      toast({ title: t("errorTitle"), description: e instanceof Error ? e.message : String(e), variant: "destructive" });
    }
  };

  /** Owner-only delete — honest consequences (matches removed, deals keep ledger). */
  const deleteSelected = async () => {
    if (!selected) return;
    setDeleting(true);
    try {
      await api(`/api/opportunities/${selected.id}`, { method: "DELETE" });
      toast({ title: t("opportunityDeleted"), description: biText(lang, selected.title, selected.titleAr) ?? selected.title });
      setDeleteOpen(false);
      setSelected(null);
      load();
    } catch (e) {
      toast({ title: t("errorTitle"), description: e instanceof Error ? e.message : String(e), variant: "destructive" });
    } finally {
      setDeleting(false);
    }
  };

  /* ----- Bulk selection handlers (audit #8) ----- */
  const exitSelect = React.useCallback(() => {
    setSelectMode(false);
    setSelectedIds(new Set());
  }, [setSelectMode, setSelectedIds]);

  const toggleSelect = (id: string) => {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  /** Sequential per-item mutations over the EXISTING endpoints — no new API
   *  surface. Per-item failures are tolerated and reported honestly (shared
   *  records the partner cannot write simply count as "of N"). */
  const runBulk = async (mode: "archive" | "delete") => {
    if (bulkBusy) return;
    const targets = (opps ?? []).filter((o) =>
      selectedIds.has(o.id) && (mode === "delete" || o.status !== "ARCHIVED"));
    if (targets.length === 0) {
      exitSelect();
      return;
    }
    setBulkBusy(mode);
    let ok = 0;
    for (const o of targets) {
      try {
        if (mode === "archive") {
          await api(`/api/opportunities/${o.id}`, { method: "PATCH", json: { status: "ARCHIVED" } });
        } else {
          await api(`/api/opportunities/${o.id}`, { method: "DELETE" });
        }
        ok += 1;
      } catch {
        // tolerated — partial result reported below
      }
    }
    const verb = mode === "archive" ? BULK_ARCHIVE_DONE : BULK_DELETE_DONE;
    toast({ title: verb[lang], description: bulkResultLine(verb, ok, targets.length, lang) });
    setBulkBusy(null);
    setBulkDeleteOpen(false);
    exitSelect();
    load();
  };

  /** Accept / dismiss a suggested pair from the sheet (D71) — the same call
   *  and the same toasts as the Command Center match card (POST /api/matches).
   *  The sheet's matches are then read again: an accepted pair stays, now with
   *  "Create deal"; a dismissed one leaves the list. */
  const decideMatch = async (m: ScopedMatchRow, status: "ACCEPTED" | "DISMISSED") => {
    if (!selected || decidingKey) return;
    const scopedId = selected.id;
    const req = detailReq.current;
    setDecidingKey(`${m.a.id}|${m.b.id}`);
    try {
      await api("/api/matches", { method: "POST", json: { opportunityAId: m.a.id, opportunityBId: m.b.id, status } });
      toast({ title: status === "ACCEPTED" ? t("ccMatchAccepted") : t("ccMatchDismissed") });
      const fresh = await api<{ matches: ScopedMatchRow[] }>(`/api/matches?opportunityId=${scopedId}`).catch(() => null);
      // A newer open superseded this sheet: its own fetch owns the list.
      if (fresh && detailReq.current === req) setDetail((d) => (d ? { ...d, matches: fresh.matches } : d));
      if (status === "ACCEPTED") {
        // Accepting moves an OPEN side to MATCHED on the server — mirror it on the open sheet.
        setSelected((s) => (s && s.id === scopedId && s.status === "OPEN" ? { ...s, status: "MATCHED" } : s));
      }
      void load();
    } catch (e) {
      toast({ title: t("errorTitle"), description: e instanceof Error ? e.message : String(e), variant: "destructive" });
    } finally {
      setDecidingKey(null);
    }
  };

  /** Record the outreach status of a pair (D72) — PATCH /api/matches. The
   *  card shows what the server stored; a failure is said, nothing is assumed. */
  const markOutreach = async (m: ScopedMatchRow, outreach: OutreachState) => {
    const req = detailReq.current;
    try {
      const d = await api<{ match: { outreach: string | null; outreachAt: string | null } }>("/api/matches", {
        method: "PATCH",
        json: { opportunityAId: m.a.id, opportunityBId: m.b.id, outreach },
      });
      if (detailReq.current !== req) return;
      setDetail((cur) => (cur ? {
        ...cur,
        matches: cur.matches.map((x) => (x.a.id === m.a.id && x.b.id === m.b.id ? { ...x, outreach: d.match.outreach, outreachAt: d.match.outreachAt } : x)),
      } : cur));
    } catch (e) {
      toast({ title: t("errorTitle"), description: e instanceof Error ? e.message : String(e), variant: "destructive" });
    }
  };

  /** A tap on "Send on WhatsApp" / "Copy message" marks the pair SENT — once,
   *  and only for a partner who owns a side (the route's rule). */
  const markSent = (m: ScopedMatchRow) => {
    if (!user || (m.a.ownerId !== user.id && m.b.ownerId !== user.id)) return;
    const next = outreachAfterSend(m.outreach);
    if (next) void markOutreach(m, next);
  };

  /** No usable phone on the contact: the ready message goes to the clipboard instead (D69). */
  const copyHarajMessage = async (m: ScopedMatchRow, message: string) => {
    try {
      await navigator.clipboard.writeText(message);
      toast({ title: t("harajMessageCopied") });
      markSent(m);
    } catch (e) {
      toast({ title: t("errorTitle"), description: e instanceof Error ? e.message : String(e), variant: "destructive" });
    }
  };

  /** The accepted-match bridge: hand a prefilled deal to the Deal Room.
   *  Title pairs both sides. With a Haraj ad on one side the value is the ad's
   *  asking price (what the deal would close at), not the buyer's budget, and
   *  the counterparty is never the partner who keeps the ad's record: the
   *  seller's name is not stored. Otherwise value/currency come from THIS
   *  opportunity's budget. */
  const isHarajSourced = (o: Opportunity) => typeof o.source === "string" && harajListingUrl(o.source) !== null;
  const createDealFromMatch = (m: ScopedMatchRow) => {
    if (!selected) return;
    const other = m.a.id === selected.id ? m.b : m.a;
    const otherIsAd = isHarajSourced(other);
    const ad = otherIsAd ? other : isHarajSourced(selected) ? selected : null;
    const priced = ad?.budgetCents != null && ad.budgetCents > 0 ? ad : selected;
    const draft: DealDraft = {
      opportunityId: selected.id,
      // Base title from the EN sides; AR mirror authored from the AR sides —
      // the mirror column convention (base=EN, Ar=mirror), never a runtime swap.
      title: `${selected.title} × ${other.title}`,
      titleAr: `${selected.titleAr ?? selected.title} × ${other.titleAr ?? other.title}`,
      counterparty: other.contact?.name ?? (otherIsAd ? "" : other.owner?.name ?? ""),
      // AR mirror authored from the other side's AR name columns (D23).
      counterpartyAr: other.contact?.nameAr ?? (otherIsAd ? "" : other.owner?.nameAr ?? ""),
      value: priced.budgetCents != null ? String(priced.budgetCents / 100) : "",
      currency: priced.currency || "SAR",
    };
    // D72: the short "Deal done" sheet first; its "Details" hands the same
    // draft to the Deal Room's New-deal dialog, as this button did before.
    setDealDoneDraft(draft);
    setDealDoneOpen(true);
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

  /* Bulk-selection derived state (audit #8). */
  const visibleIds = sorted.map((o) => o.id);
  const allVisibleSelected = visibleIds.length > 0 && visibleIds.every((id) => selectedIds.has(id));
  const selectedCount = selectedIds.size;

  // SSE-heal prune: records that vanish (delete/refresh) leave the selection
  // immediately — the count never references ghosts.
  React.useEffect(() => {
    if (!opps) return;
    queueMicrotask(() => {
      setSelectedIds((prev) => {
        if (prev.size === 0) return prev;
        const live = new Set(opps.map((o) => o.id));
        let next: Set<string> | null = null;
        for (const id of prev) {
          if (!live.has(id)) {
            if (!next) next = new Set(prev);
            next.delete(id);
          }
        }
        return next ?? prev;
      });
    });
  }, [opps]);

  const openCreate = () => {
    setEditing(null);
    setPrefill(null);
    setDialogOpen(true);
  };

  /** CSV export (B2) — the CURRENT filters ride the request (q/status/category
   *  mirror the list route's server params, plus the UI language), so the file
   *  matches what is on screen. Blob download via the shared helper; errors
   *  surface through the view's standard toast. */
  const exportCsv = async () => {
    if (exporting || visible.length === 0) return;
    setExporting(true);
    try {
      const params = new URLSearchParams();
      if (q.trim()) params.set("q", q.trim());
      if (statusF !== "ALL") params.set("status", statusF);
      if (catF !== "ALL") params.set("category", catF);
      params.set("lang", lang);
      await downloadCsv(
        `/api/opportunities/export?${params.toString()}`,
        `nexora-opportunities-${new Date().toISOString().slice(0, 10)}.csv`,
        lang,
      );
    } catch (e) {
      toast({ title: t("errorTitle"), description: e instanceof Error ? e.message : String(e), variant: "destructive" });
    } finally {
      setExporting(false);
    }
  };
  const handleDialog = (v: boolean) => {
    setDialogOpen(v);
    if (!v) {
      setEditing(null);
      setPrefill(null);
    }
  };

  return (
    <PageContainer>
      <ViewHeader
        title={t("opportunities")}
        action={
          <>
            <Button
              size="sm"
              variant="outline"
              aria-label={EXPORT_CSV[lang]}
              disabled={exporting || visible.length === 0}
              className="press h-8 gap-1.5 text-[13px] max-sm:hidden"
              onClick={() => void exportCsv()}
            >
              {exporting ? <InlineSpinner className="h-4 w-4" /> : <Download className="size-4" aria-hidden />}{" "}
              {EXPORT_CSV[lang]}
            </Button>
            <Button size="sm" variant="outline" className="press h-8 max-sm:h-11 gap-1.5 text-[13px]" onClick={openCreate}>
              <Plus className="h-3.5 w-3.5" aria-hidden /> {t("newOpportunity")}
            </Button>
            <Button size="sm" data-testid="new-request" className="press h-8 max-sm:h-11 gap-1.5 text-[13px]" onClick={() => setRequestOpen(true)}>
              <Plus className="h-3.5 w-3.5" aria-hidden /> {t("newRequest")}
            </Button>
          </>
        }
      />

      {/* Toolbar — the standard row: filters at the inline start, sort control
          at the inline end. Everything wraps on narrow screens; nothing forces
          the page wide. */}
      <div className="mt-4 flex flex-wrap items-center justify-between gap-3">
        <div className="flex min-w-0 flex-1 flex-wrap items-center gap-2">
          <div className="relative min-w-0 flex-1 sm:min-w-[200px]">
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
          <Button
            type="button"
            variant="outline"
            size="icon"
            className="press relative size-9 shrink-0 sm:hidden"
            aria-label={t("filtersLabel")}
            onClick={() => setFiltersOpen(true)}
          >
            <SlidersHorizontal className="size-4" aria-hidden />
            {(statusF !== "ALL" || catF !== "ALL") && (
              <span aria-hidden className="absolute end-1 top-1 size-2 rounded-full bg-primary" />
            )}
          </Button>
          <Select value={statusF} onValueChange={setStatusF}>
            <SelectTrigger className="hidden h-9 w-[130px] shrink-0 text-[13px] sm:flex" aria-label={t("status")}><SelectValue /></SelectTrigger>
            <SelectContent>
              <SelectItem value="ALL">{t("allStatuses")}</SelectItem>
              {STATUSES.map((s) => <SelectItem key={s} value={s}>{statusLabels[s]?.[lang] ?? s}</SelectItem>)}
            </SelectContent>
          </Select>
          <Select value={catF} onValueChange={setCatF}>
            <SelectTrigger className="hidden h-9 w-[140px] shrink-0 text-[13px] sm:flex" aria-label={t("category")}><SelectValue /></SelectTrigger>
            <SelectContent>
              <SelectItem value="ALL">{t("allCategories")}</SelectItem>
              {CATEGORIES.map((c) => <SelectItem key={c} value={c}>{t(c.toLowerCase() as never)}</SelectItem>)}
            </SelectContent>
          </Select>
        </div>
        {selectMode ? (
          /* Selection replaces the sort control (Origin-UI pattern): the mode
             owns the toolbar's inline end while it is active. */
          <div className="ms-auto flex shrink-0 items-center gap-2">
            <Button
              size="sm"
              variant="outline"
              aria-pressed={allVisibleSelected}
              className="press h-9 text-[13px] sm:h-8 sm:text-[12px]"
              disabled={visible.length === 0 || !!bulkBusy}
              onClick={() =>
                setSelectedIds((prev) =>
                  visibleIds.length > 0 && visibleIds.every((id) => prev.has(id))
                    ? new Set()
                    : new Set(visibleIds),
                )
              }
            >
              <ListChecks className="h-3.5 w-3.5" aria-hidden /> {t("selectAll")}
            </Button>
            <Button size="sm" className="press h-9 text-[13px] sm:h-8 sm:text-[12px]" disabled={!!bulkBusy} onClick={exitSelect}>
              {t("selectDone")}
            </Button>
          </div>
        ) : (
          <div className="ms-auto hidden shrink-0 items-center gap-2 sm:flex">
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
            <Button
              size="sm"
              variant="outline"
              className="press h-9 gap-1.5 text-[13px] sm:h-8 sm:text-[12px]"
              disabled={visible.length === 0}
              onClick={() => {
                setSelectedIds(new Set());
                setSelectMode(true);
              }}
            >
              <ListChecks className="h-3.5 w-3.5" aria-hidden /> {t("selectMode")}
            </Button>
          </div>
        )}
      </div>

      {/* Results section — pulse line + grid, one rhythm (mt-5 after the
          toolbar, space-y-3 inside). Bottom breathing room comes from the
          app shell's pb — nothing here may negate it. */}
      <div className="mt-3 space-y-3 sm:mt-5">
      {/* Pipeline pulse — count, single-currency total and a status legend, all from visible data */}
      {!loading && !error && visible.length > 0 && (
        <Reveal y={8} className="flex flex-wrap items-center gap-x-5 gap-y-2">
          <p className="flex items-baseline gap-1.5">
            <span className="tnum text-[22px] font-semibold leading-none tracking-tight">{localDigits(lang, visible.length)}</span>
            <span className="text-[12px] text-muted-foreground">
              {visible.length === 1 ? RESULT_UNIT_ONE[lang] : RESULT_UNIT_MANY[lang]}
            </span>
          </p>
          {singleCurrency && totalCents != null && (
            <p className="flex items-baseline gap-1.5">
              <Eyebrow as="span">{TOTAL_VALUE_LABEL[lang]}</Eyebrow>
              <Money hero cents={totalCents} currency={singleCurrency} className="text-[11px] text-foreground" />
            </p>
          )}
          <span className="ms-auto flex flex-wrap items-center gap-x-2 gap-y-1 max-sm:hidden">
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
                  className={cn(
                    "press inline-flex items-center gap-1.5 rounded-full px-2.5 py-1.5 text-[12px] transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/50 sm:px-2 sm:py-0.5 sm:text-[11px]",
                    active
                      ? "bg-primary/10 text-primary ring-1 ring-inset ring-primary/25"
                      : "text-muted-foreground hover:bg-muted hover:text-foreground"
                  )}
                >
                  <span
                    aria-hidden
                    className={cn(
                      "size-1.5 rounded-full ring-2",
                      statusDots[s]?.dot ?? "bg-muted-foreground/60",
                      statusDots[s]?.halo ?? "ring-muted-foreground/15"
                    )}
                  />
                  <span className={cn("tnum font-medium", active ? "text-primary" : "text-foreground/80")}>{localDigits(lang, n)}</span>
                  {statusLabels[s]?.[lang] ?? s}
                </button>
              );
            })}
          </span>
        </Reveal>
      )}

      <div>
        {error && <ErrorState message={error} onRetry={load} retryLabel={t("retry")} />}
        {loading && <LoadingCards className="grid grid-cols-1 gap-3 sm:grid-cols-2" />}
        {!loading && !error && visible.length === 0 && (
          (opps?.length ?? 0) > 0 ? (
            <EmptyState
              icon={Search}
              title={EMPTY_FILTER_TITLE[lang]}
              sub={EMPTY_FILTER_SUB[lang]}
              action={
                <Button
                  size="sm"
                  variant="outline"
                  className="press"
                  onClick={() => { setQ(""); setStatusF("ALL"); setCatF("ALL"); }}
                >
                  {CLEAR_FILTERS[lang]}
                </Button>
              }
            />
          ) : (
            <EmptyState
              icon={Target}
              title={t("emptyOpps")}
              primary={{ label: t("newOpportunity"), icon: Plus, onClick: openCreate }}
            />
          )
        )}
        {!loading && !error && visible.length > 0 && (
          <Stagger as="div" step={0.06} className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            {sorted.map((o) => (
              <StaggerItem key={o.id}>
                <button
                  onClick={() => (selectMode ? toggleSelect(o.id) : openDetail(o))}
                  aria-label={biText(lang, o.title, o.titleAr) ?? o.title}
                  aria-pressed={selectMode ? selectedIds.has(o.id) : undefined}
                  className={cn(
                    "group relative flex h-full w-full min-w-0 flex-col rounded-xl border bg-card elev-1 p-3.5 text-start transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/50",
                    selectMode && selectedIds.has(o.id)
                      ? "border-primary/55 bg-primary/[0.05]"
                      : "border-border hover:bg-accent/50",
                  )}
                >
                  <div className="flex min-w-0 items-center gap-1.5">
                    {selectMode && (
                      /* Checkbox rail — presentational; the state lives on the
                         card button itself (aria-pressed above). */
                      <span
                        aria-hidden
                        className={cn(
                          "grid size-[18px] shrink-0 place-items-center rounded-[5px] border transition-colors",
                          selectedIds.has(o.id)
                            ? "border-primary bg-primary text-primary-foreground"
                            : "border-border bg-background text-transparent",
                        )}
                      >
                        <Check className="size-3" />
                      </span>
                    )}
                    <CategoryChip label={t(o.category.toLowerCase() as never)} />
                    {/* ONE status indicator per card — StatusBadge at the
                        top-end. Priority is a separate dimension; visibility
                        moved to the footer so the top row stays stable. */}
                    <span className="ms-auto flex shrink-0 items-center gap-1.5">
                      <span role="img" aria-label={`${t("priorityLabelAria")}: ${priorityLabels[o.priority]?.[lang] ?? o.priority}`} title={`${t("priorityLabelAria")}: ${priorityLabels[o.priority]?.[lang] ?? o.priority}`}>
                        <PriorityBadge priority={o.priority} />
                      </span>
                      <StatusBadge status={o.status} />
                    </span>
                  </div>
                  <h3 dir="auto" className="mt-2.5 line-clamp-2 text-sm font-semibold leading-snug tracking-tight">{biText(lang, o.title, o.titleAr) ?? ""}</h3>
                  {o.description && (
                    <p dir="auto" className="mt-1 line-clamp-2 text-[13px] leading-relaxed text-muted-foreground">{biText(lang, o.description, o.descriptionAr) ?? ""}</p>
                  )}
                  {/* Money-forward anchor — the budget is the card's hero.
                      Baseline-aligned with the timeline label; both sides can
                      shrink safely (min-w-0) so no value can push the grid wide. */}
                  {o.budgetCents != null && o.budgetCents > 0 && (
                    <div className="mt-2.5 flex min-w-0 items-baseline justify-between gap-3">
                      <Money hero cents={o.budgetCents} currency={o.currency} className="shrink-0 text-[13px] text-foreground" />
                      {o.timeline && (
                        <span className="inline-flex min-w-0 items-baseline gap-1 text-[11px] text-muted-foreground">
                          <CalendarClock className="size-3 shrink-0 self-center" aria-hidden />
                          <span dir="auto" className="tnum truncate">{timelineLabel(o.timeline, lang)}</span>
                        </span>
                      )}
                    </div>
                  )}
                  <div className="mt-2.5 flex min-w-0 flex-wrap items-center gap-x-3 gap-y-1 text-[11.5px] text-muted-foreground">
                    {o.location && (
                      <span dir="auto" className="inline-flex items-center gap-1">
                        <MapPin className="size-3 shrink-0" aria-hidden /> {placeListLabel(o.location, lang)}
                      </span>
                    )}
                    {o.budgetCents == null && o.timeline && (
                      <span dir="auto" className="inline-flex items-center gap-1">
                        <CalendarClock className="size-3 shrink-0" aria-hidden /> {timelineLabel(o.timeline, lang)}
                      </span>
                    )}
                    {o.contact && (
                      <span dir="auto" className="inline-flex items-center gap-1">
                        <User className="size-3 shrink-0" aria-hidden /> {biText(lang, o.contact.name, o.contact.nameAr) ?? ""}
                      </span>
                    )}
                  </div>
                  <div className="mt-auto pt-2.5">
                    <div className="hairline" />
                    <div className="mt-2 flex min-w-0 items-center gap-2">
                      {o.owner && (
                        <>
                          {/* Owner + linked contact as an overlapping avatar cluster */}
                          <span className="flex shrink-0 -space-x-1.5 rtl:space-x-reverse">
                            <UserAvatar name={biText(lang, o.owner.name, o.owner.nameAr) ?? o.owner.name} hue={o.owner.hue} size={22} />
                            {o.contact && <UserAvatar name={biText(lang, o.contact.name, o.contact.nameAr) ?? o.contact.name} hue={hueFromString(o.contact.name)} size={22} />}
                          </span>
                          <span dir="auto" className="min-w-0 truncate text-[11.5px] text-muted-foreground">{biText(lang, o.owner.name, o.owner.nameAr) ?? ""}</span>
                          <span aria-hidden className="shrink-0 text-[11.5px] text-muted-foreground">·</span>
                        </>
                      )}
                      {/* Record age — same relative-time treatment as the app's
                          other meta rows (muted, tnum, 11px). */}
                      <time
                        dateTime={o.updatedAt}
                        className="tnum shrink-0 text-[11px] text-muted-foreground"
                      >
                        {relativeTime(o.updatedAt, lang)}
                      </time>
                      <span className="ms-auto flex shrink-0 items-center gap-1.5">
                        <span className="text-[11px] text-muted-foreground">{t(o.visibility === "PRIVATE" ? "private" : "shared")}</span>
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
      </div>

      {/* Phone filter sheet (#57) — status, category, sort, Export and Select
          sit here so the first card is visible without scrolling. */}
      <Sheet open={filtersOpen} onOpenChange={setFiltersOpen}>
        <SheetContent side="bottom" className="max-h-[85vh] overflow-y-auto sm:hidden">
          <SheetHeader>
            <SheetTitle>{t("filtersLabel")}</SheetTitle>
            <SheetDescription className="sr-only">{t("opportunities")}</SheetDescription>
          </SheetHeader>
          <div className="space-y-4 px-4 pb-5">
            <div className="space-y-1.5">
              <Label className="text-[13px]">{t("status")}</Label>
              <Select value={statusF} onValueChange={setStatusF}>
                <SelectTrigger className="h-10 w-full text-[13px]" aria-label={t("status")}><SelectValue /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="ALL">{t("allStatuses")}</SelectItem>
                  {STATUSES.map((s) => <SelectItem key={s} value={s}>{statusLabels[s]?.[lang] ?? s}</SelectItem>)}
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-1.5">
              <Label className="text-[13px]">{t("category")}</Label>
              <Select value={catF} onValueChange={setCatF}>
                <SelectTrigger className="h-10 w-full text-[13px]" aria-label={t("category")}><SelectValue /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="ALL">{t("allCategories")}</SelectItem>
                  {CATEGORIES.map((c) => <SelectItem key={c} value={c}>{t(c.toLowerCase() as never)}</SelectItem>)}
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-1.5">
              <Label className="text-[13px]">{SORT_ARIA[lang]}</Label>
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
            <div className="grid grid-cols-2 gap-2 pt-1">
              <Button
                variant="outline"
                className="press h-10 gap-1.5 text-[13px]"
                disabled={visible.length === 0}
                onClick={() => {
                  setSelectedIds(new Set());
                  setSelectMode(true);
                  setFiltersOpen(false);
                }}
              >
                <ListChecks className="h-3.5 w-3.5" aria-hidden /> {t("selectMode")}
              </Button>
              <Button
                variant="outline"
                className="press h-10 gap-1.5 text-[13px]"
                disabled={exporting || visible.length === 0}
                onClick={() => void exportCsv()}
              >
                {exporting ? <InlineSpinner className="h-4 w-4" /> : <Download className="size-4" aria-hidden />} {EXPORT_CSV[lang]}
              </Button>
            </div>
            <Button className="press h-10 w-full text-[13px]" onClick={() => setFiltersOpen(false)}>{t("selectDone")}</Button>
          </div>
        </SheetContent>
      </Sheet>

      {/* Detail sheet */}
      <Sheet open={!!selected} onOpenChange={(open) => !open && setSelected(null)}>
        <SheetContent className="w-full overflow-y-auto p-0 nexora-scroll sm:max-w-lg" side={lang === "ar" ? "left" : "right"}>
          {selected && (
            <div className="p-5">
              <SheetHeader className="space-y-3 p-0">
                <div className="flex items-center gap-1.5 flex-wrap">
                  <CategoryChip label={t(selected.category.toLowerCase() as never)} />
                  <PriorityBadge priority={selected.priority} />
                  <StatusBadge status={selected.status} />
                  <span className="ms-auto flex items-center gap-1.5">
                    {selectedIsOwner && (
                      <Button
                        size="sm"
                        variant="outline"
                        className="press h-8 gap-1.5 px-2.5 text-[12px]"
                        onClick={() => { setPrefill(null); setEditing(selected); setDialogOpen(true); }}
                      >
                        <Pencil className="size-3" aria-hidden /> {EDIT[lang]}
                      </Button>
                    )}
                    {selectedIsOwner && (
                      <Button
                        size="sm"
                        variant="outline"
                        className="press h-8 gap-1.5 border-destructive/25 px-2.5 text-[12px] text-destructive hover:bg-destructive/10 hover:text-destructive"
                        onClick={() => setDeleteOpen(true)}
                      >
                        <Trash2 className="size-3" aria-hidden /> {t("deleteTitle")}
                      </Button>
                    )}
                    {/* Visibility said once per audience: owners get the Share
                        row (live switch) further down — repeating the word here
                        was a third copy. Non-owners keep it as their only
                        "this was shared with you" signal. */}
                    {!selectedIsOwner && (
                      <span className="text-[11px] text-muted-foreground">{t(selected.visibility === "PRIVATE" ? "private" : "shared")}</span>
                    )}
                  </span>
                </div>
                <SheetTitle dir="auto" className="text-[17px] leading-snug tracking-tight">{biText(lang, selected.title, selected.titleAr) ?? ""}</SheetTitle>
                {selected.owner && (
                  <div className="flex items-center gap-2">
                    <UserAvatar name={biText(lang, selected.owner.name, selected.owner.nameAr) ?? selected.owner.name} hue={selected.owner.hue} size={24} />
                    <span className="text-[12px] text-muted-foreground">{t("owner")}: <span dir="auto">{biText(lang, selected.owner.name, selected.owner.nameAr) ?? ""}</span></span>
                  </div>
                )}
                {/* Match summary up top — MATCHES lives below the fold; this chip
                    is the shortcut to it (keyboard-focusable native button). */}
                {detail && detail.matches.length > 0 && (
                  <button
                    type="button"
                    onClick={() => matchesRef.current?.scrollIntoView({ behavior: "smooth", block: "start" })}
                    title={MATCH_CHIP_TITLE[lang]}
                    className="press inline-flex w-fit items-center gap-1.5 rounded-full border border-border bg-muted px-2.5 py-1 text-[11.5px] font-medium text-muted-foreground transition-colors hover:bg-accent hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/50"
                  >
                    <Sparkles className="size-3 shrink-0 text-primary" aria-hidden />
                    <span className="tnum">
                      {matchSummaryLabel(detail.matches.length, Math.max(...detail.matches.map((m) => m.score)), lang)}
                    </span>
                  </button>
                )}
              </SheetHeader>

              {selected.budgetCents != null && selected.budgetCents > 0 && (
                <div className="mt-4 rounded-xl border border-border bg-muted/40 px-4 py-3.5">
                  <Eyebrow>{t("budget")}</Eyebrow>
                  <p className="mt-1">
                    <Money hero cents={selected.budgetCents} currency={selected.currency} className="text-[15px] text-foreground" />
                  </p>
                </div>
              )}

              <div className="mt-4 grid grid-cols-2 gap-x-4 gap-y-3">
                <KV label={t("location")}><span dir="auto">{selected.location ? placeListLabel(selected.location, lang) : "—"}</span></KV>
                <KV label={t("timeline")}><span dir="auto">{selected.timeline ? timelineLabel(selected.timeline, lang) : "—"}</span></KV>
                <KV label={t("source")} className="col-span-2">
                  <span dir="auto">{sourceLabel(selected.source, lang)}</span>
                  {/* Collected listing (D67): NEXORA keeps a pointer only — the listing itself is read on Haraj. */}
                  {harajListingUrl(selected.source) && (
                    <a
                      href={harajListingUrl(selected.source) ?? undefined}
                      target="_blank"
                      rel="noopener noreferrer nofollow"
                      className="ms-2 inline-flex items-center gap-1 text-[13px] font-medium text-primary underline-offset-2 hover:underline"
                    >
                      {t("openOnHaraj")}
                      <ExternalLink className="size-3.5" aria-hidden />
                    </a>
                  )}
                </KV>
              </div>

              {selected.description && (
                <div className="mt-4">
                  <KV label={t("description")}>
                    <p dir="auto" className="text-[13px] leading-relaxed text-foreground/90">{biText(lang, selected.description, selected.descriptionAr) ?? ""}</p>
                  </KV>
                </div>
              )}

              {(selected.requirements || selected.offer) && <div className="hairline my-4" />}

              <div className="space-y-4">
                {selected.requirements && (
                  <KV label={t("requirements")}>
                    <p dir="auto" className="whitespace-pre-line text-[13px] leading-relaxed text-foreground/90">{biText(lang, selected.requirements, selected.requirementsAr) ?? ""}</p>
                  </KV>
                )}
                {selected.requirements && selected.offer && <div className="hairline" />}
                {selected.offer && (
                  <KV label={t("offer")}>
                    <p dir="auto" className="whitespace-pre-line text-[13px] leading-relaxed text-foreground/90">{biText(lang, selected.offer, selected.offerAr) ?? ""}</p>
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
                    <SelectTrigger className="h-8 w-[150px] shrink-0 text-[13px]" aria-label={t("status")}>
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
                <p className="mt-5 flex items-center gap-2 text-[13px] text-muted-foreground" role="status">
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
                  <Eyebrow className="mb-2">{t("evidenceNotes")}</Eyebrow>
                  <div className="space-y-2">
                    {detail.evidence.map((ev) => (
                      <div key={ev.id} className="rounded-xl border border-border p-3">
                        <div className="mb-1 flex items-center gap-1.5 flex-wrap">
                          <OriginBadge origin={ev.origin} label={ev.origin === "AI_EXTRACTED" ? t("aiExtracted") : t("userProvided")} />
                          <StatusBadge status={ev.status} />
                          {ev.confidence != null && <span className="tnum text-[11px] text-muted-foreground">{t("confidenceShort")} {localPercent(lang, ev.confidence)}</span>}
                        </div>
                        <p dir="auto" className="text-[13px] leading-relaxed text-foreground/90 line-clamp-3">{(biText(lang, ev.content, ev.contentAr) ?? "").slice(0, 200)}</p>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {detail && detail.tasks.length > 0 && (
                <div className="mt-5">
                  <Eyebrow className="mb-2">{t("followUps")}</Eyebrow>
                  <div className="space-y-1.5">
                    {detail.tasks.map((tk) => (
                      <div key={tk.id} className="flex items-center gap-2 rounded-xl border border-border px-3 py-2 text-[13px]">
                        <ShieldCheck className="h-3.5 w-3.5 shrink-0 text-muted-foreground" aria-hidden />
                        <span dir="auto" className="min-w-0 flex-1 truncate">{biText(lang, tk.title, tk.titleAr) ?? ""}</span>
                        <StatusBadge status={tk.status} />
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {/* Matches — accepted + suggested pairs this opportunity participates in.
                  The accepted-match dead-end ends here: a deal can be created in one tap. */}
              {detail && (
                <div ref={matchesRef} className="mt-5 scroll-mt-2">
                  <Eyebrow className="mb-2">{t("matchesSection")}</Eyebrow>
                  {detail.matches.length === 0 ? (
                    <EmptyState compact icon={Sparkles} title={t("matchesEmptySheet")} />
                  ) : (
                    <div className="space-y-2">
                      {notInterestedLast(detail.matches).map((m) => {
                        const other = m.a.id === selected.id ? m.b : m.a;
                        // Haraj pairs (D69): one plain reason line, and one tap to tell the linked contact.
                        const otherHarajUrl = harajListingUrl(other.source);
                        const outreach = harajOutreach(m.a, m.b, lang);
                        const outreachContact = (harajListingUrl(m.a.source) ? m.b : m.a).contact;
                        const outreachName = biText(lang, outreachContact?.name, outreachContact?.nameAr) ?? "";
                        const pairKey = `${m.a.id}|${m.b.id}`;
                        // Only a partner who owns one side may decide a pair (the route's rule, D49).
                        const ownsSide = !!user && (m.a.ownerId === user.id || m.b.ownerId === user.id);
                        const canDecide = m.status === "SUGGESTED" && ownsSide;
                        // Outreach (D72): what a partner recorded — Sent, then the contact's answer.
                        const outreachState = isOutreachState(m.outreach) ? m.outreach : null;
                        const notInterested = outreachState === "NOT_INTERESTED";
                        return (
                          /* One card, everything about the pair (D71): what it is,
                             why it fits, and every action — look at the ad, tell the
                             contact, accept or dismiss, then create the deal. */
                          <div
                            key={`${m.a.id}-${m.b.id}`}
                            data-testid="match-card"
                            data-outreach={outreachState ?? undefined}
                            className={cn("rounded-xl border border-border p-3", notInterested && "bg-muted/50")}
                          >
                            <div className={cn("flex items-center gap-3", notInterested && "opacity-60")}>
                              <ScoreRing score={m.score} size={40} />
                              <div className="min-w-0 flex-1">
                                {/* The section is already titled "Matches" —
                                    every card here IS the counterpart, so the
                                    per-card "matched with" eyebrow only added
                                    a row of noise. Title + owner + verdict. */}
                                <p dir="auto" className="truncate text-[13.5px] font-semibold leading-snug">{biText(lang, other.title, other.titleAr) ?? ""}</p>
                                <p className="mt-1 flex min-w-0 items-center gap-1.5 text-[11.5px] text-muted-foreground">
                                  {other.owner && <UserAvatar name={biText(lang, other.owner.name, other.owner.nameAr) ?? other.owner.name} hue={other.owner.hue} size={16} />}
                                  <span dir="auto" className="truncate">{biText(lang, other.owner?.name, other.owner?.nameAr) ?? ""}</span>
                                  <span aria-hidden className="text-muted-foreground">·</span>
                                  <StatusBadge status={m.status} className="shrink-0" />
                                </p>
                                {m.haraj && (
                                  <p data-testid="haraj-reason" className="tnum mt-1 text-[12px] font-medium leading-snug text-foreground/80">{harajReason(m.haraj, lang)}</p>
                                )}
                              </div>
                            </div>
                            {(outreach || otherHarajUrl) && (
                              <div className="mt-2.5 flex flex-wrap items-center gap-2">
                                {otherHarajUrl && (
                                  <Button asChild size="sm" variant="outline" className="press h-8 max-sm:h-11 min-w-0 max-w-full gap-1.5 text-[12px]">
                                    <a data-testid="haraj-open" href={otherHarajUrl} target="_blank" rel="noopener noreferrer nofollow">
                                      <ExternalLink className="h-3.5 w-3.5 shrink-0" aria-hidden />
                                      {t("openOnHaraj")}
                                    </a>
                                  </Button>
                                )}
                                {outreach?.href && (
                                  <Button asChild size="sm" variant="outline" className="press h-8 max-sm:h-11 min-w-0 max-w-full gap-1.5 text-[12px]">
                                    <a data-testid="haraj-whatsapp" href={outreach.href} target="_blank" rel="noopener noreferrer" onClick={() => markSent(m)}>
                                      <MessageCircle className="h-3.5 w-3.5 shrink-0" aria-hidden />
                                      <span dir="auto" className="truncate">{t("harajSendWhatsApp").replace("{name}", () => outreachName)}</span>
                                    </a>
                                  </Button>
                                )}
                                {outreach && !outreach.href && (
                                  <Button
                                    data-testid="haraj-copy"
                                    size="sm"
                                    variant="outline"
                                    className="press h-8 max-sm:h-11 min-w-0 max-w-full gap-1.5 text-[12px]"
                                    onClick={() => copyHarajMessage(m, outreach.message)}
                                  >
                                    <Copy className="h-3.5 w-3.5 shrink-0" aria-hidden />
                                    <span dir="auto" className="truncate">{t("harajCopyMessage").replace("{name}", () => outreachName)}</span>
                                  </Button>
                                )}
                              </div>
                            )}
                            {outreachState && (
                              <div className="mt-2.5 flex flex-wrap items-center gap-2">
                                <Badge data-testid="match-outreach" variant="outline" className="tnum h-6 shrink-0 gap-1.5 text-[11.5px] font-medium">
                                  {t(OUTREACH_LABEL[outreachState])}
                                  {m.outreachAt && <><span aria-hidden>·</span><span>{mediumDate(m.outreachAt, lang)}</span></>}
                                </Badge>
                                {ownsSide && (
                                  <div role="group" aria-label={t("outreachAnswer")} className="flex flex-wrap gap-2">
                                    {(["INTERESTED", "NOT_INTERESTED"] as const).map((answer) => (
                                      <Button
                                        key={answer}
                                        data-testid={answer === "INTERESTED" ? "outreach-interested" : "outreach-not-interested"}
                                        size="sm"
                                        variant={outreachState === answer ? "secondary" : "outline"}
                                        aria-pressed={outreachState === answer}
                                        disabled={outreachState === answer}
                                        className="press h-8 max-sm:h-11 text-[12px]"
                                        onClick={() => void markOutreach(m, answer)}
                                      >
                                        {t(OUTREACH_LABEL[answer])}
                                      </Button>
                                    ))}
                                  </div>
                                )}
                              </div>
                            )}
                            {canDecide && (
                              <div className="mt-2.5 grid grid-cols-2 gap-2">
                                <Button
                                  data-testid="match-accept"
                                  size="sm"
                                  className="press h-8 max-sm:h-11 gap-1.5 text-[12px]"
                                  disabled={decidingKey !== null}
                                  onClick={() => void decideMatch(m, "ACCEPTED")}
                                >
                                  {decidingKey === pairKey ? <InlineSpinner className="h-3.5 w-3.5" /> : <Check className="h-3.5 w-3.5" aria-hidden />}
                                  {t("acceptMatch")}
                                </Button>
                                <Button
                                  data-testid="match-dismiss"
                                  size="sm"
                                  variant="outline"
                                  className="press h-8 max-sm:h-11 gap-1.5 text-[12px]"
                                  disabled={decidingKey !== null}
                                  onClick={() => void decideMatch(m, "DISMISSED")}
                                >
                                  <X className="h-3.5 w-3.5" aria-hidden /> {t("dismiss")}
                                </Button>
                              </div>
                            )}
                            {m.status === "ACCEPTED" && (
                              <Button
                                data-testid="match-create-deal"
                                size="sm"
                                className="press mt-2.5 h-8 max-sm:h-11 w-full gap-1.5 text-[12px]"
                                onClick={() => createDealFromMatch(m)}
                              >
                                <Handshake className="h-3.5 w-3.5" aria-hidden /> {t("createDealFromMatch")}
                              </Button>
                            )}
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>
              )}
            </div>
          )}
        </SheetContent>
      </Sheet>

      {/* Deal done (D72): one short sheet from an accepted match. Saved, or
          stopped midway with a deal already created: the deal opens in the
          Deal Room. "Details" before anything is saved: the New-deal dialog. */}
      <DealDoneSheet
        open={dealDoneOpen}
        onOpenChange={setDealDoneOpen}
        draft={dealDoneDraft}
        deal={null}
        onSaved={(dealId) => openRecord("deal", dealId)}
        onDetails={(dealId) => {
          if (dealId) openRecord("deal", dealId);
          else if (dealDoneDraft) startDealDraft(dealDoneDraft);
        }}
      />

      {/* New request (D71): after the save the list is read again and the new
          record's sheet opens, so its matches are on screen without a search. */}
      <NewRequestSheet
        open={requestOpen}
        onOpenChange={setRequestOpen}
        onCreated={(o) => { void load().then(() => openRecord("opportunity", o.id)); }}
      />

      <OpportunityFormDialog
        open={dialogOpen}
        onOpenChange={handleDialog}
        editing={editing}
        prefill={prefill}
        existing={opps ?? []}
        onCreated={load}
        onUpdated={(o) => {
          setOpps((prev) => prev?.map((x) => (x.id === o.id ? { ...x, ...o } : x)) ?? null);
          setSelected((s) => (s && s.id === o.id ? { ...s, ...o } : s));
        }}
      />

      {/* Delete confirm — destructive, explicit consequences, server messages surfaced. */}
      <AlertDialog open={deleteOpen} onOpenChange={setDeleteOpen}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle className="text-[15px] tracking-tight">{t("deleteOpportunityTitle")}</AlertDialogTitle>
            <AlertDialogDescription className="text-[13px] leading-relaxed">{t("deleteOpportunityBody")}</AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel className="press h-8 text-[13px]" disabled={deleting}>{t("cancel")}</AlertDialogCancel>
            <AlertDialogAction
              variant="destructive-solid"
              className="press h-8 text-[13px]"
              disabled={deleting}
              onClick={(e) => { e.preventDefault(); void deleteSelected(); }}
            >
              {deleting ? <InlineSpinner className="h-3.5 w-3.5" /> : <Trash2 className="h-3.5 w-3.5" aria-hidden />} {t("deleteTitle")}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      {/* Bulk bar (audit #8) — floats above the list while selecting;
          coexists with the Mission Control FAB (bar centered, FAB at the
          inline end). Count is live; actions stay disabled at zero. */}
      {selectMode && (
        <div
          role="toolbar"
          aria-label={t("selectMode")}
          className="animate-fade-in-up fixed bottom-[calc(1rem+env(safe-area-inset-bottom))] left-1/2 z-40 flex -translate-x-1/2 items-center gap-1 rounded-full border border-border bg-card p-1.5 elev-3 ps-3.5 max-w-[calc(100vw-1.5rem)]"
        >
          <span className={cn("tnum whitespace-nowrap text-[13px] font-medium", lang === "ar" && "font-arabic")}>
            {selectedLine(selectedCount, lang)}
          </span>
          <span aria-hidden className="mx-0.5 h-5 w-px shrink-0 bg-border" />
          <Button
            size="sm"
            variant="ghost"
            className="press h-9 rounded-full px-3 text-[13px]"
            disabled={selectedCount === 0 || !!bulkBusy}
            onClick={() => void runBulk("archive")}
          >
            {bulkBusy === "archive" ? <InlineSpinner className="h-3.5 w-3.5" /> : <Archive className="h-3.5 w-3.5" aria-hidden />}
            <span className={cn(lang === "ar" && "font-arabic")}>{t("archiveSelected")}</span>
          </Button>
          <Button
            size="sm"
            variant="ghost"
            className="press h-9 rounded-full px-3 text-[13px] text-destructive hover:bg-destructive/10 hover:text-destructive"
            disabled={selectedCount === 0 || !!bulkBusy}
            onClick={() => setBulkDeleteOpen(true)}
          >
            {bulkBusy === "delete" ? <InlineSpinner className="h-3.5 w-3.5" /> : <Trash2 className="h-3.5 w-3.5" aria-hidden />}
            <span className={cn(lang === "ar" && "font-arabic")}>{t("deleteSelected")}</span>
          </Button>
          <Button
            size="sm"
            variant="ghost"
            className="press h-9 w-9 shrink-0 rounded-full p-0"
            disabled={!!bulkBusy}
            onClick={exitSelect}
            aria-label={t("selectDone")}
          >
            <X className="h-4 w-4" aria-hidden />
          </Button>
        </div>
      )}

      {/* Bulk delete confirm — same consequences language as the single delete. */}
      <AlertDialog open={bulkDeleteOpen} onOpenChange={(v) => { if (!bulkBusy) setBulkDeleteOpen(v); }}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle className="text-[15px] tracking-tight">{t("bulkDeleteTitle")}</AlertDialogTitle>
            <AlertDialogDescription className="text-[13px] leading-relaxed">
              {t("bulkDeleteBody")}{" "}
              <span className={cn("font-medium text-foreground", lang === "ar" && "font-arabic")}>{selectedLine(selectedCount, lang)}</span>
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel className="press h-8 text-[13px]" disabled={!!bulkBusy}>{t("cancel")}</AlertDialogCancel>
            <AlertDialogAction
              variant="destructive-solid"
              className="press h-8 text-[13px]"
              disabled={!!bulkBusy}
              onClick={(e) => { e.preventDefault(); void runBulk("delete"); }}
            >
              {bulkBusy === "delete" ? <InlineSpinner className="h-3.5 w-3.5" /> : <Trash2 className="h-3.5 w-3.5" aria-hidden />} {t("deleteSelected")}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </PageContainer>
  );
}

function OpportunityFormDialog({
  open,
  onOpenChange,
  editing,
  prefill,
  existing,
  onCreated,
  onUpdated,
}: {
  open: boolean;
  onOpenChange: (v: boolean) => void;
  /** Non-null → edit mode: prefills from this record and PATCHes on save. */
  editing: Opportunity | null;
  /** One-shot create prefill (Inbox AI-extracted draft). */
  prefill: OpportunityDraft | null;
  /** Loaded opportunities — powers the duplicate-title soft warning. */
  existing: Opportunity[];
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
  /** Person name extracted from the capture (Inbox draft) — matched to an
   *  existing contact when possible, otherwise shown as an honest hint chip. */
  const [personHint, setPersonHint] = React.useState<string | null>(null);
  /** Duplicate-title watch: the existing record matching the typed title
   *  (case-insensitive) + whether the user acknowledged the soft warning. */
  const [dupMatch, setDupMatch] = React.useState<Opportunity | null>(null);
  const [dupAck, setDupAck] = React.useState(false);
  /** "More details" disclosure (#59): collapsed for a blank capture; open when
   *  editing or reviewing an AI draft, where the extra fields hold real data. */
  const [more, setMore] = React.useState(false);

  // Every open starts from a known state: edit prefill, draft prefill, or
  // blank. Applied during render on (open, editing, prefill) transitions —
  // react-hooks v7 set-state-in-effect — with the same semantics the effect
  // had (fresh form + cleared soft-state on every open, re-prefill if the
  // record or draft swaps while open).
  const [applied, setApplied] = React.useState<{ open: boolean; editing: Opportunity | null; prefill: OpportunityDraft | null } | null>(null);
  if (applied === null || applied.open !== open || applied.editing !== editing || applied.prefill !== prefill) {
    setApplied({ open, editing, prefill });
    if (open) {
      setTitleError(false);
      setPersonHint(null);
      setDupMatch(null);
      setDupAck(false);
      setMore(!!editing || !!prefill);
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
    }
  }

  React.useEffect(() => {
    if (!open) return;
    const extractedName = prefill?.personName?.trim() || "";
    api<{ contacts: Person[] }>("/api/contacts").then((d) => {
      setContacts(d.contacts);
      // Prefill from the AI draft: an exact (case-insensitive) name match
      // selects the contact; a miss keeps the field empty + shows the hint.
      if (!editing && extractedName) {
        const match = d.contacts.find((c) => c.name.trim().toLowerCase() === extractedName.toLowerCase());
        if (match) setForm((f) => ({ ...f, contactId: match.id }));
        else setPersonHint(extractedName);
      }
    }).catch(() => {});
  }, [open, editing, prefill]);

  const set = (k: keyof typeof form) => (v: string) => setForm((f) => ({ ...f, [k]: v }));

  /** Exact case-insensitive title twin among the loaded opportunities
   *  (the record being edited never counts as its own duplicate). */
  const findDuplicate = React.useCallback(
    (title: string): Opportunity | null => {
      const needle = title.trim().toLowerCase();
      if (!needle) return null;
      return existing.find((o) => o.id !== editing?.id && o.title.trim().toLowerCase() === needle) ?? null;
    },
    [existing, editing]
  );

  // Duplicate-title watch — debounced while typing so the warning appears
  // before the user can hit Create. A soft signal, never field validation.
  React.useEffect(() => {
    if (!open) return;
    const id = setTimeout(() => setDupMatch(findDuplicate(form.title)), 300);
    return () => clearTimeout(id);
  }, [form.title, open, findDuplicate]);

  // A record created elsewhere may carry a currency outside the standard set — keep it selectable.
  const currencyOptions = (CURRENCIES as readonly string[]).includes(form.currency)
    ? [...CURRENCIES]
    : [form.currency, ...CURRENCIES];

  const submit = async () => {
    if (!form.title.trim()) {
      setTitleError(true); // inline hint only — one feedback channel, no duplicate toast
      return;
    }
    // Duplicate-title soft gate: re-check synchronously (typing can outrun the
    // debounce) and require the acknowledgment — creating a duplicate stays
    // possible once the amber warning is acknowledged. Not a validation error.
    const dup = findDuplicate(form.title);
    setDupMatch(dup);
    if (dup && !dupAck) return;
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
          <DialogDescription className="text-[13px]">{editing ? EDIT_SUB[lang] : t("captureNote")}</DialogDescription>
        </DialogHeader>
        <div className="space-y-4">
          <div className="space-y-1.5">
              <Label className="text-[13px]">{t("name")} *</Label>
              <Input
                value={form.title}
                onChange={(e) => { setTitleError(false); setDupAck(false); set("title")(e.target.value); }}
                className={`h-9 text-[13px] ${fieldGlow}`}
                aria-invalid={titleError || undefined}
                placeholder={t("oppTitlePlaceholder")}
              />
              {titleError && <p className="text-[11.5px] text-destructive">{t("titleRequired")}</p>}
              {/* Duplicate-title soft warning — informational amber, acknowledgment
                  via checkbox; never blocks creating an intentional duplicate. */}
              {dupMatch && (
                <div role="alert" className="rounded-lg border border-amber-500/25 bg-amber-500/10 px-3 py-2">
                  <p className="flex items-start gap-1.5 text-[11.5px] leading-relaxed text-amber-700 dark:text-amber-400">
                    <AlertTriangle className="size-3.5 shrink-0 translate-y-px" aria-hidden />
                    <span>{dupTitleWarning(mediumDate(dupMatch.createdAt, lang), lang)}</span>
                  </p>
                  <label className="mt-1.5 flex cursor-pointer items-center gap-2 text-[11.5px] font-medium text-amber-800 dark:text-amber-300">
                    <Checkbox
                      checked={dupAck}
                      onCheckedChange={(v) => setDupAck(v === true)}
                      className="border-amber-600/40 data-checked:border-primary data-checked:bg-primary"
                    />
                    {DUP_ACK_LABEL[lang]}
                  </label>
                </div>
              )}
            </div>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div className="space-y-1.5">
                <Label className="text-[13px]">{t("category")}</Label>
                <Select value={form.category} onValueChange={set("category")}>
                  <SelectTrigger className="h-9 text-[13px]"><SelectValue /></SelectTrigger>
                  <SelectContent>{CATEGORIES.map((c) => <SelectItem key={c} value={c}>{t(c.toLowerCase() as never)}</SelectItem>)}</SelectContent>
                </Select>
              </div>
            <div className="grid grid-cols-[1fr_6.5rem] gap-2">
              <div className="space-y-1.5">
                <Label className="text-[13px]">{t("budget")}</Label>
                <Input type="number" min="0" value={form.budget} onChange={(e) => set("budget")(e.target.value)} className={`h-9 tnum text-[13px] ${fieldGlow}`} aria-label={t("budget")} placeholder={lang === "ar" ? "٠" : "0"} />
              </div>
              <div className="space-y-1.5">
                <Label className="text-[13px]">{t("currency")}</Label>
                <Select value={form.currency} onValueChange={set("currency")}>
                  <SelectTrigger className="h-9 text-[13px]"><SelectValue /></SelectTrigger>
                  <SelectContent>{currencyOptions.map((c) => <SelectItem key={c} value={c}>{currencyLabel(c, lang === "ar" ? "ar" : "en")}</SelectItem>)}</SelectContent>
                </Select>
              </div>
            </div>
          </div>

          <Button
            type="button"
            variant="ghost"
            size="sm"
            className="press -ms-2 h-8 gap-1.5 px-2 text-[13px] text-muted-foreground"
            aria-expanded={more}
            aria-controls="opp-more-details"
            onClick={() => setMore((v) => !v)}
          >
            <ChevronDown className={cn("size-3.5 transition-transform", more && "rotate-180")} aria-hidden />
            {more ? t("fewerDetails") : t("moreDetails")}
          </Button>

          {more && (
            <div id="opp-more-details" className="space-y-5">
              <FormSection eyebrow={FORM_BASICS[lang]}>
              <div className="space-y-1.5">
                <Label className="text-[13px]">{t("priority")}</Label>
                <Select value={form.priority} onValueChange={set("priority")}>
                  <SelectTrigger className="h-9 text-[13px]"><SelectValue /></SelectTrigger>
                  <SelectContent>{PRIORITIES.map((p) => <SelectItem key={p} value={p}>{priorityLabels[p]?.[lang] ?? p}</SelectItem>)}</SelectContent>
                </Select>
              </div>
            <div className="space-y-1.5">
              <Label className="text-[13px]">{t("description")}</Label>
              <Textarea value={form.description} onChange={(e) => set("description")(e.target.value)} rows={2} className={`text-[13px] ${fieldGlow}`} />
            </div>
              </FormSection>


          <FormSection eyebrow={FORM_STRUCTURE[lang]}>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div className="space-y-1.5">
                <Label className="text-[13px]">{t("requirements")}</Label>
                <Textarea value={form.requirements} onChange={(e) => set("requirements")(e.target.value)} rows={2} className={`text-[13px] ${fieldGlow}`} placeholder={t("requirementsPlaceholder")} />
              </div>
              <div className="space-y-1.5">
                <Label className="text-[13px]">{t("offer")}</Label>
                <Textarea value={form.offer} onChange={(e) => set("offer")(e.target.value)} rows={2} className={`text-[13px] ${fieldGlow}`} placeholder={t("offerPlaceholder")} />
              </div>
            </div>
          </FormSection>

              <FormSection eyebrow={FORM_VALUE[lang]}>
              <div className="space-y-1.5">
                <Label className="text-[13px]">{t("location")}</Label>
                <Input value={form.location} onChange={(e) => set("location")(e.target.value)} className={`h-9 text-[13px] ${fieldGlow}`} aria-label={t("location")} placeholder={lang === "ar" ? "الرياض" : "Riyadh"} />
              </div>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div className="space-y-1.5">
                <Label className="text-[13px]">{t("timeline")}</Label>
                {/* Canonical keys authored here (D25); a stored value outside the
                    canonical set (AI-extracted free text, legacy spellings) keeps
                    rendering as an extra item — data is never silently changed. */}
                <Select value={form.timeline || "none"} onValueChange={(v) => set("timeline")(v === "none" ? "" : v)}>
                  <SelectTrigger className="h-9 text-[13px]"><SelectValue /></SelectTrigger>
                  <SelectContent>
                    <SelectItem value="none">—</SelectItem>
                    {TIMELINE_OPTIONS.map((k) => (
                      <SelectItem key={k} value={k}>{timelineLabel(k, lang)}</SelectItem>
                    ))}
                    {form.timeline && !(TIMELINE_OPTIONS as readonly string[]).includes(form.timeline) && (
                      <SelectItem value={form.timeline}>{timelineLabel(form.timeline, lang)}</SelectItem>
                    )}
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-1.5">
                <Label className="text-[13px]">{t("visibility")}</Label>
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
              <Label className="text-[13px]">{t("relatedPerson")}</Label>
              <Select value={form.contactId || "none"} onValueChange={(v) => { set("contactId")(v === "none" ? "" : v); setPersonHint(null); }}>
                <SelectTrigger className="h-9 text-[13px]"><SelectValue /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="none">—</SelectItem>
                  {contacts.map((c) => <SelectItem key={c.id} value={c.id}>{biText(lang, c.name, c.nameAr) ?? c.name}</SelectItem>)}
                </SelectContent>
              </Select>
              {/* Honest AI-draft hint: the extracted person exists in the capture
                  but not in People — the user links or adds deliberately. */}
              {personHint && !form.contactId && (
                <div className="rounded-lg border border-dashed border-border bg-muted/40 px-3 py-2">
                  <p className="flex items-center gap-1.5 text-[11.5px]">
                    <User className="size-3 shrink-0 text-muted-foreground" aria-hidden />
                    <span className="font-medium text-muted-foreground">{t("draftPersonChip")}:</span>
                    <span dir="auto" className="min-w-0 flex-1 truncate font-medium">{personHint}</span>
                  </p>
                  <p className="mt-0.5 text-[11px] leading-relaxed text-muted-foreground">{t("draftPersonUnlinked")}</p>
                </div>
              )}
            </div>
          </FormSection>
            </div>
          )}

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
