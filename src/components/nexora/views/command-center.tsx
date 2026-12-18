"use client";

import * as React from "react";
import { useResourceRefresh } from "@/lib/use-refresh-stream";
import { useNexora } from "@/lib/store";
import { makeT, localDigits, biText, placeListLabel, type Lang, type DictKey } from "@/lib/i18n";
import { api, type Opportunity, type TaskRow, type InboxRow, type DealRow, type MatchRow } from "@/lib/api-client";
import { matchCriterionLabel, matchDetailText, matchActionText } from "@/lib/matching-i18n";
import { excludeBriefPairs } from "@/lib/brief-pairs";
import { formatMoney } from "@/lib/money";
import { harajReason, type HarajFit } from "@/lib/listings/rank";
import { cn } from "@/lib/utils";
import { useToast } from "@/hooks/use-toast";
import {
  StatusBadge, LoadingRows, ErrorState, SectionTitle, ScoreRing, Money, EmptyState,
  InlineSpinner, Eyebrow, PageContainer, Chip, relativeTime, StatTile, DueChip,
} from "../shared";
import { NewRequestSheet } from "../new-request-sheet";
import { Stagger, StaggerItem, CountUp, Shimmer } from "../motion-primitives";
import { Button } from "@/components/ui/button";
import {
  ArrowRight, ArrowLeftRight, ChevronDown, CalendarClock, Check, Handshake, Inbox, MessagesSquare, Plus, Sparkles, Tag, Target, X, Zap,
} from "lucide-react";

/* =====================================================================
   Command Center — the daily front door.
   What to do next comes first (#23): the daily brief (D54), then the match
   queue, then follow-ups, pipeline and commissions; stats and channel health
   come last. Captures and deals live in their own views (KPI tiles link
   there). Every row opens the record it describes, not just its view.
   ===================================================================== */

/** Category labels resolve through i18n — single source of truth. */
const CATEGORY_I18N: Record<string, DictKey> = {
  BUYER: "buyer",
  SELLER: "seller",
  INVESTOR: "investor",
  PARTNERSHIP: "partnership",
  INTERMEDIARY: "intermediary",
  OTHER: "other",
};

const GREETINGS = {
  morning: { en: "Good morning", ar: "صباح الخير" },
  afternoon: { en: "Good afternoon", ar: "مساء الخير" },
  evening: { en: "Good evening", ar: "مساء الخير" },
} as const;

type BriefItem =
  | { kind: "match"; id: string; otherId: string; title: string; titleAr: string | null; otherTitle: string; otherTitleAr: string | null; score: number; matched: number; total: number }
  | { kind: "haraj"; id: string; otherId: string; title: string; titleAr: string | null; otherTitle: string; otherTitleAr: string | null; fit: HarajFit }
  | { kind: "deal"; id: string; title: string; titleAr: string | null; lastActivityAt: string }
  | { kind: "task"; id: string; title: string; titleAr: string | null; dueAt: string };

interface Dash {
  /** D54 daily brief — a few rule-based items, server-filtered by visibility. */
  brief?: BriefItem[];
  counts: { openOpportunities: number; pendingFollowUps: number; newInbox: number; activeDeals: number; suggestedMatches: number };
  tasks: { overdue: TaskRow[]; dueSoon: TaskRow[]; upcoming: TaskRow[] };
  recentCaptures: InboxRow[];
  activeDeals: DealRow[];
  commissionSummary: {
    items: Array<{ dealId: string; title: string; titleAr?: string | null; currency: string; myEarnedCents: number; status: string }>;
    byCurrency: Array<{ currency: string; totalCents: number }>;
  };
  suggestedMatches: MatchRow[];
  channels?: {
    serviceOnline: boolean;
    connections: Array<{ id: string; provider: string; status: string; phone: string | null; watching: number }>;
  };
}

/* =====================================================================
   Setup card — one-time automation onboarding (D19).
   Appears only while no channel is linked; every step lights up by itself
   as the system does its work. Dismissible, and it never comes back once a
   channel is connected — onboarding completes itself.
   ===================================================================== */

const SETUP_DISMISS_KEY = "nexora-setup-dismissed";

/** Stored dismissal, read via useSyncExternalStore (react-hooks v7
 *  set-state-in-effect migration) — the store→state sync React manages,
 *  replacing the old setState-in-effect mount read. No-op subscribe: the
 *  value is read per render like the old read-once-on-mount (no cross-tab
 *  live-sync, which the old code did not have either). */
function subscribeDismissal(_onChange: () => void) {
  return () => {};
}

function readDismissal(): boolean {
  try {
    return window.localStorage.getItem(SETUP_DISMISS_KEY) === "1";
  } catch {
    // storage unavailable — treat as not dismissed (same as the old catch)
    return false;
  }
}

function serverDismissal(): boolean {
  // Hidden until the stored dismissal is checked — never flashes on reload.
  return true;
}

function SetupCard({ serviceOnline }: { serviceOnline: boolean }) {
  const { lang, setView } = useNexora();
  const t = makeT(lang);
  const storedDismissed = React.useSyncExternalStore(subscribeDismissal, readDismissal, serverDismissal);
  /** In-session dismissal (the X button) — overlays the stored value. */
  const [locallyDismissed, setLocallyDismissed] = React.useState(false);
  const dismissed = locallyDismissed || storedDismissed;
  const [stats, setStats] = React.useState<{ connections: number } | null>(null);

  React.useEffect(() => {
    api<{ stats: { connections: number; watchedSources: number } }>("/api/connections")
      .then((d) => setStats({ connections: d.stats.connections }))
      .catch(() => setStats({ connections: 0 }));
  }, []);

  const dismiss = () => {
    setLocallyDismissed(true);
    try {
      window.localStorage.setItem(SETUP_DISMISS_KEY, "1");
    } catch {
      /* storage unavailable — the dismissal just won't persist */
    }
  };

  // Once ANY channel is linked the card is gone for good — the workspace is
  // automated and the card's job is done.
  if (dismissed || !stats || stats.connections > 0) return null;

  return (
    <section aria-label={t("setupCardTitle")} className="flex items-center gap-3 rounded-xl border border-border bg-card px-3.5 py-2.5">
      <Zap className="h-4 w-4 shrink-0 text-muted-foreground" aria-hidden />
      <p className="min-w-0 flex-1 text-[13px] leading-snug text-muted-foreground">{t("setupCardSub")}</p>
      <Button variant="outline" size="sm" className="press h-8 shrink-0 gap-1.5 text-[12.5px] max-sm:h-11" onClick={() => setView("channels")}>
        <MessagesSquare className="h-3.5 w-3.5" aria-hidden />
        {/* #56: never invite "Connect" while the connector is offline. */}
        <span className="max-sm:sr-only">{serviceOnline ? t("setupCta") : t("manageInChannels")}</span>
      </Button>
      <Button variant="ghost" size="icon" className="press size-8 shrink-0 max-sm:size-11" onClick={dismiss} aria-label={t("setupDismiss")}>
        <X className="h-3.5 w-3.5" aria-hidden />
      </Button>
    </section>
  );
}

export function CommandCenterView() {
  const { lang, user, setView, openRecord, startOpportunityDraft } = useNexora();
  const t = makeT(lang);
  const [data, setData] = React.useState<Dash | null>(null);
  const [error, setError] = React.useState<string | null>(null);
  const [loading, setLoading] = React.useState(true);

  // `silent` refreshes data without blanketing the page in skeletons —
  // used after optimistic decisions so one action never loses the user's place.
  const load = React.useCallback(async (silent = false) => {
    if (!silent) setLoading(true);
    setError(null);
    try {
      const d = await api<Dash>("/api/dashboard");
      setData(d);
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      if (!silent) setLoading(false);
    }
  }, []);

  // Refresh orchestrator (D34): the dashboard is live — any upstream change
  // (captures, tasks, matches, deals, channels) silently refetches it.
  useResourceRefresh(
    ["opportunities", "inbox", "tasks", "deals", "connections", "contacts", "notifications"],
    () => void load(true),
  );

  React.useEffect(() => {
    // Initial fetch. `loading` starts true and `error` starts null, so the
    // synchronous flag flips inside `load` are no-ops on this mount-only run;
    // the call hops to a microtask so no setState runs in the effect body
    // (react-hooks v7 set-state-in-effect) — same tick, before paint.
    queueMicrotask(() => void load());
    // Refetch on window focus — silent, so returning to the tab never flashes
    // skeletons. Idle polling stays the shell's job, not the view's.
    const onFocus = () => load(true);
    window.addEventListener("focus", onFocus);
    return () => {
      window.removeEventListener("focus", onFocus);
    };
  }, [load]);

  const hour = new Date().getHours();
  // Today's focus expand state — declared before any early return (hooks order).
  const [showAllMatches, setShowAllMatches] = React.useState(false);
  const [requestOpen, setRequestOpen] = React.useState(false);
  const greeting = hour < 12 ? GREETINGS.morning[lang] : hour < 18 ? GREETINGS.afternoon[lang] : GREETINGS.evening[lang];
  const firstName = user ? (biText(lang, user.name, user.nameAr) ?? user.name).split(" ")[0] : null;

  const dateLine = new Intl.DateTimeFormat(lang === "ar" ? "ar-SA" : "en-GB", {
    calendar: "gregory",
    weekday: "long",
    day: "numeric",
    month: "long",
    year: "numeric",
  }).format(new Date());

  if (error) {
    return (
      <PageContainer>
        <ErrorState message={error} onRetry={() => load()} retryLabel={t("retry")} />
      </PageContainer>
    );
  }

  /* KPI band — the day's pulse, one number per business question. */
  const kpis = [
    { label: t("openOpportunities"), value: data?.counts.openOpportunities ?? 0, onClick: () => setView("opportunities") },
    { label: t("pendingFollowUps"), value: data?.counts.pendingFollowUps ?? 0, onClick: () => setView("actions") },
    { label: t("newInbox"), value: data?.counts.newInbox ?? 0, onClick: () => setView("inbox") },
    { label: t("activeDeals"), value: data?.counts.activeDeals ?? 0, onClick: () => setView("deals") },
  ];

  // "More matches" never repeats the match already shown as a "Do next" row.
  const queue = data ? excludeBriefPairs(data.suggestedMatches, (data.brief ?? []).slice(0, BRIEF_CAP)) : [];
  const hasAnyMatch = (data?.suggestedMatches.length ?? 0) > 0;
  const matchCount = queue.length;
  const briefCount = Math.min(data?.brief?.length ?? 0, BRIEF_CAP);

  // Today's focus shows the top 3 matches — the day's decisions, not the whole
  // queue. The rest stay one "View all" tap away (expand-in-place).
  const FOCUS_CAP = 2;
  const focusMatches = showAllMatches ? queue : queue.slice(0, FOCUS_CAP);

  return (
    <PageContainer className="space-y-5">
      <header className="animate-fade-in flex items-end justify-between gap-3 pt-2">
        <div className="min-w-0">
          <Eyebrow className="mb-1.5">{dateLine}</Eyebrow>
          <h1 className="text-[28px] font-semibold leading-tight tracking-tight rtl:leading-snug">
            {greeting}{firstName ? (lang === "ar" ? `، ${firstName}` : `, ${firstName}`) : ""}
          </h1>
          {briefCount > 0 && (
            <p className="mt-1 text-[15px] text-muted-foreground">
              {briefCount === 1 ? t("ccSummaryOne") : t("ccSummaryMany").replace("{n}", localDigits(lang, briefCount))}
            </p>
          )}
        </div>
        <Button size="sm" data-testid="new-request" className="press h-8 max-sm:h-11 shrink-0 gap-1.5 text-[13px]" onClick={() => setRequestOpen(true)}>
          <Plus className="h-3.5 w-3.5" aria-hidden /> {t("newRequest")}
        </Button>
      </header>

      {/* New request (D71) — record what a contact wants in one form, then
          open the stored record so its matches are on screen. */}
      <NewRequestSheet
        open={requestOpen}
        onOpenChange={setRequestOpen}
        onCreated={(o) => openRecord("opportunity", o.id)}
      />

      <div className="grid min-w-0 gap-6 lg:grid-cols-[minmax(0,1fr)_300px] lg:items-start lg:gap-8">
        <div className="min-w-0 space-y-8">
        {/* Daily brief (D54) — what to do next, before anything else. */}
        <DailyBrief items={data?.brief ?? []} loading={loading} />

        {/* Today's focus — the match queue. The core intelligent action. */}
        {(loading || !hasAnyMatch || matchCount > 0) && (
        <section aria-label={t("suggestedMatches")} className="min-w-0">
          <SectionTitle title={t("ccMatchesTitle")} />
          <div className="mt-3">
            {loading && <LoadingRows rows={2} />}
            {!loading && !hasAnyMatch && (
              <EmptyState
                title={t("emptyCommand")}
                icon={Sparkles}
                primary={{ label: t("newOpportunity"), icon: Plus, onClick: () => startOpportunityDraft({}) }}
              />
            )}
            {!loading && focusMatches.length > 0 && (
              <ul className="divide-y divide-border overflow-hidden rounded-xl border border-border">
                {focusMatches.map((m) => (
                  <MatchCard key={`${m.a.id}-${m.b.id}`} match={m} onDecided={() => load(true)} />
                ))}
              </ul>
            )}
            {!loading && matchCount > FOCUS_CAP && (
              <Button
                variant="ghost"
                size="sm"
                className="press mt-2 h-11 w-full text-[13px] text-muted-foreground sm:h-8"
                onClick={() => setShowAllMatches((v) => !v)}
              >
                {showAllMatches
                  ? t("showLess")
                  : t("ccShowAll").replace("{n}", localDigits(lang, matchCount))}
              </Button>
            )}
          </div>
        </section>
        )}
        </div>
        <aside className="min-w-0 space-y-6">
        {/* At a glance — the day's pulse, one number per business question.
            Clickable affordance is baked into StatTile's own button variant. */}
        <section aria-label={t("ccAtGlance")} className="min-w-0">
          <SectionTitle title={t("ccAtGlance")} />
          <div className="mt-3 grid grid-cols-2 overflow-hidden rounded-xl border border-border bg-card">
            {kpis.map((k, i) => (
              <button
                key={k.label}
                type="button"
                onClick={k.onClick}
                className={cn(
                  "press min-h-[76px] px-4 py-3.5 text-start transition-colors hover:bg-muted/40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring/50",
                  i % 2 === 0 && "border-e border-border",
                  i < 2 && "border-b border-border",
                )}
              >
                {loading ? (
                  <Shimmer className="h-7 w-10 rounded-md" />
                ) : (
                  <span className="tnum block text-[24px] font-semibold leading-tight tracking-tight">{localDigits(lang, k.value)}</span>
                )}
                <span className="mt-0.5 block text-[12.5px] leading-snug text-muted-foreground">{k.label}</span>
              </button>
            ))}
          </div>
        </section>

          {/* Commissions — currency-safe totals */}
          <section className="min-w-0 rounded-xl border border-border bg-card p-4" aria-label={t("commissionSummary")}>
            <div>
              <p className="text-[12.5px] text-muted-foreground">{t("ccCommissionsByCurrency")}</p>
              {loading ? (
                <Shimmer className="mt-2 h-8 w-32 rounded-md" />
              ) : data && data.commissionSummary.byCurrency.length > 0 ? (
                data.commissionSummary.byCurrency.map((c) => (
                  <p key={c.currency} className="font-tnum tnum mt-1 text-[26px] font-semibold leading-tight tracking-tight text-foreground first:mt-0">
                    {/* Money is never animated — the exact total renders at once. */}
                    <CountUp
                      value={c.totalCents}
                      immediate
                      format={(n) => formatMoney(Math.round(n), c.currency, lang)}
                    />
                  </p>
                ))
              ) : (
                <div className="mt-2">
                  <EmptyState compact icon={Handshake} title={t("noCommissionEntries")} />
                </div>
              )}
            </div>
            <Button variant="ghost" size="sm" className="press -ms-2 mt-2 h-9 gap-1 text-[13px] text-muted-foreground sm:h-8" onClick={() => setView("deals")}>
              {t("ccViewDeals")} <ArrowRight className="h-3.5 w-3.5 rtl:rotate-180" aria-hidden />
            </Button>
          </section>
        </aside>
      </div>

      {/* One-time automation onboarding — only while no channel is linked */}
      <SetupCard serviceOnline={data?.channels?.serviceOnline ?? false} />

      {/* Channel health strip — answers "is my listening working?" at a
          glance: service dot + per-channel live/reconnect state + watched
          count. Hidden entirely while no channel exists (SetupCard owns that
          onboarding moment). Whole strip opens the Channels view. */}
      {!loading && data?.channels && data.channels.connections.length > 0 && (
        <button
          type="button"
          onClick={() => setView("channels")}
          className="group flex w-full items-center gap-3 rounded-xl border border-border bg-card elev-1 p-3 text-start transition-colors hover:border-border/80 hover:bg-muted/40"
        >
          <span
            aria-hidden
            className={cn(
              "size-2 shrink-0 rounded-full",
              data.channels.serviceOnline ? "bg-emerald-500" : "bg-destructive",
            )}
          />
          <span className="min-w-0 flex-1 flex flex-wrap items-center gap-x-2 gap-y-1 text-[13px]">
            <span className="font-medium text-foreground">{t("channelsSection")}</span>
            {data.channels.connections.map((c) => {
              const live = c.status === "CONNECTED" && data.channels!.serviceOnline;
              return (
                <span key={c.id} className="inline-flex items-center gap-1.5 text-muted-foreground">
                  <span aria-hidden className="text-muted-foreground">·</span>
                  <span>{c.provider === "WHATSAPP" ? t("whatsapp") : t("telegram")}</span>
                  <span className={live ? "font-medium text-emerald-600 dark:text-emerald-400" : "font-medium text-destructive"}>
                    {live ? t("liveChip") : c.status === "LINKING" ? t("statusLinking") : t("reconnectNeeded")}
                  </span>
                  {live && c.watching > 0 && (
                    <span className="tnum">{t("watchingChats").replace("{n}", localDigits(lang, c.watching))}</span>
                  )}
                </span>
              );
            })}
          </span>
          <ArrowRight className="h-4 w-4 shrink-0 text-muted-foreground transition-transform group-hover:translate-x-0.5 rtl:rotate-180 rtl:group-hover:-translate-x-0.5" aria-hidden />
        </button>
      )}

    </PageContainer>
  );
}

/* ================= Match card — optimistic decide, explainable ================= */

function MatchCard({ match, onDecided }: { match: MatchRow; onDecided: () => void }) {
  const { lang, openRecord } = useNexora();
  const t = makeT(lang);
  const { toast } = useToast();
  const [busy, setBusy] = React.useState(false);
  const [removed, setRemoved] = React.useState(false);
  const [open, setOpen] = React.useState(false);

  if (removed) return null;

  const decide = async (status: "ACCEPTED" | "DISMISSED") => {
    if (busy) return;
    setBusy(true);
    setRemoved(true); // optimistic — the card leaves immediately
    try {
      await api("/api/matches", {
        method: "POST",
        json: { opportunityAId: match.a.id, opportunityBId: match.b.id, status },
      });
      toast({
        title: status === "ACCEPTED" ? t("ccMatchAccepted") : t("ccMatchDismissed"),
        // The accepted match is no longer a dead end — say where the deal is
        // born AND take the user there (toast action deep-links via the same
        // openRecord mechanism the notification bell uses).
        description: status === "ACCEPTED"
          ? `${biText(lang, match.a.title, match.a.titleAr) ?? match.a.title} ↔ ${biText(lang, match.b.title, match.b.titleAr) ?? match.b.title} · ${t("matchAcceptedDealHint")}`
          : undefined,
        action:
          status === "ACCEPTED"
            ? {
                label: lang === "ar" ? "عرض" : "View",
                onClick: () => openRecord("opportunity", match.a.id),
              }
            : undefined,
      });
      onDecided(); // silent refresh — counts/pipeline may have shifted
    } catch (e) {
      setRemoved(false); // revert — the decision failed
      toast({
        title: t("errorTitle"),
        description: e instanceof Error ? e.message : String(e),
        variant: "destructive",
      });
    } finally {
      setBusy(false);
    }
  };

  const matchedReasons = match.reasons.filter((r) => r.matched);
  const titleA = biText(lang, match.a.title, match.a.titleAr) ?? match.a.title;
  const titleB = biText(lang, match.b.title, match.b.titleAr) ?? match.b.title;
  const roleA = t(CATEGORY_I18N[match.a.category] ?? "other");
  const roleB = t(CATEGORY_I18N[match.b.category] ?? "other");
  const fit = t("ccReasonsFit")
    .replace("{matched}", localDigits(lang, matchedReasons.length))
    .replace("{total}", localDigits(lang, match.reasons.length));
  const linkCls =
    "block max-w-full min-w-0 truncate text-start underline-offset-2 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/50 rounded-[4px]";

  return (
    <li className="animate-fade-in bg-card">
      <div className="flex items-center gap-3 px-3.5 py-3">
        {/* ScoreRing's ProgressRing carries role="img" with a localized label. */}
        <ScoreRing score={match.score} size={36} />
        <div className="min-w-0 flex-1">
          <span className="flex min-w-0 flex-col items-start text-[13.5px] font-medium leading-snug text-foreground md:flex-row md:items-baseline md:gap-1.5">
            <button type="button" dir="auto" onClick={() => openRecord("opportunity", match.a.id)} className={linkCls}>{titleA}</button>
            <span aria-hidden className="hidden md:inline md:shrink-0">↔</span>
            <button type="button" dir="auto" onClick={() => openRecord("opportunity", match.b.id)} className={linkCls}>{titleB}</button>
          </span>
          <span className="mt-0.5 block truncate text-[12px] leading-snug text-muted-foreground">
            <span className="tnum">{fit}</span> · {roleA} ↔ {roleB}
          </span>
        </div>
        <Button
          type="button"
          variant="outline"
          size="sm"
          className="press h-8 shrink-0 text-[12.5px] max-sm:h-11"
          disabled={busy}
          aria-label={t("acceptMatch")}
          onClick={() => decide("ACCEPTED")}
        >
          {t("ccAccept")}
        </Button>
        <Button
          type="button"
          variant="ghost"
          size="icon"
          className="press size-8 shrink-0 text-muted-foreground max-sm:size-11"
          aria-expanded={open}
          aria-label={t("ccDetails")}
          onClick={() => setOpen((v) => !v)}
        >
          <ChevronDown className={cn("h-4 w-4 transition-transform", open && "rotate-180")} aria-hidden />
        </Button>
      </div>
      {open && (
        <div className="space-y-1.5 border-t border-border bg-muted/40 px-3.5 py-3">
          {match.reasons.map((r) => (
            <p key={r.key ?? r.name} className={cn("flex items-start gap-2 text-[12px] leading-relaxed", r.matched ? "text-foreground" : "text-muted-foreground")}>
              <span
                aria-hidden
                className={cn("mt-1.5 size-1.5 shrink-0 rounded-full", r.matched ? "bg-emerald-600" : "bg-muted-foreground/40")}
              />
              <span>
                <span className="font-medium">{matchCriterionLabel(r.key, lang, r.name)}:</span>{" "}
                {typeof r.detail === "string" ? r.detail : matchDetailText(r.detail, lang)}
              </span>
            </p>
          ))}
          {match.missing.length > 0 && (
            <p className="text-[12px] leading-relaxed text-muted-foreground">
              <span className="font-medium">{t("missingInfo")}:</span>{" "}
              {match.missing.map((m) => (typeof m === "string" ? m : matchDetailText(m, lang))).join(" · ")}
            </p>
          )}
          <p className="text-[12px] font-medium leading-relaxed text-foreground">
            {t("nextAction")}: <span className="font-normal">{typeof match.action === "string" ? match.action : matchActionText(match.action, lang)}</span>
          </p>
          <div className="flex justify-end pt-1">
            <Button type="button" variant="ghost" size="sm" className="press h-8 text-[12.5px] text-muted-foreground max-sm:h-11" disabled={busy} onClick={() => decide("DISMISSED")}>
              {t("ccNotNow")}
            </Button>
          </div>
        </div>
      )}
    </li>
  );
}

/* ================= Daily brief (D54, D69) — a few explainable items ================= */

/** Fill `{name}` placeholders of a dictionary string. */
function fill(template: string, params: Record<string, string>): string {
  return template.replace(/\{(\w+)\}/g, (m, k: string) => params[k] ?? m);
}

const BRIEF_CAP = 3;
const BRIEF_ICON = { match: Sparkles, haraj: Tag, deal: Handshake, task: CalendarClock } as const;

function DailyBrief({ items, loading }: { items: BriefItem[]; loading: boolean }) {
  const { lang, openRecord } = useNexora();
  const t = makeT(lang);

  if (loading) {
    return (
      <section aria-label={t("briefTitle")} className="rounded-xl border border-border bg-card elev-1 p-4">
        <LoadingRows rows={2} />
      </section>
    );
  }

  // Nothing qualifies: one quiet line, never an empty card.
  if (items.length === 0) {
    return (
      <section aria-label={t("briefTitle")}>
        <p className="flex items-center gap-2 text-[13px] text-muted-foreground">
          <Check className="h-4 w-4 shrink-0 text-emerald-600 dark:text-emerald-400" aria-hidden />
          {t("briefEmpty")}
        </p>
      </section>
    );
  }

  const shown = items.slice(0, BRIEF_CAP);

  return (
    <section aria-label={t("briefTitle")} className="min-w-0">
      <SectionTitle title={t("ccDoNext")} />
      <ul className="mt-3 divide-y divide-border overflow-hidden rounded-xl border border-border">
        {shown.map((item, i) => {
          const Icon = BRIEF_ICON[item.kind];
          let title: string;
          let label: string;
          let why: string;
          let open: () => void;
          let act: string;
          if (item.kind === "match") {
            title = `${biText(lang, item.title, item.titleAr) ?? item.title} ↔ ${biText(lang, item.otherTitle, item.otherTitleAr) ?? item.otherTitle}`;
            label = t("briefMatchLabel");
            why = fill(t("briefWhyMatch"), {
              score: localDigits(lang, item.score),
              matched: localDigits(lang, item.matched),
              total: localDigits(lang, item.total),
            });
            open = () => openRecord("opportunity", item.id);
            act = t("briefActReview");
          } else if (item.kind === "haraj") {
            // A new Haraj ad for a want (D69): same plain reason line as the opportunity detail.
            title = `${biText(lang, item.title, item.titleAr) ?? item.title} ↔ ${biText(lang, item.otherTitle, item.otherTitleAr) ?? item.otherTitle}`;
            label = t("briefHarajLabel");
            why = harajReason(item.fit, lang);
            open = () => openRecord("opportunity", item.id);
            act = t("briefActReview");
          } else if (item.kind === "deal") {
            title = biText(lang, item.title, item.titleAr) ?? item.title;
            label = t("briefDealLabel");
            why = fill(t("briefWhyDeal"), { time: relativeTime(item.lastActivityAt, lang) });
            open = () => openRecord("deal", item.id);
            act = t("briefActOpenDeal");
          } else {
            title = biText(lang, item.title, item.titleAr) ?? item.title;
            label = t("briefTaskLabel");
            why = fill(t("briefWhyTask"), { time: relativeTime(item.dueAt, lang) });
            open = () => openRecord("task", item.id);
            act = t("briefActOpen");
          }
          return (
            <li key={`${item.kind}-${i}`} data-brief={item.kind} className="flex items-center gap-3 bg-card px-3.5 py-3 transition-colors hover:bg-accent/30">
              <button
                type="button"
                onClick={open}
                className="press flex min-w-0 flex-1 items-center gap-3 rounded-lg text-start focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/50"
              >
                <span aria-hidden className="grid size-9 shrink-0 place-items-center rounded-lg border border-border text-muted-foreground">
                  <Icon className="h-4 w-4" />
                </span>
                <span className="min-w-0 flex-1">
                  <span dir="auto" className="line-clamp-2 md:line-clamp-1 text-[13.5px] font-medium leading-snug text-foreground">{title}</span>
                  <span className="mt-0.5 block truncate text-[12px] leading-snug text-muted-foreground">
                    <span className="font-medium">{label}</span> · <span className="tnum">{why}</span>
                  </span>
                </span>
              </button>
              <Button type="button" variant="outline" size="sm" className="press h-8 shrink-0 text-[12.5px] max-sm:h-11" onClick={open}>
                {act}
              </Button>
            </li>
          );
        })}
      </ul>
    </section>
  );
}
