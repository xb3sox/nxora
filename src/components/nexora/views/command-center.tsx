"use client";

import * as React from "react";
import { useResourceRefresh } from "@/lib/use-refresh-stream";
import { useNexora } from "@/lib/store";
import { makeT, localDigits, biText, placeListLabel, type Lang, type DictKey } from "@/lib/i18n";
import { api, type Opportunity, type TaskRow, type InboxRow, type DealRow, type MatchRow } from "@/lib/api-client";
import { matchCriterionLabel, matchDetailText, matchActionText } from "@/lib/matching-i18n";
import { formatMoney } from "@/lib/money";
import { harajReason, type HarajFit } from "@/lib/listings/rank";
import { cn } from "@/lib/utils";
import { useToast } from "@/hooks/use-toast";
import {
  StatusBadge, PriorityBadge, LoadingRows, ErrorState, SectionTitle, ScoreRing, Money, EmptyState, UserAvatar,
  InlineSpinner, Eyebrow, PageContainer, Chip, relativeTime, StatTile, DueChip,
} from "../shared";
import { NewRequestSheet } from "../new-request-sheet";
import { Stagger, StaggerItem, CountUp, Shimmer } from "../motion-primitives";
import { Button } from "@/components/ui/button";
import {
  ArrowRight, ArrowLeftRight, CalendarClock, Check, Handshake, Inbox, MessagesSquare, Plus, Sparkles, Tag, Target, X, Zap,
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
  | { kind: "match"; id: string; title: string; titleAr: string | null; otherTitle: string; otherTitleAr: string | null; score: number; matched: number; total: number }
  | { kind: "haraj"; id: string; title: string; titleAr: string | null; otherTitle: string; otherTitleAr: string | null; fit: HarajFit }
  | { kind: "deal"; id: string; title: string; titleAr: string | null; lastActivityAt: string }
  | { kind: "task"; id: string; title: string; titleAr: string | null; dueAt: string };

interface Dash {
  /** D54 daily brief — a few rule-based items, server-filtered by visibility. */
  brief?: BriefItem[];
  counts: { openOpportunities: number; pendingFollowUps: number; newInbox: number; activeDeals: number; suggestedMatches: number };
  priorityOpportunities: Opportunity[];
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

function SetupCard({ hasCaptures, serviceOnline }: { hasCaptures: boolean; serviceOnline: boolean }) {
  const { lang, setView } = useNexora();
  const t = makeT(lang);
  const storedDismissed = React.useSyncExternalStore(subscribeDismissal, readDismissal, serverDismissal);
  /** In-session dismissal (the X button) — overlays the stored value. */
  const [locallyDismissed, setLocallyDismissed] = React.useState(false);
  const dismissed = locallyDismissed || storedDismissed;
  const [stats, setStats] = React.useState<{ connections: number; watched: number } | null>(null);

  React.useEffect(() => {
    api<{ stats: { connections: number; watchedSources: number } }>("/api/connections")
      .then((d) => setStats({ connections: d.stats.connections, watched: d.stats.watchedSources }))
      .catch(() => setStats({ connections: 0, watched: 0 }));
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

  const steps = [
    { label: t("setupStep1"), done: false }, // this card only exists while 0 channels are linked
    { label: t("setupStep2"), done: stats.watched > 0 },
    { label: t("setupStep3"), done: hasCaptures },
  ];

  return (
    <section aria-label={t("setupCardTitle")} className="rounded-xl border border-primary/25 bg-primary/[0.04] p-4">
      {/* Header row carries the primary CTA — the strip stays two rows tall
          (header + steps) instead of three; the CTA sits next to what it
          starts (step 1), not parked in its own row below. */}
      <div className="flex flex-wrap items-start justify-between gap-x-3 gap-y-2.5">
        <div className="min-w-0 flex-1 sm:min-w-[280px]">
          <h2 className="flex items-center gap-2 text-[14px] font-semibold">
            <Zap className="h-4 w-4 text-primary" aria-hidden />
            {t("setupCardTitle")}
          </h2>
          <p className="mt-1 text-[12px] leading-relaxed text-muted-foreground">{t("setupCardSub")}</p>
        </div>
        <div className="flex shrink-0 items-center gap-1.5">
          <Button size="sm" className="press h-8 gap-1.5 text-[13px]" onClick={() => setView("channels")}>
            <MessagesSquare className="h-3.5 w-3.5" aria-hidden />
            {/* #56: never invite "Connect" while the connector is offline. */}
            {serviceOnline ? t("setupCta") : t("manageInChannels")}
          </Button>
          <Button variant="ghost" size="icon" className="press h-9 w-9 sm:h-8 sm:w-8" onClick={dismiss} aria-label={t("setupDismiss")}>
            <X className="h-3.5 w-3.5" aria-hidden />
          </Button>
        </div>
      </div>
      <ol className="mt-3 grid gap-2 sm:grid-cols-3">
        {steps.map((s, i) => (
          <li key={s.label} className="flex items-center gap-2.5 rounded-lg border border-border bg-card elev-1 px-3 py-2.5">
            <span
              aria-hidden
              className={cn(
                "grid size-5 shrink-0 place-items-center rounded-full border text-[10.5px] font-semibold",
                s.done
                  ? "border-emerald-600/30 bg-emerald-600/10 text-emerald-700 dark:text-emerald-400"
                  : "border-border bg-muted text-muted-foreground tnum"
              )}
            >
              {s.done ? <Check className="h-3 w-3" aria-hidden /> : localDigits(lang, i + 1)}
            </span>
            <span className={cn("text-[12px] leading-snug", s.done ? "text-muted-foreground" : "font-medium")}>{s.label}</span>
          </li>
        ))}
      </ol>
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

  // Follow-ups flattened: overdue first, then due soon, then upcoming. Max 6.
  const followUps = data
    ? [...data.tasks.overdue, ...data.tasks.dueSoon, ...data.tasks.upcoming].slice(0, 6)
    : [];

  // "More matches" never repeats the match already shown as a "Do next" row.
  const briefMatchIds = new Set(
    (data?.brief ?? []).slice(0, BRIEF_CAP).filter((b) => b.kind === "match").map((b) => b.id),
  );
  const queue = data ? data.suggestedMatches.filter((m) => !briefMatchIds.has(m.a.id) && !briefMatchIds.has(m.b.id)) : [];
  const hasAnyMatch = (data?.suggestedMatches.length ?? 0) > 0;
  const matchCount = queue.length;
  const briefCount = Math.min(data?.brief?.length ?? 0, BRIEF_CAP);

  // Today's focus shows the top 3 matches — the day's decisions, not the whole
  // queue. The rest stay one "View all" tap away (expand-in-place).
  const FOCUS_CAP = 3;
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
        <div className="min-w-0 space-y-5">
        {/* Daily brief (D54) — what to do next, before anything else. */}
        <DailyBrief items={data?.brief ?? []} loading={loading} />

        {/* Today's focus — the match queue. The core intelligent action. */}
        {(loading || !hasAnyMatch || matchCount > 0) && (
        <section aria-label={t("suggestedMatches")} className="min-w-0 rounded-xl border border-border bg-card elev-1 p-4">
          <SectionTitle
            title={t("ccMoreMatches")}
            action={
              matchCount > 0 ? (
                <Chip className="tnum border-primary/20 bg-primary/10 font-semibold text-primary">
                  {localDigits(lang, matchCount)}
                </Chip>
              ) : undefined
            }
          />
          <div className="mt-3">
            {loading && <LoadingRows rows={2} />}
            {!loading && !hasAnyMatch && (
              <EmptyState
                title={t("emptyCommand")}
                icon={Sparkles}
                primary={{ label: t("newOpportunity"), icon: Plus, onClick: () => startOpportunityDraft({}) }}
              />
            )}
            {!loading && focusMatches.map((m) => (
              <MatchCard key={`${m.a.id}-${m.b.id}`} match={m} onDecided={() => load(true)} />
            ))}
            {!loading && matchCount > FOCUS_CAP && (
              <Button
                variant="ghost"
                size="sm"
                className="press mt-2 h-11 w-full text-[13px] text-muted-foreground sm:h-8"
                onClick={() => setShowAllMatches((v) => !v)}
              >
                {showAllMatches
                  ? t("showLess")
                  : `${t("viewAll")} ${localDigits(lang, matchCount)}`}
              </Button>
            )}
          </div>
        </section>
        )}

          {/* Priority pipeline */}
          <section className="min-w-0 rounded-xl border border-border bg-card elev-1 p-4" aria-label={t("priorityOpportunities")}>
            <SectionTitle
              title={t("priorityOpportunities")}
              action={
                <Button variant="ghost" size="sm" className="press h-9 gap-1 text-[13px] sm:h-7 sm:text-[12px]" onClick={() => setView("opportunities")}>
                  {t("viewAll")} <ArrowRight className="h-3.5 w-3.5 rtl:rotate-180" aria-hidden />
                </Button>
              }
            />
            <div className="mt-3">
              {loading && <LoadingRows rows={3} />}
              {data && data.priorityOpportunities.length === 0 && (
                <EmptyState title={t("noOpenOpportunities")} icon={Target} />
              )}
              {data && data.priorityOpportunities.length > 0 && (
                <Stagger as="ul" step={0.06} className="space-y-2">
                  {data.priorityOpportunities.map((o) => (
                    <StaggerItem key={o.id} as="li">
                      <PriorityRow opp={o} lang={lang} t={t} onOpen={() => openRecord("opportunity", o.id)} />
                    </StaggerItem>
                  ))}
                </Stagger>
              )}
            </div>
          </section>

        </div>
        <aside className="min-w-0 space-y-5">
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
            {data && data.commissionSummary.items.length > 0 && (
              <div className="mt-3 divide-y divide-border border-t border-border">
                {data.commissionSummary.items.map((c) => (
                  <button
                    key={c.dealId}
                    onClick={() => openRecord("deal", c.dealId)}
                    className="flex min-h-9 w-full items-center gap-2 py-1.5 text-[13px] transition-colors hover:bg-accent/50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/50"
                  >
                    <StatusBadge status={c.status} />
                    <span dir="auto" className="min-w-0 flex-1 truncate text-start">{biText(lang, c.title, c.titleAr) ?? ""}</span>
                    <span className="tnum ms-2 shrink-0 font-medium"><Money cents={c.myEarnedCents} currency={c.currency} /></span>
                  </button>
                ))}
              </div>
            )}
          </section>

          {/* Follow-ups — completable in place */}
          <section className="min-w-0 rounded-xl border border-border bg-card elev-1 p-4" aria-label={t("followUps")}>
            <SectionTitle
              title={t("followUps")}
              action={
                <Button variant="ghost" size="sm" className="press h-9 gap-1 text-[13px] sm:h-7 sm:text-[12px]" onClick={() => setView("actions")}>
                  {t("viewAll")} <ArrowRight className="h-3.5 w-3.5 rtl:rotate-180" aria-hidden />
                </Button>
              }
            />
            <div className="mt-3 space-y-1.5">
              {loading && <LoadingRows rows={3} />}
              {data && followUps.length === 0 && <EmptyState title={t("noPendingFollowUps")} icon={CalendarClock} />}
              {data && followUps.length > 0 && (
                <FollowUpList tasks={followUps} lang={lang} t={t} onChanged={() => load(true)} />
              )}
            </div>
          </section>
        </aside>
      </div>

      {/* One-time automation onboarding — only while no channel is linked */}
      <SetupCard hasCaptures={(data?.recentCaptures?.length ?? 0) > 0} serviceOnline={data?.channels?.serviceOnline ?? false} />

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
  const key = `${match.a.id}|${match.b.id}`;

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
  const missingReasons = match.reasons.filter((r) => !r.matched);

  return (
    <article className="animate-fade-in border-t border-border py-4 first:border-t-0 first:pt-0 last:pb-0">
      <div className="flex items-center gap-3.5">
        {/* ScoreRing's ProgressRing carries role="img" with a localized label. */}
        <ScoreRing score={match.score} size={46} />
        <div className="grid min-w-0 flex-1 gap-0.5">
          <MatchSide opp={match.a} />
          <MatchSide opp={match.b} />
        </div>
      </div>

      <div className="mt-3 flex flex-wrap items-center gap-x-3.5 gap-y-2.5 sm:ps-[60px]">
        {/* Matched criteria — quiet dot + text, at most three + overflow count. */}
        <ul className="flex min-w-0 flex-wrap items-center gap-x-3.5 gap-y-1 text-[12px] text-muted-foreground">
          {matchedReasons.slice(0, 3).map((r) => (
            <li key={r.key ?? r.name} className="inline-flex items-center gap-1.5">
              <span aria-hidden className="size-1.5 rounded-full bg-emerald-600 dark:bg-emerald-500" />
              {matchCriterionLabel(r.key, lang, r.name)}
            </li>
          ))}
          {matchedReasons.length > 3 && (
            <li className="tnum">{t("ccMoreReasons").replace("{n}", localDigits(lang, matchedReasons.length - 3))}</li>
          )}
          {missingReasons.length > 0 && (
            <li className="tnum">
              {localDigits(lang, missingReasons.length)} {lang === "ar" ? "غير متطابقة" : "not matched"}
            </li>
          )}
        </ul>
        <div className="flex w-full shrink-0 items-center gap-2 sm:ms-auto sm:w-auto">
          <Button
            size="sm"
            variant="ghost"
            className="press h-8 max-sm:h-11 flex-1 text-[12.5px] text-muted-foreground sm:flex-none"
            disabled={busy}
            onClick={() => decide("DISMISSED")}
          >
            {t("ccNotNow")}
          </Button>
          <Button
            size="sm"
            className="press h-8 max-sm:h-11 flex-1 gap-1.5 text-[12.5px] sm:flex-none"
            disabled={busy}
            aria-label={t("acceptMatch")}
            onClick={() => decide("ACCEPTED")}
          >
            <Check className="h-3.5 w-3.5" aria-hidden />
            {t("ccAccept")}
          </Button>
        </div>
      </div>
      <details className="group mt-2 sm:ps-[60px]">
        <summary className="inline-flex cursor-pointer list-none items-center gap-1 text-[11.5px] font-medium text-muted-foreground transition-colors hover:text-foreground">
          <ArrowRight className="h-3 w-3 transition-transform group-open:rotate-90 rtl:rotate-180 rtl:group-open:-rotate-90" aria-hidden />
          {t("whyMatch")}
        </summary>
        <div className="mt-2 space-y-1.5 rounded-lg bg-muted/50 p-3">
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
        </div>
      </details>
    </article>
  );
}

function MatchSide({ opp }: { opp: Opportunity }) {
  const { lang, openRecord } = useNexora();
  const t = makeT(lang);
  return (
    <div className="flex min-w-0 items-center gap-2">
      <UserAvatar name={biText(lang, opp.owner?.name, opp.owner?.nameAr) ?? opp.owner?.name ?? "?"} hue={opp.owner?.hue ?? 220} size={20} />
      {/* Title opens the record — users inspect both sides before deciding.
          Only the title is the button; avatar and category chip stay plain
          siblings (the card is an <article>, so no nested-button issue). */}
      <button
        onClick={() => openRecord("opportunity", opp.id)}
        dir="auto"
        className="inline-flex min-w-0 text-start text-[13px] font-medium text-foreground underline-offset-2 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/50 rounded-[4px]"
      >
        <span dir="auto" className="min-w-0 truncate">{biText(lang, opp.title, opp.titleAr) ?? ""}</span>
      </button>
      <span className="shrink-0 text-[12px] text-muted-foreground">{t(CATEGORY_I18N[opp.category] ?? "other")}</span>
    </div>
  );
}

/* ================= Follow-ups — inline completion ================= */

function FollowUpList({
  tasks,
  lang,
  t,
  onChanged,
}: {
  tasks: TaskRow[];
  lang: Lang;
  t: ReturnType<typeof makeT>;
  onChanged: () => void;
}) {
  const { toast } = useToast();
  const [busyId, setBusyId] = React.useState<string | null>(null);
  const [doneIds, setDoneIds] = React.useState<Set<string>>(new Set());

  const complete = async (task: TaskRow) => {
    if (busyId) return;
    setBusyId(task.id);
    setDoneIds((prev) => new Set(prev).add(task.id)); // optimistic
    try {
      await api(`/api/tasks/${task.id}`, { method: "PATCH", json: { status: "DONE" } });
      toast({ title: t("ccTaskDone"), description: biText(lang, task.title, task.titleAr) ?? task.title });
      onChanged();
    } catch (e) {
      setDoneIds((prev) => {
        const next = new Set(prev);
        next.delete(task.id);
        return next;
      });
      toast({ title: t("ccTaskFailed"), description: e instanceof Error ? e.message : String(e), variant: "destructive" });
    } finally {
      setBusyId(null);
    }
  };

  const visible = tasks.filter((tk) => !doneIds.has(tk.id));

  return (
    <Stagger as="ul" step={0.05} className="space-y-1.5">
      {visible.map((tk) => (
        <StaggerItem key={tk.id} as="li">
          <div className="group flex items-center gap-2.5 rounded-lg border border-transparent px-2 py-2 transition-colors hover:border-border hover:bg-muted/40">
            <button
              onClick={() => complete(tk)}
              disabled={busyId === tk.id}
              aria-label={`${t("ccTaskMarkDone")} — ${biText(lang, tk.title, tk.titleAr) ?? tk.title}`}
              className="relative grid size-4.5 shrink-0 place-items-center rounded-[5px] border border-muted-foreground/40 transition-all after:absolute after:-inset-2.5 after:content-[''] hover:border-emerald-600 hover:bg-emerald-600/10 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/50 disabled:opacity-50"
            >
              {busyId === tk.id && <InlineSpinner className="h-3 w-3" />}
            </button>
            <span dir="auto" className={cn("min-w-0 flex-1 truncate text-[13px]", tk.dueAt && new Date(tk.dueAt).getTime() < Date.now() && "font-medium")}>
              {biText(lang, tk.title, tk.titleAr) ?? ""}
            </span>
            <DueChip iso={tk.dueAt} lang={lang} fallback={t("noDueDate")} />
          </div>
        </StaggerItem>
      ))}
    </Stagger>
  );
}

/* ================= Priority pipeline row — one urgency signal, opens the record ================= */

function PriorityRow({
  opp,
  lang,
  t,
  onOpen,
}: {
  opp: Opportunity;
  lang: Lang;
  t: ReturnType<typeof makeT>;
  onOpen: () => void;
}) {
  return (
    <button
      onClick={onOpen}
      className="press group flex w-full items-center gap-3 rounded-xl border border-border bg-card elev-1 p-3.5 text-start transition-colors hover:bg-accent/50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/50"
    >
      <div className="min-w-0 flex-1">
        <div className="flex items-center gap-2">
          <span dir="auto" className="min-w-0 flex-1 truncate text-[13.5px] font-medium text-foreground">{biText(lang, opp.title, opp.titleAr) ?? ""}</span>
          <PriorityBadge priority={opp.priority} />
        </div>
        <div className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-1 text-[11.5px] text-muted-foreground">
          <Chip>{t(CATEGORY_I18N[opp.category] ?? "other")}</Chip>
          {opp.location && <span dir="auto" className="truncate">{placeListLabel(opp.location, lang)}</span>}
          {opp.contact && <span dir="auto" className="truncate">· {biText(lang, opp.contact.name, opp.contact.nameAr) ?? ""}</span>}
          <span className="ms-auto shrink-0 tnum">{relativeTime(opp.updatedAt, lang)}</span>
        </div>
      </div>
      <div className="flex shrink-0 items-center gap-3">
        {opp.budgetCents != null && (
          <span className="hidden text-[14px] sm:block">
            <Money cents={opp.budgetCents} currency={opp.currency} />
          </span>
        )}
        <StatusBadge status={opp.status} />
      </div>
    </button>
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
      <SectionTitle title={t("ccDoNext")} action={<Chip className="tnum">{localDigits(lang, shown.length)}</Chip>} />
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
                  <span dir="auto" className="line-clamp-2 text-[13.5px] font-medium leading-snug text-foreground">{title}</span>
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
