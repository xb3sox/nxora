"use client";

import * as React from "react";
import { useNexora } from "@/lib/store";
import { makeT } from "@/lib/i18n";
import { api, type MatchRow } from "@/lib/api-client";
import { ScoreRing, LoadingRows, ErrorState, EmptyState, SectionTitle } from "../shared";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { useToast } from "@/hooks/use-toast";
import { Check, X, CheckCircle2, CircleDashed, Share2, ShieldQuestion, RefreshCcw } from "lucide-react";

export function ConnectionsView() {
  const { lang } = useNexora();
  const t = makeT(lang);
  const { toast } = useToast();
  const [matches, setMatches] = React.useState<MatchRow[] | null>(null);
  const [error, setError] = React.useState<string | null>(null);
  const [loading, setLoading] = React.useState(true);
  const [engine, setEngine] = React.useState("");

  const load = React.useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const d = await api<{ matches: MatchRow[]; engine: string }>("/api/matches");
      setMatches(d.matches);
      setEngine(d.engine);
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setLoading(false);
    }
  }, []);

  React.useEffect(() => {
    load();
  }, [load]);

  const decide = async (m: MatchRow, status: "ACCEPTED" | "DISMISSED") => {
    try {
      await api("/api/matches", { method: "POST", json: { opportunityAId: m.a.id, opportunityBId: m.b.id, status } });
      setMatches((prev) => prev?.filter((x) => !(x.a.id === m.a.id && x.b.id === m.b.id)) ?? null);
      toast({
        title: status === "ACCEPTED" ? t("acceptMatch") : t("dismiss"),
        description: status === "ACCEPTED" ? `${m.a.title} ↔ ${m.b.title}` : m.a.title,
      });
      window.dispatchEvent(new Event("nexora:refresh"));
    } catch (e) {
      toast({ title: t("errorTitle"), description: e instanceof Error ? e.message : String(e), variant: "destructive" });
    }
  };

  return (
    <div className="p-4 md:p-6 max-w-[900px]">
      <SectionTitle
        title={t("connections")}
        sub={`${t("matchingEngine")}${engine ? ` · ${engine}` : ""}`}
        action={<Button variant="outline" size="sm" className="h-8 gap-1.5 text-[12px]" onClick={load}><RefreshCcw className="h-3.5 w-3.5" /> {t("refresh")}</Button>}
      />

      <div className="mt-3 flex items-start gap-2 rounded-lg border border-[#f0a13c]/30 bg-[#f0a13c]/[0.07] px-3 py-2.5">
        <ShieldQuestion className="h-4 w-4 text-[#9a6212] dark:text-[#f0b45f] shrink-0 mt-0.5" aria-hidden />
        <p className="text-[12px] text-[#9a6212] dark:text-[#f0b45f]">{t("confidenceNote")}</p>
      </div>

      <div className="mt-4 space-y-3">
        {error && <ErrorState message={error} onRetry={load} retryLabel={t("retry")} />}
        {loading && <LoadingRows rows={3} />}
        {!loading && !error && (matches ?? []).length === 0 && (
          <EmptyState
            icon={Share2}
            title={t("emptyTitle")}
            sub={t("connectionsEmpty")}
          />
        )}
        {!loading && !error && matches?.map((m, idx) => (
          <div key={idx} className="rounded-xl border border-border bg-card p-4">
            <div className="flex items-start gap-4">
              <ScoreRing score={m.score} />
              <div className="flex-1 min-w-0">
                <p className="text-[13.5px] font-medium leading-snug break-words">
                  {m.a.title}
                  <span className="mx-2 text-primary whitespace-nowrap" aria-hidden>↔</span>
                  {m.b.title}
                </p>
                <p className="text-[11.5px] text-muted-foreground mt-1 break-words">
                  {t(m.a.category.toLowerCase() as never)} ({m.a.owner?.name}) ↔ {t(m.b.category.toLowerCase() as never)} ({m.b.owner?.name})
                </p>
              </div>
              <div className="flex flex-col sm:flex-row gap-1.5 shrink-0">
                <Button size="sm" className="h-8 text-[12px] gap-1" onClick={() => decide(m, "ACCEPTED")}>
                  <Check className="h-3.5 w-3.5" aria-hidden /> {t("acceptMatch")}
                </Button>
                <Button variant="ghost" size="sm" className="h-8 text-[12px] gap-1" onClick={() => decide(m, "DISMISSED")}>
                  <X className="h-3.5 w-3.5" aria-hidden /> {t("dismiss")}
                </Button>
              </div>
            </div>

            <div className="mt-3.5 grid md:grid-cols-2 gap-4">
              <div className="min-w-0">
                <p className="text-[11.5px] uppercase tracking-wide text-muted-foreground font-medium mb-2">{t("whyMatch")}</p>
                <div className="space-y-1.5">
                  {m.reasons.map((r, i) => (
                    <div key={i} className="flex items-start gap-2 text-[12.5px]">
                      {r.matched ? (
                        <CheckCircle2 className="h-3.5 w-3.5 text-[#36B7A0] shrink-0 mt-0.5" aria-hidden />
                      ) : (
                        <CircleDashed className="h-3.5 w-3.5 text-muted-foreground/60 shrink-0 mt-0.5" aria-hidden />
                      )}
                      <span className={`min-w-0 break-words ${r.matched ? "text-foreground/90" : "text-muted-foreground"}`}>
                        <span className="font-medium">{r.name}:</span> {r.detail}
                      </span>
                    </div>
                  ))}
                </div>
              </div>
              <div className="min-w-0 space-y-3">
                {m.missing.length > 0 && (
                  <div>
                    <p className="text-[11.5px] uppercase tracking-wide text-muted-foreground font-medium mb-2">{t("missingInfo")}</p>
                    <div className="flex flex-wrap gap-1">
                      {m.missing.map((mi, i) => (
                        <Badge key={i} variant="outline" className="text-[11px] font-normal border-dashed">{mi}</Badge>
                      ))}
                    </div>
                  </div>
                )}
                <div className="rounded-lg bg-primary/[0.06] border border-primary/20 px-3 py-2.5">
                  <p className="text-[11.5px] uppercase tracking-wide text-primary font-medium mb-1">{t("nextAction")}</p>
                  <p className="text-[12.5px] break-words">{m.action}</p>
                </div>
              </div>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}
