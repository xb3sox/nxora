"use client";

import * as React from "react";
import { useNexora } from "@/lib/store";
import { makeT } from "@/lib/i18n";
import { api, type Opportunity, type TaskRow, type InboxRow, type DealRow, type MatchRow } from "@/lib/api-client";
import { StatusBadge, PriorityBadge, StatTile, LoadingRows, ErrorState, SectionTitle, UserAvatar, Money, VisibilityBadge } from "../shared";
import { Button } from "@/components/ui/button";
import { ArrowRight, CalendarClock, Inbox, MessagesSquare, Sparkles, Target, TrendingUp, Handshake, MessageSquareText } from "lucide-react";

interface Dash {
  counts: { openOpportunities: number; pendingFollowUps: number; newInbox: number; activeDeals: number; suggestedMatches: number };
  priorityOpportunities: Opportunity[];
  tasks: { overdue: TaskRow[]; dueSoon: TaskRow[]; upcoming: TaskRow[] };
  recentCaptures: InboxRow[];
  activeDeals: DealRow[];
  commissionSummary: { items: Array<{ dealId: string; title: string; currency: string; myEarnedCents: number; status: string }>; totalCents: number; currency: string };
  suggestedMatches: MatchRow[];
}

export function CommandCenterView() {
  const { lang, user, setView } = useNexora();
  const t = makeT(lang);
  const [data, setData] = React.useState<Dash | null>(null);
  const [error, setError] = React.useState<string | null>(null);
  const [loading, setLoading] = React.useState(true);

  const load = React.useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      setData(await api<Dash>("/api/dashboard"));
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

  const hour = new Date().getHours();
  const greeting = lang === "ar" ? "مرحبًا بعودتك" : hour < 12 ? "Good morning" : hour < 18 ? "Good afternoon" : "Good evening";

  if (error) return <div className="p-6"><ErrorState message={error} onRetry={load} retryLabel={t("retry")} /></div>;

  return (
    <div className="p-4 md:p-6 space-y-6 max-w-[1200px]">
      {/* Greeting */}
      <div>
        <h2 className="text-[19px] font-semibold tracking-tight">
          {greeting}{user ? `, ${user.name.split(" ")[0]}` : ""}
        </h2>
        <p className="text-[13px] text-muted-foreground mt-0.5">{t("ccSubtitle")}</p>
      </div>

      {/* Stat tiles */}
      {loading ? (
        <div className="grid grid-cols-2 md:grid-cols-5 gap-3">
          {Array.from({ length: 5 }).map((_, i) => (
            <div key={i} className="rounded-xl border border-border bg-card p-4">
              <div className="h-3.5 w-20 rounded bg-muted animate-pulse" />
              <div className="h-8 w-14 rounded bg-muted animate-pulse mt-2.5" />
            </div>
          ))}
        </div>
      ) : data && (
        <div className="grid grid-cols-2 md:grid-cols-5 gap-3">
          <StatTile label={t("openOpportunities")} value={data.counts.openOpportunities} onClick={() => setView("opportunities")} icon={Target} />
          <StatTile label={t("pendingFollowUps")} value={data.counts.pendingFollowUps} onClick={() => setView("actions")} icon={CalendarClock} />
          <StatTile label={t("newInbox")} value={data.counts.newInbox} onClick={() => setView("inbox")} icon={Inbox} />
          <StatTile label={t("activeDeals")} value={data.counts.activeDeals} onClick={() => setView("deals")} icon={Handshake} />
          <StatTile label={t("suggestedMatches")} value={data.counts.suggestedMatches} onClick={() => setView("connections")} icon={Sparkles} />
        </div>
      )}

      <div className="grid lg:grid-cols-3 gap-5">
        {/* Priority opportunities */}
        <section className="lg:col-span-2 rounded-lg border border-border bg-card p-4" aria-label={t("priorityOpportunities")}>
          <SectionTitle
            title={t("priorityOpportunities")}
            action={<Button variant="ghost" size="sm" className="text-[12px] h-7 gap-1" onClick={() => setView("opportunities")}>{t("opportunities")} <ArrowRight className="h-3.5 w-3.5 rtl:rotate-180" /></Button>}
          />
          <div className="mt-3 space-y-2">
            {loading && <LoadingRows rows={3} />}
            {data?.priorityOpportunities.length === 0 && (
              <p className="text-[12.5px] text-muted-foreground py-4 text-center">No open opportunities right now.</p>
            )}
            {data?.priorityOpportunities.map((o) => (
              <button
                key={o.id}
                onClick={() => setView("opportunities")}
                className="w-full flex items-center gap-3 rounded-md border border-border px-3 py-2.5 text-start hover:border-primary/40 hover:bg-primary/[0.03] transition-colors"
              >
                <div className="flex-1 min-w-0">
                  <p className="text-[13.5px] font-medium truncate">{o.title}</p>
                  <p className="text-[12px] text-muted-foreground mt-0.5 flex items-center gap-1.5">
                    {o.category} {o.location ? `· ${o.location}` : ""}
                  </p>
                </div>
                {o.budgetCents != null && (
                  <span className="text-[12.5px] font-medium font-tnum hidden sm:block">
                    <Money cents={o.budgetCents} currency={o.currency} />
                  </span>
                )}
                <VisibilityBadge visibility={o.visibility} label={t(o.visibility === "PRIVATE" ? "private" : "shared")} />
                <PriorityBadge priority={o.priority} />
              </button>
            ))}
          </div>
        </section>

        {/* Follow-ups */}
        <section className="rounded-lg border border-border bg-card p-4" aria-label={t("followUps")}>
          <SectionTitle
            title={t("followUps")}
            action={<Button variant="ghost" size="sm" className="text-[12px] h-7 gap-1" onClick={() => setView("actions")}><ArrowRight className="h-3.5 w-3.5 rtl:rotate-180" /></Button>}
          />
          <div className="mt-3 space-y-2">
            {loading && <LoadingRows rows={3} />}
            {data && data.tasks.overdue.length === 0 && data.tasks.dueSoon.length === 0 && data.tasks.upcoming.length === 0 && (
              <p className="text-[12.5px] text-muted-foreground py-4 text-center">No pending follow-ups.</p>
            )}
            {data?.tasks.overdue.map((tk) => <FollowUpRow key={tk.id} task={tk} tone="overdue" />)}
            {data?.tasks.dueSoon.map((tk) => <FollowUpRow key={tk.id} task={tk} tone="soon" />)}
            {data?.tasks.upcoming.slice(0, 3).map((tk) => <FollowUpRow key={tk.id} task={tk} tone="later" />)}
          </div>
        </section>

        {/* Recent captures */}
        <section className="lg:col-span-2 rounded-lg border border-border bg-card p-4" aria-label={t("recentCaptures")}>
          <SectionTitle
            title={t("recentCaptures")}
            action={<Button variant="ghost" size="sm" className="text-[12px] h-7 gap-1" onClick={() => setView("inbox")}><ArrowRight className="h-3.5 w-3.5 rtl:rotate-180" /></Button>}
          />
          <div className="mt-3 space-y-2">
            {loading && <LoadingRows rows={3} />}
            {data?.recentCaptures.length === 0 && (
              <p className="text-[12.5px] text-muted-foreground py-4 text-center">Inbox zero. New captures appear here.</p>
            )}
            {data?.recentCaptures.map((c) => (
              <div key={c.id} className="flex items-start gap-3 rounded-md border border-border px-3 py-2.5">
                <div className="mt-0.5 rounded-md bg-muted p-1.5">
                  <MessageSquareText className="h-3.5 w-3.5 text-muted-foreground" />
                </div>
                <div className="min-w-0 flex-1">
                  <p className="text-[13px] font-medium">
                    {c.senderName}
                    <span className="ms-2 text-[11px] text-muted-foreground font-normal">{c.channel}</span>
                  </p>
                  <p className="text-[12px] text-muted-foreground line-clamp-2 mt-0.5">{c.content}</p>
                </div>
                <StatusBadge status={c.status} />
              </div>
            ))}
          </div>
        </section>

        {/* Commission summary */}
        <section className="rounded-lg border border-border bg-card p-4" aria-label={t("commissionSummary")}>
          <SectionTitle title={t("commissionSummary")} />
          <div className="mt-4 rounded-lg bg-gradient-to-br from-[#386BFF] to-[#2c56d6] dark:from-[#2c56d6] dark:to-[#1d3f9e] p-4 text-white">
            <p className="text-[11.5px] opacity-80 font-medium">{t("myEarnedCommissions")}</p>
            <p className="text-[24px] font-semibold font-tnum mt-1">
              <Money cents={data?.commissionSummary.totalCents ?? 0} currency={data?.commissionSummary.currency ?? "SAR"} />
            </p>
          </div>
          <div className="mt-3 space-y-1.5">
            {data?.commissionSummary.items.map((c) => (
              <div key={c.dealId} className="flex items-center justify-between text-[12.5px] rounded-md px-2 py-1.5 hover:bg-muted/60">
                <span className="truncate min-w-0">{c.title}</span>
                <span className="font-tnum font-medium ms-2 shrink-0"><Money cents={c.myEarnedCents} currency={c.currency} /></span>
              </div>
            ))}
            {data && data.commissionSummary.items.length === 0 && (
              <p className="text-[12.5px] text-muted-foreground text-center py-3">No commission entries yet.</p>
            )}
          </div>
          <Button variant="outline" size="sm" className="w-full mt-3 h-8 text-[12px]" onClick={() => setView("deals")}>
            {t("openDealRoom")}
          </Button>
        </section>

        {/* AI insight */}
        <section className="lg:col-span-3 rounded-lg border border-border bg-card p-4">
          <SectionTitle
            title={t("aiInsight")}
            sub={t("aiDisclaimer")}
            action={
              <Button variant="outline" size="sm" className="h-7 gap-1.5 text-[12px]" onClick={() => setView("ai")}>
                <Sparkles className="h-3.5 w-3.5" /> {t("nexoraAI")}
              </Button>
            }
          />
          <div className="mt-3 grid md:grid-cols-2 gap-3">
            <div className="flex gap-3 rounded-md border border-border p-3">
              <TrendingUp className="h-4 w-4 text-primary mt-0.5 shrink-0" />
              <div>
                <p className="text-[13px] font-medium">
                  {data?.counts.suggestedMatches
                    ? `${data.counts.suggestedMatches} potential match${data.counts.suggestedMatches > 1 ? "es" : ""} detected`
                    : "Run the matching engine from Connections"}
                </p>
                <p className="text-[12px] text-muted-foreground mt-0.5">
                  Deterministic rules on structured data — every match explains itself.
                </p>
              </div>
            </div>
            <div className="flex gap-3 rounded-md border border-border p-3">
              <CalendarClock className="h-4 w-4 text-[#36B7A0] mt-0.5 shrink-0" />
              <div>
                <p className="text-[13px] font-medium">
                  {data?.tasks.overdue.length ? `${data.tasks.overdue.length} overdue follow-up${data.tasks.overdue.length > 1 ? "s" : ""}` : "Follow-ups are on schedule"}
                </p>
                <p className="text-[12px] text-muted-foreground mt-0.5">Clear overdue items in the Action Center.</p>
              </div>
            </div>
          </div>
        </section>
      </div>
    </div>
  );
}

function FollowUpRow({ task, tone }: { task: TaskRow; tone: "overdue" | "soon" | "later" }) {
  const { lang } = useNexora();
  const t = makeT(lang);
  const due = task.dueAt ? new Date(task.dueAt) : null;
  const label = due ? due.toLocaleDateString(lang === "ar" ? "ar-SA" : "en-US", { month: "short", day: "numeric" }) : "—";
  const toneCls =
    tone === "overdue" ? "text-destructive" : tone === "soon" ? "text-[#9a6212] dark:text-[#f0b45f]" : "text-muted-foreground";
  return (
    <div className="flex items-center gap-2.5 rounded-md border border-border px-3 py-2">
      <CalendarClock className={cnDot(tone)} />
      <p className="text-[12.5px] flex-1 min-w-0 truncate">{task.title}</p>
      <span className={`text-[11.5px] font-tnum font-medium ${toneCls}`}>{label}</span>
    </div>
  );
}

function cnDot(tone: string) {
  return `h-3.5 w-3.5 shrink-0 ${tone === "overdue" ? "text-destructive" : tone === "soon" ? "text-[#f0a13c]" : "text-muted-foreground/50"}`;
}
