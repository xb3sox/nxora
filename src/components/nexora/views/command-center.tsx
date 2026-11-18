"use client";

import * as React from "react";
import { useNexora } from "@/lib/store";
import { makeT, type Lang, type DictKey } from "@/lib/i18n";
import { api, type Opportunity, type TaskRow, type InboxRow, type DealRow, type MatchRow } from "@/lib/api-client";
import { formatMoney } from "@/lib/money";
import { cn } from "@/lib/utils";
import { useToast } from "@/hooks/use-toast";
import {
  StatusBadge, PriorityBadge, LoadingRows, ErrorState, SectionTitle, ScoreRing, Money, EmptyState, UserAvatar,
  channelSpec, ChannelTile, relativeTime,
} from "../shared";
import { Stagger, StaggerItem, CountUp } from "../motion-primitives";
import { Button } from "@/components/ui/button";
import {
  ArrowRight, ArrowLeftRight, CalendarClock, Check, Handshake, Inbox, Sparkles, Target,
} from "lucide-react";

/* =====================================================================
   Command Center — the daily front door.
   Hierarchy follows the product promise: decide matches (intelligence),
   work the pipeline (opportunities + follow-ups), then money (commissions,
   deals). Every row opens the record it describes, not just its view.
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

/** Relative due chip for a follow-up: overdue (red) / soon (amber) / later (muted). */
function DueChip({ iso, lang, t }: { iso: string | null | undefined; lang: Lang; t: ReturnType<typeof makeT> }) {
  if (!iso) return <span className="text-[11.5px] text-muted-foreground/60">{t("noDueDate")}</span>;
  const diffMs = new Date(iso).getTime() - Date.now();
  const overdue = diffMs < 0;
  const soon = !overdue && diffMs < 3 * 24 * 3600 * 1000;
  return (
    <span
      className={cn(
        "tnum shrink-0 rounded-full px-2 py-0.5 text-[11px] font-medium",
        overdue ? "bg-destructive/10 text-destructive" : soon ? "bg-amber-500/10 text-amber-700 dark:text-amber-400" : "bg-muted text-muted-foreground"
      )}
    >
      {relativeTime(iso, lang)}
    </span>
  );
}

interface Dash {
  counts: { openOpportunities: number; pendingFollowUps: number; newInbox: number; activeDeals: number; suggestedMatches: number };
  priorityOpportunities: Opportunity[];
  tasks: { overdue: TaskRow[]; dueSoon: TaskRow[]; upcoming: TaskRow[] };
  recentCaptures: InboxRow[];
  activeDeals: DealRow[];
  commissionSummary: {
    items: Array<{ dealId: string; title: string; currency: string; myEarnedCents: number; status: string }>;
    byCurrency: Array<{ currency: string; totalCents: number }>;
  };
  suggestedMatches: MatchRow[];
}

export function CommandCenterView() {
  const { lang, user, setView, openRecord } = useNexora();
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

  React.useEffect(() => {
    load();
    const onRefresh = () => load();
    window.addEventListener("nexora:refresh", onRefresh);
    return () => window.removeEventListener("nexora:refresh", onRefresh);
  }, [load]);

  const hour = new Date().getHours();
  const greeting = hour < 12 ? GREETINGS.morning[lang] : hour < 18 ? GREETINGS.afternoon[lang] : GREETINGS.evening[lang];
  const firstName = user ? user.name.split(" ")[0] : null;

  const dateLine = new Intl.DateTimeFormat(lang === "ar" ? "ar-SA" : "en-GB", {
    calendar: "gregory",
    weekday: "long",
    day: "numeric",
    month: "long",
    year: "numeric",
  }).format(new Date());

  if (error) {
    return <div className="p-4 md:p-10"><ErrorState message={error} onRetry={() => load()} retryLabel={t("retry")} /></div>;
  }

  /* KPI band — the day's pulse, one number per business question. */
  const kpis = [
    { label: t("openOpportunities"), value: data?.counts.openOpportunities ?? 0, icon: Target, tone: "neutral" as const, onClick: () => setView("opportunities") },
    { label: t("pendingFollowUps"), value: data?.counts.pendingFollowUps ?? 0, icon: CalendarClock, tone: "attention" as const, onClick: () => setView("actions") },
    { label: t("newInbox"), value: data?.counts.newInbox ?? 0, icon: Inbox, tone: "positive" as const, onClick: () => setView("inbox") },
    { label: t("activeDeals"), value: data?.counts.activeDeals ?? 0, icon: Handshake, tone: "neutral" as const, onClick: () => setView("deals") },
  ];

  // Follow-ups flattened: overdue first, then due soon, then upcoming. Max 6.
  const followUps = data
    ? [...data.tasks.overdue, ...data.tasks.dueSoon, ...data.tasks.upcoming].slice(0, 6)
    : [];

  const matchCount = data?.suggestedMatches.length ?? 0;

  return (
    <div className="mx-auto w-full max-w-[1400px] space-y-6 p-4 md:p-6">
      {/* Header — quiet: date, small greeting. Numbers live in the KPI band. */}
      <header className="animate-fade-in">
        <p className="text-[11px] font-medium uppercase tracking-[0.16em] text-muted-foreground tnum">{dateLine}</p>
        <h2 className="mt-1.5 text-[20px] font-semibold leading-tight tracking-tight md:text-[22px]">
          {greeting}
          {firstName ? (lang === "ar" ? `، ${firstName}` : `, ${firstName}`) : ""}
        </h2>
        <div className="mt-5 grid grid-cols-2 gap-3 xl:grid-cols-4">
          {kpis.map((k, i) => {
            const Icon = k.icon;
            const toneChip = k.tone === "attention"
              ? "bg-amber-500/10 text-amber-700 dark:text-amber-400"
              : k.tone === "positive"
                ? "bg-emerald-600/10 text-emerald-700 dark:text-emerald-400"
                : "bg-primary/10 text-primary";
            return (
              <button
                key={k.label}
                onClick={k.onClick}
                className="press group rounded-xl border border-border bg-card p-4 text-start transition-colors duration-150 hover:bg-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/50"
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[12px] font-medium text-muted-foreground">{k.label}</span>
                  <span aria-hidden className={cn("grid size-8 shrink-0 place-items-center rounded-lg", toneChip)}>
                    <Icon className="h-3.5 w-3.5" />
                  </span>
                </div>
                {loading ? (
                  <span className="shimmer mt-2 block h-9 w-14 rounded-md" />
                ) : (
                  <p className="tnum mt-1.5 text-[30px] font-semibold leading-none text-foreground">
                    <CountUp value={k.value} locale={lang === "ar" ? "ar-SA" : "en-US"} immediate={i > 0} />
                  </p>
                )}
              </button>
            );
          })}
        </div>
      </header>

      {/* Today's focus — the match queue. The core intelligent action. */}
      <section aria-label={t("suggestedMatches")} className="min-w-0 rounded-xl border border-border bg-card p-4 md:p-5">
        <SectionTitle
          title={t("ccFocus")}
          sub={matchCount > 0 ? t("ccMatchesSub") : undefined}
          action={
            matchCount > 0 ? (
              <span className="tnum rounded-full bg-primary/10 px-2.5 py-1 text-[11.5px] font-semibold text-primary">
                {matchCount}
              </span>
            ) : undefined
          }
        />
        <div className="mt-3 space-y-2.5">
          {loading && <LoadingRows rows={2} />}
          {!loading && matchCount === 0 && (
            <EmptyState
              title={t("ccMatchesEmpty")}
              icon={Sparkles}
              action={<Button size="sm" variant="outline" className="press" onClick={() => setView("inbox")}>{t("inbox")}</Button>}
            />
          )}
          {!loading && data?.suggestedMatches.map((m) => (
            <MatchCard key={`${m.a.id}-${m.b.id}`} match={m} onDecided={() => load(true)} />
          ))}
        </div>
      </section>

      <div className="grid gap-5 lg:grid-cols-3">
        {/* Priority pipeline */}
        <section className="min-w-0 rounded-xl border border-border bg-card p-4 md:p-5 lg:col-span-2" aria-label={t("priorityOpportunities")}>
          <SectionTitle
            title={t("priorityOpportunities")}
            action={
              <Button variant="ghost" size="sm" className="press h-7 gap-1 text-[12px]" onClick={() => setView("opportunities")}>
                {t("opportunities")} <ArrowRight className="h-3.5 w-3.5 rtl:rotate-180" aria-hidden />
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

        {/* Follow-ups — completable in place */}
        <section className="min-w-0 rounded-xl border border-border bg-card p-4 md:p-5" aria-label={t("followUps")}>
          <SectionTitle
            title={t("followUps")}
            action={
              <Button variant="ghost" size="sm" className="press h-7 w-7 p-0" onClick={() => setView("actions")} aria-label={t("actionCenter")}>
                <ArrowRight className="h-3.5 w-3.5 rtl:rotate-180" aria-hidden />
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
      </div>

      <div className="grid gap-5 lg:grid-cols-3">
        {/* Recent captures — each row opens the actual capture */}
        <section className="min-w-0 rounded-xl border border-border bg-card p-4 md:p-5 lg:col-span-2" aria-label={t("recentCaptures")}>
          <SectionTitle
            title={t("recentCaptures")}
            action={
              <Button variant="ghost" size="sm" className="press h-7 gap-1 text-[12px]" onClick={() => setView("inbox")}>
                {t("inbox")} <ArrowRight className="h-3.5 w-3.5 rtl:rotate-180" aria-hidden />
              </Button>
            }
          />
          <div className="mt-3">
            {loading && <LoadingRows rows={3} />}
            {data && data.recentCaptures.length === 0 && <EmptyState title={t("inboxZeroHint")} icon={Inbox} />}
            {data && data.recentCaptures.length > 0 && (
              <Stagger as="ul" className="space-y-1.5">
                {data.recentCaptures.map((c) => (
                  <StaggerItem key={c.id} as="li">
                    <CaptureRow capture={c} lang={lang} onOpen={() => openRecord("inbox", c.id)} />
                  </StaggerItem>
                ))}
              </Stagger>
            )}
          </div>
        </section>

        {/* Commissions — currency-safe totals */}
        <section className="min-w-0 rounded-xl border border-border bg-card p-4 md:p-5" aria-label={t("commissionSummary")}>
          <SectionTitle title={t("commissionSummary")} />
          <div className="mt-3 rounded-xl border border-border bg-muted/40 p-4">
            <p className="text-[11.5px] font-medium text-muted-foreground">{t("ccCommissionsByCurrency")}</p>
            {loading ? (
              <span className="shimmer mt-2 block h-8 w-32 rounded-md" />
            ) : data && data.commissionSummary.byCurrency.length > 0 ? (
              data.commissionSummary.byCurrency.map((c) => (
                <p key={c.currency} className="tnum mt-1 text-[26px] font-semibold leading-tight text-foreground first:mt-0">
                  <CountUp
                    value={c.totalCents}
                    format={(n) => formatMoney(Math.round(n), c.currency, lang)}
                  />
                </p>
              ))
            ) : (
              <p className="mt-1 text-[13px] text-muted-foreground">{t("noCommissionEntries")}</p>
            )}
          </div>
          {data && data.commissionSummary.items.length > 0 && (
            <div className="mt-3 space-y-1">
              {data.commissionSummary.items.map((c) => (
                <button
                  key={c.dealId}
                  onClick={() => openRecord("deal", c.dealId)}
                  className="flex w-full items-center gap-2 rounded-md px-2 py-1.5 text-[12.5px] transition-colors hover:bg-muted/60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/50"
                >
                  <span aria-hidden className={cn("size-1.5 shrink-0 rounded-full", c.status === "SETTLED" || c.status === "WON" ? "bg-emerald-600" : "bg-primary")} />
                  <span className="min-w-0 flex-1 truncate text-start">{c.title}</span>
                  <span className="tnum ms-2 shrink-0 font-medium"><Money cents={c.myEarnedCents} currency={c.currency} /></span>
                </button>
              ))}
            </div>
          )}
        </section>
      </div>

      {/* Active deals strip — each card opens the deal */}
      {data && data.activeDeals.length > 0 && (
        <section className="rounded-xl border border-border bg-card p-4 md:p-5" aria-label={t("activeDeals")}>
          <SectionTitle
            title={t("activeDeals")}
            action={
              <Button variant="ghost" size="sm" className="press h-7 gap-1 text-[12px]" onClick={() => setView("deals")}>
                {t("dealRoom")} <ArrowRight className="h-3.5 w-3.5 rtl:rotate-180" aria-hidden />
              </Button>
            }
          />
          <Stagger className="mt-3 grid gap-3 sm:grid-cols-2 xl:grid-cols-3" step={0.06}>
            {data.activeDeals.slice(0, 6).map((d) => (
              <StaggerItem key={d.id}>
                <DealCard deal={d} lang={lang} onOpen={() => openRecord("deal", d.id)} />
              </StaggerItem>
            ))}
          </Stagger>
        </section>
      )}
    </div>
  );
}

/* ================= Match card — optimistic decide, explainable ================= */

function MatchCard({ match, onDecided }: { match: MatchRow; onDecided: () => void }) {
  const { lang } = useNexora();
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
        description: status === "ACCEPTED" ? `${match.a.title} ↔ ${match.b.title}` : undefined,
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
    <article className="animate-fade-in rounded-xl border border-border bg-background/40 p-3.5 transition-colors hover:border-border/80">
      <div className="flex flex-wrap items-center gap-3 sm:flex-nowrap">
        <ScoreRing score={match.score} size={46} />
        <div className="min-w-0 flex-1">
          <MatchSide opp={match.a} />
          <div className="my-1 flex items-center gap-2" aria-hidden>
            <span className="h-px flex-1 bg-border" />
            <ArrowLeftRight className="h-3 w-3 text-muted-foreground/60 rtl:-scale-x-100" />
            <span className="h-px flex-1 bg-border" />
          </div>
          <MatchSide opp={match.b} />
        </div>
        <div className="flex w-full shrink-0 gap-2 sm:w-auto sm:flex-col">
          <Button
            size="sm"
            className="press h-8 flex-1 gap-1.5 text-[12px] sm:w-[104px]"
            disabled={busy}
            onClick={() => decide("ACCEPTED")}
          >
            <Check className="h-3.5 w-3.5" aria-hidden />
            {t("acceptMatch")}
          </Button>
          <Button
            size="sm"
            variant="outline"
            className="press h-8 flex-1 text-[12px] sm:w-[104px]"
            disabled={busy}
            onClick={() => decide("DISMISSED")}
          >
            {t("dismiss")}
          </Button>
        </div>
      </div>

      {/* Matched criteria — at most four chips + overflow count; the full
          breakdown lives in the expandable details. */}
      <div className="mt-3 flex flex-wrap items-center gap-1.5">
        {matchedReasons.slice(0, 4).map((r) => (
          <span key={r.name} className="rounded-full bg-emerald-600/10 px-2 py-0.5 text-[11px] font-medium text-emerald-700 dark:text-emerald-400">
            {r.name}
          </span>
        ))}
        {matchedReasons.length > 4 && (
          <span className="tnum rounded-full bg-emerald-600/10 px-2 py-0.5 text-[11px] font-medium text-emerald-700 dark:text-emerald-400">
            +{matchedReasons.length - 4}
          </span>
        )}
        {missingReasons.length > 0 && (
          <span className="tnum rounded-full bg-muted px-2 py-0.5 text-[11px] font-medium text-muted-foreground">
            {missingReasons.length} {lang === "ar" ? "غير متطابقة" : "not matched"}
          </span>
        )}
      </div>
      <details className="group mt-2">
        <summary className="inline-flex cursor-pointer list-none items-center gap-1 text-[11.5px] font-medium text-muted-foreground transition-colors hover:text-foreground">
          <ArrowRight className="h-3 w-3 transition-transform group-open:rotate-90 rtl:rotate-180 rtl:group-open:-rotate-90" aria-hidden />
          {t("whyMatch")}
        </summary>
        <div className="mt-2 space-y-1.5 rounded-lg bg-muted/50 p-3">
          {match.reasons.map((r) => (
            <p key={r.name} className={cn("flex items-start gap-2 text-[12px] leading-relaxed", r.matched ? "text-foreground" : "text-muted-foreground")}>
              <span
                aria-hidden
                className={cn("mt-1.5 size-1.5 shrink-0 rounded-full", r.matched ? "bg-emerald-600" : "bg-muted-foreground/40")}
              />
              <span>
                <span className="font-medium">{r.name}:</span> {r.detail}
              </span>
            </p>
          ))}
          {match.missing.length > 0 && (
            <p className="text-[12px] leading-relaxed text-muted-foreground">
              <span className="font-medium">{t("missingInfo")}:</span> {match.missing.join(" · ")}
            </p>
          )}
          <p className="text-[12px] font-medium leading-relaxed text-foreground">
            {t("nextAction")}: <span className="font-normal">{match.action}</span>
          </p>
        </div>
      </details>
    </article>
  );
}

function MatchSide({ opp }: { opp: Opportunity }) {
  const { lang } = useNexora();
  const t = makeT(lang);
  return (
    <div className="flex min-w-0 items-center gap-2">
      <UserAvatar name={opp.owner?.name ?? "?"} hue={opp.owner?.hue ?? 220} size={20} />
      <span dir="auto" className="min-w-0 flex-1 truncate text-[13px] font-medium text-foreground">{opp.title}</span>
      <span className="shrink-0 rounded-full bg-muted px-2 py-0.5 text-[10.5px] font-medium text-muted-foreground">
        {t(CATEGORY_I18N[opp.category] ?? "other")}
      </span>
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
      toast({ title: t("ccTaskDone"), description: task.title });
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
              aria-label={`${t("ccTaskDone")} — ${tk.title}`}
              className="grid size-4.5 shrink-0 place-items-center rounded-[5px] border border-muted-foreground/40 transition-all hover:border-emerald-600 hover:bg-emerald-600/10 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/50 disabled:opacity-50"
            >
              {busyId === tk.id && <span className="size-2 animate-pulse rounded-full bg-primary" aria-hidden />}
            </button>
            <span className={cn("min-w-0 flex-1 truncate text-[13px]", tk.dueAt && new Date(tk.dueAt).getTime() < Date.now() && "font-medium")}>
              {tk.title}
            </span>
            <DueChip iso={tk.dueAt} lang={lang} t={t} />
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
      className="press group flex w-full items-center gap-3 rounded-xl border border-border bg-background/40 p-3 text-start transition-colors hover:border-border/80 hover:bg-accent/50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/50"
    >
      <div className="min-w-0 flex-1">
        <div className="flex items-center gap-2">
          <span dir="auto" className="min-w-0 flex-1 truncate text-[13.5px] font-medium text-foreground">{opp.title}</span>
          <PriorityBadge priority={opp.priority} />
        </div>
        <div className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-1 text-[11.5px] text-muted-foreground">
          <span className="rounded-full bg-muted px-2 py-0.5 font-medium">{t(CATEGORY_I18N[opp.category] ?? "other")}</span>
          {opp.location && <span className="truncate">{opp.location}</span>}
          {opp.contact && <span className="truncate">· {opp.contact.name}</span>}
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

/* ================= Capture row — channel tile, opens the record ================= */

function CaptureRow({ capture, lang, onOpen }: { capture: InboxRow; lang: Lang; onOpen: () => void }) {
  const t = makeT(lang);
  const spec = channelSpec(capture.channel);
  return (
    <button
      onClick={onOpen}
      className="press group flex w-full items-center gap-3 rounded-xl border border-border bg-background/40 p-2.5 text-start transition-colors hover:border-border/80 hover:bg-accent/50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/50"
    >
      <ChannelTile channel={capture.channel} size={34} />
      <div className="min-w-0 flex-1">
        <div className="flex items-baseline gap-2">
          <span className="truncate text-[13px] font-medium text-foreground">{capture.senderName}</span>
          <span className={cn("shrink-0 text-[11px] font-medium", spec.text)}>{spec.label[lang]}</span>
          <span className="tnum ms-auto shrink-0 text-[11px] text-muted-foreground">{relativeTime(capture.receivedAt, lang)}</span>
        </div>
        <p dir="auto" className="mt-0.5 truncate text-[12.5px] leading-relaxed text-muted-foreground">{capture.subject ?? capture.content}</p>
      </div>
      <StatusBadge status={capture.status} />
    </button>
  );
}

/* ================= Deal card — opens the record ================= */

function DealCard({ deal, lang, onOpen }: { deal: DealRow; lang: Lang; onOpen: () => void }) {
  const t = makeT(lang);
  return (
    <button
      onClick={onOpen}
      className="press group flex w-full flex-col gap-2 rounded-xl border border-border bg-background/40 p-3.5 text-start transition-colors hover:border-border/80 hover:bg-accent/50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/50"
    >
      <div className="flex items-center justify-between gap-2">
        <span className="min-w-0 truncate text-[13px] font-medium text-foreground">{deal.title}</span>
        <StatusBadge status={deal.status} />
      </div>
      <p className="text-[18px] font-semibold text-foreground">
        <Money cents={deal.valueCents} currency={deal.currency} />
      </p>
      <div className="flex items-center gap-2 text-[11.5px] text-muted-foreground">
        {deal.counterparty && <span className="min-w-0 truncate">{deal.counterparty}</span>}
        <span className="tnum ms-auto shrink-0">{relativeTime(deal.createdAt, lang)}</span>
      </div>
    </button>
  );
}
