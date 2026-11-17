"use client";

import * as React from "react";
import { useNexora } from "@/lib/store";
import { makeT, type Lang } from "@/lib/i18n";
import { api, type Opportunity, type TaskRow, type InboxRow, type DealRow, type MatchRow } from "@/lib/api-client";
import { formatMoney } from "@/lib/money";
import { cn } from "@/lib/utils";
import { StatusBadge, PriorityBadge, StatTile, LoadingRows, ErrorState, SectionTitle, ScoreRing, Money, VisibilityBadge, EmptyState, UserAvatar } from "../shared";
import { Stagger, StaggerItem, CountUp } from "../motion-primitives";
import { Button } from "@/components/ui/button";
import { ArrowRight, AlertCircle, Bot, CalendarClock, CheckCircle2, FileText, Handshake, Inbox, Loader2, Mail, MessageSquare, Mic, PenLine, Sparkles, Target, XCircle } from "lucide-react";

/** Bilingual labels for the channel enum (kept in sync with the Inbox view). */
const CHANNEL_LABELS: Record<string, { en: string; ar: string }> = {
  MANUAL: { en: "Manual", ar: "يدوي" },
  WHATSAPP: { en: "WhatsApp", ar: "واتساب" },
  TELEGRAM: { en: "Telegram", ar: "تيليجرام" },
  VOICE: { en: "Voice note", ar: "رسالة صوتية" },
  DOCUMENT: { en: "Document", ar: "مستند" },
  EMAIL: { en: "Email", ar: "بريد" },
};

/** Channel chip system — same tints as the Inbox view (WhatsApp teal, Telegram blue, Voice amber, Document violet, Email/Manual muted). */
const CHANNEL_CHIP: Record<string, { icon: React.ComponentType<{ className?: string }>; chip: string }> = {
  MANUAL: { icon: PenLine, chip: "bg-muted text-muted-foreground ring-foreground/10" },
  WHATSAPP: { icon: MessageSquare, chip: "bg-teal/10 text-teal-strong ring-teal/25" },
  TELEGRAM: { icon: Bot, chip: "bg-blue/10 text-blue ring-blue/25" },
  VOICE: { icon: Mic, chip: "bg-amber/12 text-amber-strong ring-amber/30" },
  DOCUMENT: { icon: FileText, chip: "bg-violet/10 text-violet-strong ring-violet/25" },
  EMAIL: { icon: Mail, chip: "bg-muted text-muted-foreground ring-foreground/10" },
};

/** Opportunity categories (schema: BUYER | SELLER | INVESTOR | PARTNERSHIP | INTERMEDIARY | OTHER). */
const CATEGORY_LABELS: Record<string, { en: string; ar: string }> = {
  BUYER: { en: "Buyer", ar: "مشترٍ" },
  SELLER: { en: "Seller", ar: "بائع" },
  INVESTOR: { en: "Investor", ar: "مستثمر" },
  PARTNERSHIP: { en: "Partnership", ar: "شراكة" },
  INTERMEDIARY: { en: "Intermediary", ar: "وسيط" },
  OTHER: { en: "Other", ar: "أخرى" },
};

/** Leading accent bar tint per priority. */
const PRIORITY_BAR: Record<string, string> = {
  URGENT: "bg-destructive/70",
  HIGH: "bg-amber",
  MEDIUM: "bg-blue/70",
  LOW: "bg-muted-foreground/30",
};

/** Visibility labels (mirrors the `private` / `shared` dictionary entries). */
const VISIBILITY_LABELS: Record<string, { en: string; ar: string }> = {
  PRIVATE: { en: "Private", ar: "خاص" },
  SHARED: { en: "Shared", ar: "مشترك" },
};

/** Status dots for deal/commission rows (kept in sync with shared.tsx statusDots). */
const STATUS_DOT: Record<string, string> = {
  ACTIVE: "bg-blue",
  OPEN: "bg-blue",
  MATCHED: "bg-teal",
  NEGOTIATION: "bg-amber",
  WON: "bg-teal",
  SETTLED: "bg-teal",
  LOST: "bg-destructive",
  ARCHIVED: "bg-muted-foreground/50",
};

/** On-navy icon chips for the horizon-band pulse tiles (brightened brand hues). */
const KPI_TILES: Record<"blue" | "teal" | "amber" | "violet", string> = {
  blue: "bg-[#386bff]/22 text-[#a9c1ff] ring-[#386bff]/40",
  teal: "bg-[#36b7a0]/18 text-[#8ce6d6] ring-[#36b7a0]/40",
  amber: "bg-[#f0a13c]/18 text-[#f8cd8f] ring-[#f0a13c]/40",
  violet: "bg-[#8b5cf6]/20 text-[#c9b2f8] ring-[#8b5cf6]/40",
};

/** Editorial eyebrows for the daily briefing sections. */
const EYEBROWS = {
  actionArea: { en: "Action area", ar: "منطقة العمل" },
  timeline: { en: "Timeline", ar: "الجدول الزمني" },
  dealFlow: { en: "Deal flow", ar: "تدفق الصفقات" },
  inboxFeed: { en: "Inbox feed", ar: "تدفق الوارد" },
  earnings: { en: "Earnings", ar: "العمولات" },
  matchEngine: { en: "Match engine", ar: "محرك المطابقة" },
  aiSignals: { en: "AI signals", ar: "إشارات الذكاء" },
} as const;

const REVIEW_MATCHES: { en: string; ar: string } = { en: "Review matches", ar: "مراجعة المطابقات" };
const UPCOMING_LABEL: { en: string; ar: string } = { en: "Upcoming", ar: "قادمة" };

const GREETINGS = {
  morning: { en: "Good morning", ar: "صباح الخير" },
  afternoon: { en: "Good afternoon", ar: "مساء الخير" },
  evening: { en: "Good evening", ar: "مساء الخير" },
} as const;

const SUMMARY = {
  openOpps: { en: "open opportunities", ar: "فرص مفتوحة" },
  tasksDue: { en: "tasks due", ar: "مهام مستحقة" },
  newCaptures: { en: "new captures", ar: "التقاطات جديدة" },
} as const;

/* Relative time — Intl.RelativeTimeFormat handles both languages natively. */
function relFmt(lang: Lang) {
  return new Intl.RelativeTimeFormat(lang === "ar" ? "ar" : "en", { numeric: "auto" });
}

function relativeStamp(iso: string, lang: Lang): string {
  const diffMs = Date.now() - new Date(iso).getTime();
  const rtf = relFmt(lang);
  const mins = Math.round(diffMs / 60000);
  if (Math.abs(mins) < 60) return rtf.format(-mins, "minute");
  const hours = Math.round(diffMs / 3600000);
  if (Math.abs(hours) < 24) return rtf.format(-hours, "hour");
  const days = Math.round(diffMs / 86400000);
  if (Math.abs(days) < 30) return rtf.format(-days, "day");
  return new Intl.DateTimeFormat(lang === "ar" ? "ar-SA" : "en-GB", { calendar: "gregory", day: "numeric", month: "short" }).format(new Date(iso));
}

function relativeDue(iso: string | null | undefined, lang: Lang): string {
  if (!iso) return "—";
  const startOfDay = (d: Date) => new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
  const days = Math.round((startOfDay(new Date(iso)) - startOfDay(new Date())) / 86400000);
  return relFmt(lang).format(days, "day");
}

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
  const greeting = hour < 12 ? GREETINGS.morning[lang] : hour < 18 ? GREETINGS.afternoon[lang] : GREETINGS.evening[lang];
  const firstName = user ? user.name.split(" ")[0] : null;

  const dateLine = new Intl.DateTimeFormat(lang === "ar" ? "ar-SA" : "en-GB", {
    calendar: "gregory",
    weekday: "long",
    day: "numeric",
    month: "long",
    year: "numeric",
  }).format(new Date());

  const numFmt = (n: number) => new Intl.NumberFormat(lang === "ar" ? "ar-SA" : "en-US").format(n);

  const scrollToMatches = () => {
    document.getElementById("cc-matches")?.scrollIntoView({ behavior: "smooth", block: "start" });
  };

  if (error) return <div className="p-4 md:p-10"><ErrorState message={error} onRetry={load} retryLabel={t("retry")} /></div>;

  /* KPI band — four business tiles; violet stays reserved for AI contexts. */
  const kpis = [
    { label: t("openOpportunities"), value: data?.counts.openOpportunities ?? 0, icon: Target, tone: "blue" as const, onClick: () => setView("opportunities") },
    { label: t("pendingFollowUps"), value: data?.counts.pendingFollowUps ?? 0, icon: CalendarClock, tone: "amber" as const, onClick: () => setView("actions") },
    { label: t("newInbox"), value: data?.counts.newInbox ?? 0, icon: Inbox, tone: "teal" as const, onClick: () => setView("inbox") },
    { label: t("activeDeals"), value: data?.counts.activeDeals ?? 0, icon: Handshake, tone: "blue" as const, onClick: () => setView("deals") },
  ];

  const summaryItems = data
    ? [
        { n: data.counts.openOpportunities, label: SUMMARY.openOpps[lang] },
        { n: data.counts.pendingFollowUps, label: SUMMARY.tasksDue[lang] },
        { n: data.counts.newInbox, label: SUMMARY.newCaptures[lang] },
      ]
    : null;

  return (
    <div className="p-4 md:p-6 space-y-6 max-w-[1200px]">
      {/* Morning Brief — the NEXORA horizon band. A deep-navy gradient field
          carrying the greeting and the day's pulse; glass KPI tiles live
          inside it so the whole brief reads as one art-directed moment. */}
      <header className="horizon-band relative overflow-hidden rounded-2xl p-5 pb-6 md:p-7 md:pb-7">
        {/* Ambient drift orbs — slow, decorative, aria-hidden */}
        <div aria-hidden className="pointer-events-none absolute -top-24 end-[-6rem] h-64 w-64 rounded-full bg-teal/25 blur-3xl motion-safe:animate-nx-drift" />
        <div aria-hidden className="pointer-events-none absolute -bottom-28 start-[-4rem] h-56 w-56 rounded-full bg-blue/25 blur-3xl" />

        <div className="relative">
          <p className="text-[11px] font-medium uppercase tracking-[0.16em] text-white/55 tnum">{dateLine}</p>
          <h2 className="font-display mt-2 max-w-2xl text-[30px] font-medium leading-[1.08] tracking-display md:text-[40px]">
            {greeting}
            {firstName ? (lang === "ar" ? `، ${firstName}` : `, ${firstName}`) : ""}
          </h2>
          <p className="mt-2.5 flex flex-wrap items-center gap-x-2.5 gap-y-1 text-[13px] text-white/65">
            {summaryItems
              ? summaryItems.map((s, i) => (
                  <React.Fragment key={s.label}>
                    {i > 0 && <span aria-hidden className="text-white/30">·</span>}
                    <span>
                      <span className="tnum font-semibold text-white/90">{numFmt(s.n)}</span> {s.label}
                    </span>
                  </React.Fragment>
                ))
              : t("ccSubtitle")}
          </p>
        </div>

        {/* Pulse row — glass tiles on the band; CountUp numbers, per-tile tone */}
        <div className="relative mt-6 grid grid-cols-2 gap-3 xl:grid-cols-4">
          {kpis.map((k, i) => {
            const Icon = k.icon;
            return (
              <button
                key={k.label}
                onClick={k.onClick}
                className="glass-tile press group rounded-xl p-3.5 text-start focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/60"
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[12px] font-medium text-white/60">{k.label}</span>
                  <span
                    aria-hidden
                    className={cn(
                      "grid size-8 shrink-0 place-items-center rounded-lg ring-1 ring-inset transition-transform duration-200 group-hover:scale-105",
                      KPI_TILES[k.tone]
                    )}
                  >
                    <Icon className="h-3.5 w-3.5" />
                  </span>
                </div>
                {loading ? (
                  <span className="shimmer mt-2 block h-8 w-14 rounded-md bg-white/10 after:bg-white/25" />
                ) : (
                  <p className="tnum mt-1 text-[28px] font-semibold leading-none text-white">
                    <CountUp value={k.value} locale={lang === "ar" ? "ar-SA" : "en-US"} immediate={i > 0} />
                  </p>
                )}
              </button>
            );
          })}
        </div>
      </header>

      <div className="grid lg:grid-cols-3 gap-5">
        {/* Priority pipeline */}
        <section className="surface-card min-w-0 rounded-xl bg-card p-4 md:p-5 lg:col-span-2" aria-label={t("priorityOpportunities")}>
          <SectionTitle
            eyebrow={EYEBROWS.actionArea[lang]}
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
                    <PriorityRow opp={o} lang={lang} onOpen={() => setView("opportunities")} />
                  </StaggerItem>
                ))}
              </Stagger>
            )}
          </div>
        </section>

        {/* Follow-ups timeline */}
        <section className="surface-card min-w-0 rounded-xl bg-card p-4 md:p-5" aria-label={t("followUps")}>
          <SectionTitle
            eyebrow={EYEBROWS.timeline[lang]}
            title={t("followUps")}
            action={
              <Button variant="ghost" size="sm" className="press h-7 w-7 p-0" onClick={() => setView("actions")} aria-label={t("actionCenter")}>
                <ArrowRight className="h-3.5 w-3.5 rtl:rotate-180" aria-hidden />
              </Button>
            }
          />
          <div className="mt-3 space-y-1">
            {loading && <LoadingRows rows={3} />}
            {data && data.tasks.overdue.length === 0 && data.tasks.dueSoon.length === 0 && data.tasks.upcoming.length === 0 && (
              <EmptyState title={t("noPendingFollowUps")} icon={CalendarClock} />
            )}
            {data && data.tasks.overdue.length > 0 && (
              <TaskGroup label={t("overdue")} count={data.tasks.overdue.length} dot="bg-destructive">
                {data.tasks.overdue.map((tk) => <TaskRowLine key={tk.id} task={tk} tone="overdue" lang={lang} />)}
              </TaskGroup>
            )}
            {data && data.tasks.dueSoon.length > 0 && (
              <TaskGroup label={t("dueSoon")} count={data.tasks.dueSoon.length} dot="bg-amber">
                {data.tasks.dueSoon.map((tk) => <TaskRowLine key={tk.id} task={tk} tone="soon" lang={lang} />)}
              </TaskGroup>
            )}
            {data && data.tasks.upcoming.length > 0 && (
              <TaskGroup label={UPCOMING_LABEL[lang]} count={data.tasks.upcoming.length} dot="bg-muted-foreground/50">
                {data.tasks.upcoming.slice(0, 3).map((tk) => <TaskRowLine key={tk.id} task={tk} tone="later" lang={lang} />)}
              </TaskGroup>
            )}
          </div>
        </section>
      </div>

      {/* Active deals strip */}
      {data && data.activeDeals.length > 0 && (
        <section className="surface-card rounded-xl bg-card p-4 md:p-5" aria-label={t("activeDeals")}>
          <SectionTitle
            eyebrow={EYEBROWS.dealFlow[lang]}
            title={t("activeDeals")}
            action={
              <Button variant="ghost" size="sm" className="press h-7 gap-1 text-[12px]" onClick={() => setView("deals")}>
                {t("openDealRoom")} <ArrowRight className="h-3.5 w-3.5 rtl:rotate-180" aria-hidden />
              </Button>
            }
          />
          <Stagger className="mt-3 grid gap-3 sm:grid-cols-2 xl:grid-cols-3" step={0.06}>
            {data.activeDeals.slice(0, 6).map((d) => (
              <StaggerItem key={d.id}>
                <DealCard deal={d} lang={lang} />
              </StaggerItem>
            ))}
          </Stagger>
        </section>
      )}

      <div className="grid lg:grid-cols-3 gap-5">
        {/* Recent captures */}
        <section className="surface-card min-w-0 rounded-xl bg-card p-4 md:p-5 lg:col-span-2" aria-label={t("recentCaptures")}>
          <SectionTitle
            eyebrow={EYEBROWS.inboxFeed[lang]}
            title={t("recentCaptures")}
            action={
              <Button variant="ghost" size="sm" className="press h-7 gap-1 text-[12px]" onClick={() => setView("inbox")}>
                {t("inbox")} <ArrowRight className="h-3.5 w-3.5 rtl:rotate-180" aria-hidden />
              </Button>
            }
          />
          <div className="mt-3">
            {loading && <LoadingRows rows={3} />}
            {data && data.recentCaptures.length === 0 && (
              <EmptyState title={t("inboxZeroHint")} icon={Inbox} />
            )}
            {data && data.recentCaptures.length > 0 && (
              <Stagger as="ul" className="space-y-2">
                {data.recentCaptures.map((c) => (
                  <StaggerItem key={c.id} as="li">
                    <CaptureRow capture={c} lang={lang} onOpen={() => setView("inbox")} />
                  </StaggerItem>
                ))}
              </Stagger>
            )}
          </div>
        </section>

        {/* Commission summary */}
        <section className="surface-card min-w-0 rounded-xl bg-card p-4 md:p-5" aria-label={t("commissionSummary")}>
          <SectionTitle eyebrow={EYEBROWS.earnings[lang]} title={t("commissionSummary")} />
          <div className="relative mt-3 overflow-hidden rounded-xl bg-gradient-to-br from-[#386BFF] to-[#2c56d6] p-4 text-white dark:from-[#2c56d6] dark:to-[#1d3f9e]">
            <div aria-hidden className="pointer-events-none absolute -top-10 -end-10 h-28 w-28 rounded-full bg-white/10 blur-2xl" />
            <p className="text-[11.5px] font-medium opacity-80">{t("myEarnedCommissions")}</p>
            <p className="tnum mt-1 text-[26px] font-semibold leading-tight">
              <CountUp
                value={data?.commissionSummary.totalCents ?? 0}
                format={(n) => formatMoney(Math.round(n), data?.commissionSummary.currency ?? "SAR", lang)}
              />
            </p>
          </div>
          <div className="mt-3 space-y-1">
            {data?.commissionSummary.items.map((c) => (
              <div key={c.dealId} className="flex items-center gap-2 rounded-md px-2 py-1.5 text-[12.5px] transition-colors hover:bg-muted/60">
                <span aria-hidden className={cn("size-1.5 shrink-0 rounded-full", STATUS_DOT[c.status] ?? "bg-muted-foreground/50")} />
                <span className="min-w-0 flex-1 truncate">{c.title}</span>
                <span className="tnum ms-2 shrink-0 font-medium"><Money cents={c.myEarnedCents} currency={c.currency} /></span>
              </div>
            ))}
            {data && data.commissionSummary.items.length === 0 && (
              <p className="py-3 text-center text-[12.5px] text-muted-foreground">{t("noCommissionEntries")}</p>
            )}
          </div>
          <Button variant="outline" size="sm" className="press mt-3 h-8 w-full text-[12px]" onClick={() => setView("deals")}>
            {t("openDealRoom")}
          </Button>
        </section>
      </div>

      {/* Suggested matches — the explainable matching engine, on the home screen */}
      <section id="cc-matches" className="surface-card min-w-0 scroll-mt-20 rounded-xl bg-card p-4 md:p-5" aria-label={t("suggestedMatches")}>
        <SectionTitle
          eyebrow={EYEBROWS.matchEngine[lang]}
          title={t("suggestedMatches")}
          sub={t("confidenceNote")}
          action={
            <Button variant="outline" size="sm" className="press h-7 gap-1 text-[12px]" onClick={() => setView("opportunities")}>
              {REVIEW_MATCHES[lang]} <ArrowRight className="h-3.5 w-3.5 rtl:rotate-180" aria-hidden />
            </Button>
          }
        />
        <div className="mt-3 space-y-2.5">
          {loading && <LoadingRows rows={2} />}
          {data && data.suggestedMatches.length === 0 && (
            <EmptyState title={t("connectionsEmpty")} icon={Sparkles} />
          )}
          {data?.suggestedMatches.slice(0, 4).map((m) => (
            <MatchCard key={`${m.a.id}-${m.b.id}`} match={m} onDecided={load} />
          ))}
        </div>
      </section>

      {/* AI insight */}
      <section className="surface-card rounded-xl bg-card p-4 md:p-5" aria-label={t("aiInsight")}>
        <SectionTitle
          eyebrow={EYEBROWS.aiSignals[lang]}
          title={t("aiInsight")}
          sub={t("aiDisclaimer")}
          action={
            <Button variant="outline" size="sm" className="press h-7 gap-1.5 text-[12px]" onClick={() => setView("ai")}>
              <Sparkles className="h-3.5 w-3.5" aria-hidden /> {t("nexoraAI")}
            </Button>
          }
        />
        <div className="mt-3 grid gap-3 md:grid-cols-2">
          <button
            onClick={scrollToMatches}
            className="press group flex gap-3 rounded-xl border border-violet/25 bg-violet/[0.05] p-3.5 text-start transition-colors duration-200 hover:bg-violet/[0.09] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/50"
          >
            <span className="grid size-9 shrink-0 place-items-center rounded-lg bg-gradient-to-br from-violet/15 to-violet/[0.04] ring-1 ring-inset ring-violet/30" aria-hidden>
              <Sparkles className="h-4 w-4 text-violet-strong" />
            </span>
            <span className="min-w-0">
              <span className="flex items-center gap-1.5 text-[13px] font-medium">
                {data?.counts.suggestedMatches
                  ? `${numFmt(data.counts.suggestedMatches)} ${t("potentialMatches")}`
                  : t("suggestedMatches")}
                <ArrowRight className="h-3.5 w-3.5 shrink-0 text-muted-foreground/60 transition-transform duration-200 group-hover:translate-x-0.5 rtl:rotate-180 rtl:group-hover:-translate-x-0.5" aria-hidden />
              </span>
              <span className="mt-0.5 block text-[12px] leading-relaxed text-muted-foreground">{t("aiPrivacyNote")}</span>
            </span>
          </button>
          <div className="flex gap-3 rounded-xl border border-border p-3.5">
            <span className="grid size-9 shrink-0 place-items-center rounded-lg bg-gradient-to-br from-teal/15 to-teal/[0.04] ring-1 ring-inset ring-teal/30" aria-hidden>
              <CalendarClock className="h-4 w-4 text-teal-strong" />
            </span>
            <div className="min-w-0">
              <p className="text-[13px] font-medium">
                {data?.tasks.overdue.length ? `${numFmt(data.tasks.overdue.length)} ${t("overdueFollowUps")}` : t("followUpsOnSchedule")}
              </p>
              <p className="mt-0.5 text-[12px] leading-relaxed text-muted-foreground">{t("clearOverdueHint")}</p>
            </div>
          </div>
        </div>
      </section>
    </div>
  );
}

/* ================= Priority pipeline row ================= */

function PriorityRow({ opp, lang, onOpen }: { opp: Opportunity; lang: Lang; onOpen: () => void }) {
  const category = CATEGORY_LABELS[opp.category]?.[lang] ?? opp.category;
  return (
    <button
      onClick={onOpen}
      className="press group flex w-full items-center gap-3 rounded-xl border border-border bg-background/40 px-3 py-2.5 text-start transition-all duration-200 hover:border-blue/35 hover:bg-blue/[0.04] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/50"
    >
      <span aria-hidden className={cn("h-9 w-1 shrink-0 rounded-full", PRIORITY_BAR[opp.priority] ?? "bg-muted-foreground/30")} />
      <span className="min-w-0 flex-1">
        <span className="block truncate text-[13.5px] font-medium">{opp.title}</span>
        <span className="mt-1 flex flex-wrap items-center gap-1.5">
          <span className="rounded-full border border-border px-1.5 py-px text-[10.5px] text-muted-foreground">{category}</span>
          {opp.location && <span className="truncate text-[11px] text-muted-foreground/80">{opp.location}</span>}
          <VisibilityBadge visibility={opp.visibility} label={VISIBILITY_LABELS[opp.visibility]?.[lang] ?? opp.visibility} />
        </span>
      </span>
      {opp.budgetCents != null && (
        <span className="tnum hidden shrink-0 font-mono text-[13px] font-semibold sm:block">
          <CountUp value={opp.budgetCents} format={(n) => formatMoney(Math.round(n), opp.currency, lang)} />
        </span>
      )}
      {opp.owner && <UserAvatar name={opp.owner.name} hue={opp.owner.hue} size={26} />}
      <PriorityBadge priority={opp.priority} />
      <ArrowRight
        className="h-4 w-4 shrink-0 text-muted-foreground/40 transition-all duration-200 group-hover:translate-x-0.5 group-hover:text-blue rtl:rotate-180 rtl:group-hover:-translate-x-0.5"
        aria-hidden
      />
    </button>
  );
}

/* ================= Follow-up timeline ================= */

function TaskGroup({ label, count, dot, children }: { label: string; count: number; dot: string; children: React.ReactNode }) {
  return (
    <div>
      <div className="flex items-center gap-2 pb-1 pt-2.5">
        <span aria-hidden className={cn("size-1.5 rounded-full", dot)} />
        <p className="text-[10.5px] font-semibold uppercase tracking-[0.12em] text-muted-foreground">{label}</p>
        <span className="tnum text-[10.5px] text-muted-foreground/70">{count}</span>
        <span aria-hidden className="h-px flex-1 bg-border/70" />
      </div>
      <div className="space-y-1">{children}</div>
    </div>
  );
}

function TaskRowLine({ task, tone, lang }: { task: TaskRow; tone: "overdue" | "soon" | "later"; lang: Lang }) {
  const absDate = task.dueAt
    ? new Date(task.dueAt).toLocaleDateString(lang === "ar" ? "ar-SA" : "en-US", { calendar: "gregory", month: "short", day: "numeric" })
    : "—";
  const iconCls =
    tone === "overdue" ? "text-destructive" : tone === "soon" ? "text-amber" : "text-muted-foreground/50";
  const chipCls =
    tone === "overdue"
      ? "border border-destructive/20 bg-destructive/10 text-destructive"
      : tone === "soon"
        ? "border border-amber/25 bg-amber/12 text-amber-strong"
        : "border border-border bg-muted text-muted-foreground";
  return (
    <div className="press flex items-center gap-2.5 rounded-lg border border-transparent px-2 py-1.5 transition-colors duration-150 hover:border-border hover:bg-muted/50">
      <CalendarClock className={cn("h-3.5 w-3.5 shrink-0", iconCls)} aria-hidden />
      <p className="min-w-0 flex-1 truncate text-[12.5px]">{task.title}</p>
      <span title={absDate} className={cn("shrink-0 rounded-md px-1.5 py-0.5 text-[10.5px] font-medium tnum", chipCls)}>
        {relativeDue(task.dueAt, lang)}
      </span>
    </div>
  );
}

/* ================= Active deal card ================= */

function DealCard({ deal, lang }: { deal: DealRow; lang: Lang }) {
  return (
    <button
      onClick={() => useNexora.getState().setView("deals")}
      className="press group flex w-full flex-col gap-1.5 rounded-xl border border-border bg-background/40 p-3.5 text-start transition-all duration-200 hover:border-teal/35 hover:bg-teal/[0.03] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/50"
    >
      <span className="flex items-center justify-between gap-2">
        <span className="min-w-0 flex-1 truncate text-[13px] font-medium">{deal.title}</span>
        <StatusBadge status={deal.status} />
      </span>
      <span className="tnum font-mono text-[19px] font-semibold leading-tight">
        <CountUp value={deal.valueCents} format={(n) => formatMoney(Math.round(n), deal.currency, lang)} />
      </span>
      <span className="flex items-center justify-between gap-2 text-[11.5px] text-muted-foreground">
        <span className="min-w-0 truncate">{deal.counterparty ?? ""}</span>
        {deal.owner && <UserAvatar name={deal.owner.name} hue={deal.owner.hue} size={20} />}
      </span>
    </button>
  );
}

/* ================= Recent capture row ================= */

function CaptureRow({ capture, lang, onOpen }: { capture: InboxRow; lang: Lang; onOpen: () => void }) {
  const chip = CHANNEL_CHIP[capture.channel] ?? CHANNEL_CHIP.MANUAL;
  const Icon = chip.icon;
  return (
    <button
      onClick={onOpen}
      className="press group flex w-full items-start gap-3 rounded-xl border border-border bg-background/40 px-3 py-2.5 text-start transition-colors duration-200 hover:border-border hover:bg-muted/50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/50"
    >
      <span className={cn("mt-0.5 grid size-8 shrink-0 place-items-center rounded-lg ring-1 ring-inset", chip.chip)} aria-hidden>
        <Icon className="h-3.5 w-3.5" />
      </span>
      <span className="min-w-0 flex-1">
        <span className="block truncate text-[13px] font-medium">
          {capture.senderName}
          <span className="ms-2 text-[11px] font-normal text-muted-foreground">
            {CHANNEL_LABELS[capture.channel]?.[lang] ?? capture.channel}
          </span>
        </span>
        <span className="mt-0.5 block truncate text-[12px] text-muted-foreground">{capture.subject ?? capture.content}</span>
      </span>
      <span className="flex shrink-0 flex-col items-end gap-1">
        <span className="tnum text-[10.5px] text-muted-foreground/70">{relativeStamp(capture.receivedAt, lang)}</span>
        <StatusBadge status={capture.status} />
      </span>
    </button>
  );
}

/* ================= Suggested match card ================= */

function MatchCard({ match, onDecided }: { match: MatchRow; onDecided: () => void }) {
  const { lang } = useNexora();
  const t = makeT(lang);
  const [busy, setBusy] = React.useState<"accept" | "dismiss" | null>(null);

  const matched = match.reasons.filter((r) => r.matched);
  const decide = async (status: "ACCEPTED" | "DISMISSED", kind: "accept" | "dismiss") => {
    setBusy(kind);
    try {
      await api("/api/matches", {
        method: "POST",
        json: { opportunityAId: match.a.id, opportunityBId: match.b.id, status },
      });
      window.dispatchEvent(new Event("nexora:refresh"));
      onDecided();
    } finally {
      setBusy(null);
    }
  };

  return (
    <div className="rounded-xl border border-border bg-background/40 p-3.5">
      <div className="flex items-center gap-3.5">
        <ScoreRing score={match.score} size={48} />
        <div className="min-w-0 flex-1">
          <p className="truncate text-[13.5px] font-medium">
            {match.a.title}
            <span className="mx-1.5 font-normal text-muted-foreground" aria-hidden>↔</span>
            {match.b.title}
          </p>
          <p className="mt-0.5 text-[11.5px] text-muted-foreground">
            <span className="tnum">{matched.length}</span> {t("ofCriteria")} <span className="tnum">{match.reasons.length}</span> {t("matchedCriteria").toLowerCase()}
          </p>
          <div className="mt-1.5 flex flex-wrap gap-1">
            {matched.slice(0, 3).map((r) => (
              <span key={r.name} className="inline-flex items-center gap-1 rounded-full border border-teal/25 bg-teal/10 px-1.5 py-px text-[10.5px] font-medium text-teal-strong">
                <CheckCircle2 className="h-2.5 w-2.5" aria-hidden /> {r.name}
              </span>
            ))}
            {match.missing.length > 0 && (
              <span className="inline-flex items-center gap-1 rounded-full border border-border bg-muted px-1.5 py-px text-[10.5px] text-muted-foreground">
                <AlertCircle className="h-2.5 w-2.5" aria-hidden /> {t("missingInfo")}: {match.missing.length}
              </span>
            )}
          </div>
        </div>
        <div className="flex shrink-0 items-center gap-1.5">
          <Button
            variant="outline"
            size="sm"
            className="press h-7.5 gap-1 border-teal/40 text-[12px] text-teal hover:bg-teal/10 hover:text-teal"
            disabled={busy !== null}
            onClick={() => decide("ACCEPTED", "accept")}
          >
            {busy === "accept" ? <Loader2 className="h-3.5 w-3.5 animate-spin motion-reduce:animate-none" aria-hidden /> : <CheckCircle2 className="h-3.5 w-3.5" aria-hidden />}
            {t("acceptMatch")}
          </Button>
          <Button
            variant="ghost"
            size="sm"
            className="press h-7.5 gap-1 text-[12px] text-muted-foreground hover:text-foreground"
            disabled={busy !== null}
            onClick={() => decide("DISMISSED", "dismiss")}
          >
            {busy === "dismiss" ? <Loader2 className="h-3.5 w-3.5 animate-spin motion-reduce:animate-none" aria-hidden /> : <XCircle className="h-3.5 w-3.5" aria-hidden />}
            {t("dismiss")}
          </Button>
        </div>
      </div>
      <details className="group mt-2.5">
        <summary className="flex list-none cursor-pointer select-none items-center gap-1.5 text-[11.5px] font-medium text-muted-foreground transition-colors hover:text-foreground">
          <span aria-hidden className="inline-block transition-transform group-open:rotate-90 rtl:rotate-180 rtl:group-open:-rotate-90">›</span>
          {t("whyMatch")}
        </summary>
        <div className="mt-2 grid gap-x-4 gap-y-1.5 ps-4 sm:grid-cols-2">
          {match.reasons.map((r) => (
            <p key={r.name} className={cn("flex items-start gap-1.5 text-[11.5px]", r.matched ? "text-foreground" : "text-muted-foreground")}>
              {r.matched ? <CheckCircle2 className="mt-0.5 h-3 w-3 shrink-0 text-teal" aria-hidden /> : <XCircle className="mt-0.5 h-3 w-3 shrink-0 opacity-50" aria-hidden />}
              <span><span className="font-medium">{r.name}</span> — {r.detail}</span>
            </p>
          ))}
        </div>
        {match.action && (
          <p className="mt-2.5 ps-4 text-[11.5px] text-muted-foreground">
            <span className="font-medium text-foreground">{t("nextAction")}:</span> {match.action}
          </p>
        )}
      </details>
    </div>
  );
}
