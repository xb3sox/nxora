"use client";

import * as React from "react";
import { useNexora } from "@/lib/store";
import { makeT } from "@/lib/i18n";
import { api, type EvidenceRow } from "@/lib/api-client";
import { StatusBadge, OriginBadge, LoadingRows, ErrorState, EmptyState, SectionTitle } from "../shared";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { useToast } from "@/hooks/use-toast";
import { ShieldCheck, Bot, User, Check, X, Clock } from "lucide-react";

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
      toast({ title: status === "VERIFIED" ? t("markVerified") : status === "DISPUTED" ? t("markDisputed") : t("outdated"), description: ev.sourceRef ?? ev.kind });
    } catch (e) {
      toast({ title: t("errorTitle"), description: e instanceof Error ? e.message : String(e), variant: "destructive" });
    }
  };

  const visible = (rows ?? []).filter((r) => statusF === "ALL" || r.status === statusF);

  return (
    <div className="p-4 md:p-6 max-w-[900px]">
      <SectionTitle
        title={t("evidence")}
        sub={t("aiConfidenceNotVerification")}
        action={
          <Select value={statusF} onValueChange={setStatusF}>
            <SelectTrigger className="h-8 w-[130px] text-[12px]"><SelectValue /></SelectTrigger>
            <SelectContent>
              <SelectItem value="ALL">All</SelectItem>
              {["UNVERIFIED", "VERIFIED", "DISPUTED", "OUTDATED"].map((s) => <SelectItem key={s} value={s}>{s}</SelectItem>)}
            </SelectContent>
          </Select>
        }
      />

      <div className="mt-4">
        {error && <ErrorState message={error} onRetry={load} retryLabel={t("retry")} />}
        {loading && <LoadingRows rows={4} />}
        {!loading && !error && visible.length === 0 && (
          <EmptyState title={t("emptyTitle")} sub="Evidence is created from Inbox extractions and manual notes. Traceability runs back to the original message, document or recording." />
        )}
        <div className="space-y-2.5">
          {visible.map((ev) => {
            let pretty = ev.content;
            if (ev.kind === "message" && ev.origin === "AI_EXTRACTED") {
              try {
                const parsed = JSON.parse(ev.content);
                pretty = parsed.summary ?? ev.content;
              } catch { /* keep raw */ }
            }
            return (
              <div key={ev.id} className="rounded-lg border border-border bg-card p-3.5">
                <div className="flex items-center gap-2 flex-wrap">
                  <OriginBadge origin={ev.origin} label={ev.origin === "AI_EXTRACTED" ? t("aiExtracted") : t("userProvided")} />
                  <StatusBadge status={ev.status} />
                  <Badge variant="outline" className="text-[10.5px] text-muted-foreground">{ev.subjectType}</Badge>
                  {ev.kind !== "note" && <Badge variant="outline" className="text-[10.5px] text-muted-foreground">{ev.kind}</Badge>}
                  {ev.confidence != null && (
                    <span className="text-[11px] text-muted-foreground font-tnum flex items-center gap-1">
                      <Bot className="h-3 w-3" /> conf {ev.confidence}%
                    </span>
                  )}
                  <span className="ms-auto text-[11px] text-muted-foreground font-tnum">
                    {new Date(ev.createdAt).toLocaleDateString(lang === "ar" ? "ar-SA" : "en-US", { month: "short", day: "numeric" })}
                  </span>
                </div>
                <p className="text-[13px] mt-2 leading-relaxed text-foreground/90 line-clamp-4">{pretty}</p>
                {ev.sourceRef && (
                  <p className="text-[11px] text-muted-foreground mt-2 font-mono truncate">source: {ev.sourceRef}</p>
                )}
                <div className="mt-2.5 flex items-center gap-2">
                  {ev.status === "UNVERIFIED" && (
                    <>
                      <Button size="sm" variant="outline" className="h-7 text-[11.5px] gap-1" onClick={() => verify(ev, "VERIFIED")}>
                        <Check className="h-3 w-3" /> {t("markVerified")}
                      </Button>
                      <Button size="sm" variant="ghost" className="h-7 text-[11.5px] gap-1" onClick={() => verify(ev, "DISPUTED")}>
                        <X className="h-3 w-3" /> {t("markDisputed")}
                      </Button>
                      <Button size="sm" variant="ghost" className="h-7 text-[11.5px] gap-1" onClick={() => verify(ev, "OUTDATED")}>
                        <Clock className="h-3 w-3" /> {t("outdated")}
                      </Button>
                    </>
                  )}
                  {ev.status !== "UNVERIFIED" && (
                    <p className="text-[11px] text-muted-foreground flex items-center gap-1">
                      <User className="h-3 w-3" /> reviewed {ev.verifiedAt ? new Date(ev.verifiedAt).toLocaleDateString(lang === "ar" ? "ar-SA" : "en-US") : "—"}
                    </p>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}
