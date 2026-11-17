"use client";

import * as React from "react";
import { useNexora } from "@/lib/store";
import { makeT } from "@/lib/i18n";
import { api, type EvidenceRow } from "@/lib/api-client";
import { cn } from "@/lib/utils";
import { DURATIONS_S, EASINGS, useMotionSafe } from "@/lib/motion";
import { motion } from "framer-motion";
import { OriginBadge, LoadingRows, ErrorState, EmptyState, Segmented, InlineSpinner } from "../shared";
import { ProgressRing, Stagger, StaggerItem } from "../motion-primitives";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { useToast } from "@/hooks/use-toast";
import { ShieldCheck, Bot, User, Check, X, Clock, CircleDashed, CircleX, Layers, StickyNote, FileText, MessageSquare, Mic, Globe } from "lucide-react";

/** Bilingual labels for the evidence subject-type enum (schema: CONTACT | COMPANY | OPPORTUNITY | DEAL | INBOX). */
const SUBJECT_TYPE_LABELS: Record<string, { en: string; ar: string }> = {
  CONTACT: { en: "Contact", ar: "جهة اتصال" },
  COMPANY: { en: "Company", ar: "شركة" },
  OPPORTUNITY: { en: "Opportunity", ar: "فرصة" },
  DEAL: { en: "Deal", ar: "صفقة" },
  INBOX: { en: "Inbox", ar: "صندوق الوارد" },
};

/** Bilingual labels for the evidence-kind enum (schema: note | document | message | transcription | web). */
const KIND_LABELS: Record<string, { en: string; ar: string }> = {
  note: { en: "Note", ar: "ملاحظة" },
  document: { en: "Document", ar: "مستند" },
  message: { en: "Message", ar: "رسالة" },
  transcription: { en: "Transcription", ar: "تفريغ صوتي" },
  web: { en: "Web", ar: "ويب" },
};

/** Compact relative time, bilingual — falls back to the absolute date for older items. */
function relTime(iso: string, lang: "en" | "ar"): string {
  const diffMs = Date.now() - new Date(iso).getTime();
  const rtf = new Intl.RelativeTimeFormat(lang === "ar" ? "ar" : "en", { numeric: "auto" });
  const mins = Math.round(diffMs / 60000);
  if (Math.abs(mins) < 60) return rtf.format(-mins, "minute");
  const hrs = Math.round(mins / 60);
  if (Math.abs(hrs) < 24) return rtf.format(-hrs, "hour");
  const days = Math.round(hrs / 24);
  if (Math.abs(days) < 31) return rtf.format(-days, "day");
  return rtf.format(-Math.round(days / 30), "month");
}

/* ---------------- local bilingual strings (view-scoped) ---------------- */

const L = {
  headerEyebrow: { en: "Verification chain", ar: "سلسلة التحقق" },
  exhibit: { en: "Exhibit", ar: "مرفق" },
  chainLedger: { en: "Verification ledger", ar: "سجل التحقق" },
  chainIntegrity: { en: "Chain integrity", ar: "سلامة السلسلة" },
  chainIntegrityAria: {
    en: "Share of records verified",
    ar: "نسبة السجلات الموثّقة",
  },
  records: { en: "records", ar: "سجلات" },
} as const;

function lt(map: (typeof L)[keyof typeof L], lang: "en" | "ar"): string {
  return map[lang];
}

/** Icon per evidence kind — quiet ledger typography for the chain. */
const KIND_ICONS: Record<string, React.ComponentType<{ className?: string }>> = {
  note: StickyNote,
  document: FileText,
  message: MessageSquare,
  transcription: Mic,
  web: Globe,
};

/* ---------------- verdict badge — the chain's verification marks ---------------- */

const VERDICT_TONES: Record<string, { chip: string; dot: string; icon: React.ComponentType<{ className?: string }> }> = {
  UNVERIFIED: { chip: "border-border bg-muted text-muted-foreground", dot: "bg-muted-foreground/45", icon: CircleDashed },
  VERIFIED: { chip: "border-emerald-600/25 bg-emerald-600/10 text-emerald-700 dark:text-emerald-400", dot: "bg-emerald-600", icon: ShieldCheck },
  DISPUTED: { chip: "border-destructive/25 bg-destructive/[0.07] text-destructive", dot: "bg-destructive", icon: CircleX },
  OUTDATED: { chip: "border-amber-500/30 bg-amber-500/[0.09] text-amber-700 dark:text-amber-400", dot: "bg-amber-500", icon: Clock },
};

function VerdictBadge({ status, t }: { status: string; t: ReturnType<typeof makeT> }) {
  const tone = VERDICT_TONES[status] ?? VERDICT_TONES.UNVERIFIED;
  const label =
    status === "VERIFIED" ? t("verified") : status === "DISPUTED" ? t("disputed") : status === "OUTDATED" ? t("outdated") : t("unverified");
  const Icon = tone.icon;
  return (
    <Badge variant="outline" className={cn("shrink-0 gap-1 text-[10.5px] font-medium", tone.chip)}>
      <Icon className="h-3 w-3" aria-hidden />
      {label}
    </Badge>
  );
}

/* ---------------- confidence meter — thin bar, animated width 420ms ---------------- */

function ConfidenceMeter({ value, label }: { value: number; label: string }) {
  const safe = useMotionSafe();
  const pct = Math.min(100, Math.max(0, value));
  return (
    <div className="flex items-center gap-2" role="img" aria-label={`${label} ${pct}%`}>
      <div className="h-1 w-24 overflow-hidden rounded-full bg-muted" aria-hidden>
        {safe ? (
          <motion.div
            className="h-full rounded-full bg-emerald-600"
            initial={{ width: 0 }}
            whileInView={{ width: `${pct}%` }}
            viewport={{ once: true, margin: "-20px" }}
            transition={{ duration: DURATIONS_S.slow, ease: EASINGS.entrance }}
          />
        ) : (
          <div className="h-full rounded-full bg-emerald-600" style={{ width: `${pct}%` }} />
        )}
      </div>
      <span className="tnum text-[10.5px] text-muted-foreground">{pct}%</span>
    </div>
  );
}

export function EvidenceView() {
  const { lang } = useNexora();
  const t = makeT(lang);
  const { toast } = useToast();
  const [rows, setRows] = React.useState<EvidenceRow[] | null>(null);
  const [error, setError] = React.useState<string | null>(null);
  const [loading, setLoading] = React.useState(true);
  const [statusF, setStatusF] = React.useState("ALL");
  const [busyId, setBusyId] = React.useState<string | null>(null);

  const load = React.useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const d = await api<{ evidence: EvidenceRow[] }>("/api/evidence");
      setRows(d.evidence);
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setLoading(false);
    }
  }, []);

  React.useEffect(() => {
    load();
  }, [load]);

  const verify = async (ev: EvidenceRow, status: "VERIFIED" | "DISPUTED" | "OUTDATED") => {
    setBusyId(ev.id);
    try {
      await api(`/api/evidence/${ev.id}`, { method: "PATCH", json: { status } });
      setRows((prev) => prev?.map((r) => (r.id === ev.id ? { ...r, status, reviewerId: "me", verifiedAt: new Date().toISOString() } : r)) ?? null);
      toast({ title: status === "VERIFIED" ? t("markVerified") : status === "DISPUTED" ? t("markDisputed") : t("outdated"), description: ev.sourceRef ?? (KIND_LABELS[ev.kind]?.[lang] ?? ev.kind) });
    } catch (e) {
      toast({ title: t("errorTitle"), description: e instanceof Error ? e.message : String(e), variant: "destructive" });
    } finally {
      setBusyId(null);
    }
  };

  const visible = (rows ?? []).filter((r) => statusF === "ALL" || r.status === statusF);
  const all = rows ?? [];
  // Chain integrity — the verified share across the whole ledger (the ring's one honest number).
  const verifiedCount = all.filter((r) => r.status === "VERIFIED").length;
  const verifiedShare = all.length > 0 ? Math.round((verifiedCount / all.length) * 100) : 0;
  const statusCounts = (
    [
      { key: "VERIFIED", label: t("verified"), dot: VERDICT_TONES.VERIFIED.dot },
      { key: "UNVERIFIED", label: t("unverified"), dot: VERDICT_TONES.UNVERIFIED.dot },
      { key: "DISPUTED", label: t("disputed"), dot: VERDICT_TONES.DISPUTED.dot },
      { key: "OUTDATED", label: t("outdated"), dot: VERDICT_TONES.OUTDATED.dot },
    ] as const
  ).map((s) => ({ ...s, count: all.filter((r) => r.status === s.key).length }));

  return (
    <div className="mx-auto w-full max-w-6xl p-4 md:p-6">
      <header className="border-b border-border/70 pb-4">
        <p className="text-[10.5px] font-semibold uppercase tracking-[0.18em] text-emerald-700 dark:text-emerald-400">{lt(L.headerEyebrow, lang)}</p>
        <h1 className=" tracking-tight mt-1.5 text-[28px] font-semibold leading-[1.05]">{t("evidence")}</h1>
        <p className="mt-1.5 max-w-xl text-[12.5px] leading-relaxed text-muted-foreground">{t("aiConfidenceNotVerification")}</p>
      </header>

      {/* Verification ledger — integrity ring leads the chain's counts at a glance */}
      {!loading && !error && all.length > 0 && (
        <div
          className="mt-4 flex flex-wrap items-center gap-x-4 gap-y-2 rounded-xl border border-border/70 bg-card/70 px-3.5 py-2.5"
          aria-label={lt(L.chainLedger, lang)}
        >
          <span className="flex items-center gap-2.5">
            <ProgressRing
              value={verifiedShare}
              size={38}
              strokeWidth={4}
              color="#059669"
              label={`${lt(L.chainIntegrityAria, lang)}: ${verifiedShare}%`}
            >
              <span className="tnum text-[9.5px] font-semibold">{verifiedShare}%</span>
            </ProgressRing>
            <span className="min-w-0">
              <span className="block text-[10px] font-semibold uppercase tracking-[0.14em] text-muted-foreground">
                {lt(L.chainIntegrity, lang)}
              </span>
              <span className="tnum mt-0.5 block text-[11px] text-muted-foreground/80">
                {verifiedCount}/{all.length}
              </span>
            </span>
          </span>
          <span aria-hidden className="hidden h-8 w-px bg-border/70 sm:block" />
          {statusCounts.map((s) => (
            <span key={s.key} className="flex items-center gap-1.5 text-[11.5px] text-muted-foreground">
              <span aria-hidden className={cn("size-1.5 rounded-full", s.dot)} />
              {s.label}
              <span className="tnum font-semibold text-foreground/75">{s.count}</span>
            </span>
          ))}
          <span className="tnum ms-auto text-[11px] text-muted-foreground/70">
            {all.length} {lt(L.records, lang)}
          </span>
        </div>
      )}

      <div className="mt-4 flex items-center gap-2 flex-wrap">
        <Segmented
          value={statusF}
          onChange={setStatusF}
          options={[
            { value: "ALL", label: t("all"), icon: Layers },
            { value: "UNVERIFIED", label: t("unverified"), icon: CircleDashed },
            { value: "VERIFIED", label: t("verified"), icon: ShieldCheck },
            { value: "DISPUTED", label: t("disputed"), icon: CircleX },
            { value: "OUTDATED", label: t("outdated"), icon: Clock },
          ]}
        />
      </div>

      <div className="mt-4">
        {error && <ErrorState message={error} onRetry={load} retryLabel={t("retry")} />}
        {loading && <LoadingRows rows={4} />}
        {!loading && !error && visible.length === 0 && (
          <EmptyState icon={ShieldCheck} title={t("emptyTitle")} sub={t("evidenceEmpty")} />
        )}
        {!loading && !error && visible.length > 0 && (
          /* Row layout hangs off the list container — robust to item-level class handling */
          <Stagger
            as="ul"
            className="max-h-[560px] space-y-0 overflow-y-auto nexora-scroll pe-0.5 [&>li]:flex [&>li]:gap-3 [&>li]:pb-2.5 [&>li:last-child]:pb-0"
          >
            {visible.map((ev, idx) => {
              let pretty = ev.content;
              if (ev.kind === "message" && ev.origin === "AI_EXTRACTED") {
                try {
                  const parsed = JSON.parse(ev.content);
                  pretty = parsed.summary ?? ev.content;
                } catch { /* keep raw */ }
              }
              const busy = busyId === ev.id;
              const tone = VERDICT_TONES[ev.status] ?? VERDICT_TONES.UNVERIFIED;
              const KindIcon = KIND_ICONS[ev.kind];
              return (
                <StaggerItem key={ev.id} as="li">
                  {/* chain rail — node + hairline link to the next entry */}
                  <div className="flex w-3 shrink-0 flex-col items-center" aria-hidden>
                    <span
                      className={cn(
                        "z-10 mt-[19px] size-[9px] shrink-0 rounded-full ring-2 ring-background transition-colors duration-300",
                        tone.dot
                      )}
                    />
                    {idx < visible.length - 1 && <span className="mt-1 w-px flex-1 bg-border/60" />}
                  </div>
                  {/* verdict-tinted surface — the record carries its settlement color */}
                  <article
                    className={cn(
                      " min-w-0 flex-1 rounded-xl border border-border bg-card p-3.5 transition-colors duration-300",
                      ev.status === "VERIFIED" && "ring-1 ring-inset ring-emerald-600/15",
                      ev.status === "DISPUTED" && "ring-1 ring-inset ring-destructive/15",
                      ev.status === "OUTDATED" && "ring-1 ring-inset ring-amber-500/15"
                    )}
                  >
                    {/* meta row — exhibit tag leads the ledger entry */}
                    <div className="flex items-center gap-2 flex-wrap">
                      <span
                        className="tnum shrink-0 rounded-full border border-border/80 bg-muted/50 px-2 py-0.5 font-mono text-[9.5px] font-semibold uppercase tracking-[0.14em] text-muted-foreground/80"
                        aria-hidden
                      >
                        {lt(L.exhibit, lang)} {String(idx + 1).padStart(2, "0")}
                      </span>
                      <OriginBadge origin={ev.origin} label={ev.origin === "AI_EXTRACTED" ? t("aiExtracted") : t("userProvided")} />
                      <VerdictBadge status={ev.status} t={t} />
                      <Badge variant="outline" className="text-[10.5px] text-muted-foreground">{SUBJECT_TYPE_LABELS[ev.subjectType]?.[lang] ?? ev.subjectType}</Badge>
                      {ev.kind !== "note" && KindIcon && (
                        <Badge variant="outline" className="gap-1 text-[10.5px] text-muted-foreground">
                          <KindIcon className="h-3 w-3" aria-hidden />
                          {KIND_LABELS[ev.kind]?.[lang] ?? ev.kind}
                        </Badge>
                      )}
                      <time
                        dateTime={ev.createdAt}
                        title={new Date(ev.createdAt).toLocaleString(lang === "ar" ? "ar-SA" : "en-US", { calendar: "gregory", dateStyle: "medium", timeStyle: "short" })}
                        className="tnum ms-auto text-[11px] text-muted-foreground"
                      >
                        {relTime(ev.createdAt, lang)}
                      </time>
                    </div>

                    {/* content */}
                    <p className="mt-2.5 break-words text-[13px] leading-relaxed text-foreground/90 line-clamp-4">{pretty}</p>

                    {/* confidence + source ref */}
                    {(ev.confidence != null || ev.sourceRef) && (
                      <div className="mt-2.5 flex items-center gap-3 flex-wrap">
                        {ev.confidence != null && (
                          <span className="flex items-center gap-2">
                            <Bot className="h-3 w-3 text-violet-700 dark:text-violet-400" aria-hidden />
                            <ConfidenceMeter value={ev.confidence} label={t("confidenceShort")} />
                          </span>
                        )}
                        {ev.sourceRef && (
                          <span className="min-w-0 truncate font-mono text-[10.5px] text-muted-foreground" dir="ltr">
                            {t("source")}: {ev.sourceRef}
                          </span>
                        )}
                      </div>
                    )}

                    {/* actions */}
                    <div className="mt-3 border-t border-border pt-2.5">
                      {ev.status === "UNVERIFIED" ? (
                        <div className="flex items-center gap-1.5 flex-wrap">
                          <Button
                            size="sm"
                            variant="outline"
                            className="press h-7 gap-1 text-[11.5px] text-emerald-700 dark:text-emerald-400 hover:text-emerald-700 dark:text-emerald-400"
                            disabled={busy}
                            onClick={() => verify(ev, "VERIFIED")}
                          >
                            {busy ? <InlineSpinner className="h-3 w-3" /> : <Check className="h-3 w-3" aria-hidden />}
                            {t("markVerified")}
                          </Button>
                          <Button
                            size="sm"
                            variant="ghost"
                            className="press h-7 gap-1 text-[11.5px] text-destructive hover:text-destructive"
                            disabled={busy}
                            onClick={() => verify(ev, "DISPUTED")}
                          >
                            {busy ? <InlineSpinner className="h-3 w-3" /> : <X className="h-3 w-3" aria-hidden />}
                            {t("markDisputed")}
                          </Button>
                          <Button
                            size="sm"
                            variant="ghost"
                            className="press h-7 gap-1 text-[11.5px] text-muted-foreground"
                            disabled={busy}
                            onClick={() => verify(ev, "OUTDATED")}
                          >
                            {busy ? <InlineSpinner className="h-3 w-3" /> : <Clock className="h-3 w-3" aria-hidden />}
                            {t("outdated")}
                          </Button>
                        </div>
                      ) : (
                        <p
                          className={cn(
                            "flex items-center gap-1.5 text-[11px] font-medium",
                            ev.status === "VERIFIED"
                              ? "text-emerald-700 dark:text-emerald-400"
                              : ev.status === "DISPUTED"
                                ? "text-destructive"
                                : ev.status === "OUTDATED"
                                  ? "text-amber-700 dark:text-amber-400"
                                  : "text-muted-foreground"
                          )}
                        >
                          <User className="h-3 w-3" aria-hidden />
                          {t("reviewed")}
                          {ev.verifiedAt && (
                            <time dateTime={ev.verifiedAt} className="tnum">
                              {relTime(ev.verifiedAt, lang)}
                            </time>
                          )}
                        </p>
                      )}
                    </div>
                  </article>
                </StaggerItem>
              );
            })}
          </Stagger>
        )}
      </div>
    </div>
  );
}
