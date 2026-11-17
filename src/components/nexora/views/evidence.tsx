"use client";

import * as React from "react";
import { useNexora } from "@/lib/store";
import { makeT } from "@/lib/i18n";
import { api, type EvidenceRow } from "@/lib/api-client";
import { cn } from "@/lib/utils";
import { DURATIONS_S, EASINGS, useMotionSafe } from "@/lib/motion";
import { motion } from "framer-motion";
import { StatusBadge, OriginBadge, LoadingRows, ErrorState, EmptyState, SectionTitle, Segmented, InlineSpinner } from "../shared";
import { Stagger, StaggerItem } from "../motion-primitives";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { useToast } from "@/hooks/use-toast";
import { ShieldCheck, Bot, User, Check, X, Clock, CircleDashed, CircleX, Layers } from "lucide-react";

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

/* ---------------- confidence meter — thin bar, animated width 420ms ---------------- */

function ConfidenceMeter({ value, label }: { value: number; label: string }) {
  const safe = useMotionSafe();
  const pct = Math.min(100, Math.max(0, value));
  return (
    <div className="flex items-center gap-2" role="img" aria-label={`${label} ${pct}%`}>
      <div className="h-1 w-24 overflow-hidden rounded-full bg-muted" aria-hidden>
        {safe ? (
          <motion.div
            className="h-full rounded-full bg-teal"
            initial={{ width: 0 }}
            whileInView={{ width: `${pct}%` }}
            viewport={{ once: true, margin: "-20px" }}
            transition={{ duration: DURATIONS_S.slow, ease: EASINGS.entrance }}
          />
        ) : (
          <div className="h-full rounded-full bg-teal" style={{ width: `${pct}%` }} />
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

  return (
    <div className="p-4 md:p-6 max-w-[900px]">
      <SectionTitle title={t("evidence")} sub={t("aiConfidenceNotVerification")} />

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
          <Stagger as="ul" className="max-h-[560px] space-y-2.5 overflow-y-auto nexora-scroll pe-0.5">
            {visible.map((ev) => {
              let pretty = ev.content;
              if (ev.kind === "message" && ev.origin === "AI_EXTRACTED") {
                try {
                  const parsed = JSON.parse(ev.content);
                  pretty = parsed.summary ?? ev.content;
                } catch { /* keep raw */ }
              }
              const busy = busyId === ev.id;
              return (
                <StaggerItem key={ev.id} as="li">
                  <article className="surface-card rounded-xl bg-card p-3.5">
                    {/* meta row */}
                    <div className="flex items-center gap-2 flex-wrap">
                      <OriginBadge origin={ev.origin} label={ev.origin === "AI_EXTRACTED" ? t("aiExtracted") : t("userProvided")} />
                      <StatusBadge
                        status={ev.status}
                        className={ev.status === "OUTDATED" ? "bg-amber/10 text-amber-strong border-amber/30" : undefined}
                      />
                      <Badge variant="outline" className="text-[10.5px] text-muted-foreground">{SUBJECT_TYPE_LABELS[ev.subjectType]?.[lang] ?? ev.subjectType}</Badge>
                      {ev.kind !== "note" && <Badge variant="outline" className="text-[10.5px] text-muted-foreground">{KIND_LABELS[ev.kind]?.[lang] ?? ev.kind}</Badge>}
                      <time
                        dateTime={ev.createdAt}
                        title={new Date(ev.createdAt).toLocaleString(lang === "ar" ? "ar-SA" : "en-US", { calendar: "gregory", dateStyle: "medium", timeStyle: "short" })}
                        className="ms-auto text-[11px] text-muted-foreground"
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
                            <Bot className="h-3 w-3 text-violet-strong" aria-hidden />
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
                            className="press h-7 gap-1 text-[11.5px] text-teal-strong hover:text-teal-strong"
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
                        <p className={cn("flex items-center gap-1.5 text-[11px] text-muted-foreground")}>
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
