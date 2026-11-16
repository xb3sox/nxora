"use client";

import * as React from "react";
import { useNexora } from "@/lib/store";
import { makeT } from "@/lib/i18n";
import { api, type EvidenceRow } from "@/lib/api-client";
import { StatusBadge, OriginBadge, LoadingRows, ErrorState, EmptyState, SectionTitle, Segmented } from "../shared";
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

export function EvidenceView() {
  const { lang } = useNexora();
  const t = makeT(lang);
  const { toast } = useToast();
  const [rows, setRows] = React.useState<EvidenceRow[] | null>(null);
  const [error, setError] = React.useState<string | null>(null);
  const [loading, setLoading] = React.useState(true);
  const [statusF, setStatusF] = React.useState("ALL");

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
    try {
      await api(`/api/evidence/${ev.id}`, { method: "PATCH", json: { status } });
      setRows((prev) => prev?.map((r) => (r.id === ev.id ? { ...r, status, reviewerId: "me", verifiedAt: new Date().toISOString() } : r)) ?? null);
      toast({ title: status === "VERIFIED" ? t("markVerified") : status === "DISPUTED" ? t("markDisputed") : t("outdated"), description: ev.sourceRef ?? (KIND_LABELS[ev.kind]?.[lang] ?? ev.kind) });
    } catch (e) {
      toast({ title: t("errorTitle"), description: e instanceof Error ? e.message : String(e), variant: "destructive" });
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
          <div className="space-y-2.5 max-h-[560px] overflow-y-auto nexora-scroll pe-0.5">
            {visible.map((ev) => {
              let pretty = ev.content;
              if (ev.kind === "message" && ev.origin === "AI_EXTRACTED") {
                try {
                  const parsed = JSON.parse(ev.content);
                  pretty = parsed.summary ?? ev.content;
                } catch { /* keep raw */ }
              }
              return (
                <div key={ev.id} className="rounded-xl border border-border bg-card p-3.5">
                  <div className="flex items-center gap-2 flex-wrap">
                    <OriginBadge origin={ev.origin} label={ev.origin === "AI_EXTRACTED" ? t("aiExtracted") : t("userProvided")} />
                    <StatusBadge status={ev.status} />
                    <Badge variant="outline" className="text-[10.5px] text-muted-foreground">{SUBJECT_TYPE_LABELS[ev.subjectType]?.[lang] ?? ev.subjectType}</Badge>
                    {ev.kind !== "note" && <Badge variant="outline" className="text-[10.5px] text-muted-foreground">{KIND_LABELS[ev.kind]?.[lang] ?? ev.kind}</Badge>}
                    {ev.confidence != null && (
                      <span className="text-[11px] text-muted-foreground font-tnum flex items-center gap-1">
                        <Bot className="h-3 w-3" aria-hidden /> {t("confidenceShort")} {ev.confidence}%
                      </span>
                    )}
                    <span className="ms-auto text-[11px] text-muted-foreground font-tnum">
                      {new Date(ev.createdAt).toLocaleDateString(lang === "ar" ? "ar-SA" : "en-US", { calendar: "gregory", month: "short", day: "numeric" })}
                    </span>
                  </div>
                  <p className="text-[13px] mt-2 leading-relaxed text-foreground/90 line-clamp-4 break-words">{pretty}</p>
                  {ev.sourceRef && (
                    <p className="text-[11px] text-muted-foreground mt-2 font-mono truncate">{t("source")}: {ev.sourceRef}</p>
                  )}
                  <div className="mt-2.5 flex items-center gap-2">
                    {ev.status === "UNVERIFIED" && (
                      <>
                        <Button size="sm" variant="outline" className="h-7 text-[11.5px] gap-1" onClick={() => verify(ev, "VERIFIED")}>
                          <Check className="h-3 w-3" aria-hidden /> {t("markVerified")}
                        </Button>
                        <Button size="sm" variant="ghost" className="h-7 text-[11.5px] gap-1" onClick={() => verify(ev, "DISPUTED")}>
                          <X className="h-3 w-3" aria-hidden /> {t("markDisputed")}
                        </Button>
                        <Button size="sm" variant="ghost" className="h-7 text-[11.5px] gap-1" onClick={() => verify(ev, "OUTDATED")}>
                          <Clock className="h-3 w-3" aria-hidden /> {t("outdated")}
                        </Button>
                      </>
                    )}
                    {ev.status !== "UNVERIFIED" && (
                      <p className="text-[11px] text-muted-foreground flex items-center gap-1">
                        <User className="h-3 w-3" aria-hidden /> {t("reviewed")} {ev.verifiedAt ? new Date(ev.verifiedAt).toLocaleDateString(lang === "ar" ? "ar-SA" : "en-US", { calendar: "gregory" }) : "—"}
                      </p>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}
