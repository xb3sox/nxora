"use client";

import * as React from "react";
import { useNexora } from "@/lib/store";
import { makeT } from "@/lib/i18n";
import { api, type InboxRow, type EvidenceRow } from "@/lib/api-client";
import { StatusBadge, LoadingRows, ErrorState, EmptyState, SectionTitle, OriginBadge } from "../shared";
import { Button } from "@/components/ui/button";
import { Sheet, SheetContent, SheetHeader, SheetTitle, SheetDescription } from "@/components/ui/sheet";
import { Badge } from "@/components/ui/badge";
import { useToast } from "@/hooks/use-toast";
import { Archive, CheckCheck, MessageSquare, Mic, FileText, Mail, PenLine, Bot } from "lucide-react";

const CHANNEL_ICON: Record<string, React.ComponentType<{ className?: string }>> = {
  MANUAL: PenLine,
  WHATSAPP: MessageSquare,
  VOICE: Mic,
  DOCUMENT: FileText,
  EMAIL: Mail,
};

export function InboxView() {
  const { lang, user } = useNexora();
  const t = makeT(lang);
  const { toast } = useToast();
  const [items, setItems] = React.useState<InboxRow[] | null>(null);
  const [error, setError] = React.useState<string | null>(null);
  const [loading, setLoading] = React.useState(true);
  const [filter, setFilter] = React.useState("ALL");
  const [selected, setSelected] = React.useState<InboxRow | null>(null);
  const [extracting, setExtracting] = React.useState(false);
  const [extracted, setExtracted] = React.useState<EvidenceRow | null>(null);

  const load = React.useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const d = await api<{ items: InboxRow[] }>("/api/inbox");
      setItems(d.items);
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

  const visible = (items ?? []).filter((i) => filter === "ALL" || i.status === filter);
  const counts = {
    ALL: items?.length ?? 0,
    NEW: items?.filter((i) => i.status === "NEW").length ?? 0,
    PROCESSED: items?.filter((i) => i.status === "PROCESSED").length ?? 0,
    ARCHIVED: items?.filter((i) => i.status === "ARCHIVED").length ?? 0,
  };

  const setStatus = async (item: InboxRow, status: string) => {
    try {
      await api(`/api/inbox/${item.id}`, { method: "PATCH", json: { status } });
      setItems((prev) => prev?.map((i) => (i.id === item.id ? { ...i, status: status as InboxRow["status"] } : i)) ?? null);
      setSelected((s) => (s?.id === item.id ? { ...s, status: status as InboxRow["status"] } : s));
    } catch (e) {
      toast({ title: t("errorTitle"), description: e instanceof Error ? e.message : String(e), variant: "destructive" });
    }
  };

  const extract = async (item: InboxRow) => {
    setExtracting(true);
    setExtracted(null);
    try {
      const d = await api<{ evidence: EvidenceRow }>(`/api/inbox/${item.id}/extract`, { method: "POST" });
      setExtracted(d.evidence);
      setItems((prev) => prev?.map((i) => (i.id === item.id ? { ...i, status: "PROCESSED" } : i)) ?? null);
      toast({ title: t("extractWithAI"), description: `${t("unverified")} — ${t("aiConfidenceNotVerification")}` });
    } catch (e) {
      toast({ title: t("errorTitle"), description: e instanceof Error ? e.message : String(e), variant: "destructive" });
    } finally {
      setExtracting(false);
    }
  };

  return (
    <div className="p-4 md:p-6 max-w-[900px]">
      <SectionTitle
        title={t("inbox")}
        sub="WhatsApp, voice, documents and manual notes — originals preserved."
        action={
          <Button size="sm" className="h-8 gap-1.5 text-[12.5px]" onClick={() => useNexora.getState().setCapture(true)}>
            <PenLine className="h-3.5 w-3.5" /> {t("quickCapture")}
          </Button>
        }
      />

      <div className="mt-4 flex gap-1.5 flex-wrap">
        {(["ALL", "NEW", "PROCESSED", "ARCHIVED"] as const).map((f) => (
          <button
            key={f}
            onClick={() => setFilter(f)}
            className={`rounded-full px-3 py-1.5 text-[12px] font-medium transition-colors ${
              filter === f ? "bg-primary text-primary-foreground" : "bg-secondary text-secondary-foreground hover:bg-secondary/70"
            }`}
          >
            {f} <span className="font-tnum opacity-70">({counts[f]})</span>
          </button>
        ))}
      </div>

      <div className="mt-4">
        {error && <ErrorState message={error} onRetry={load} retryLabel={t("retry")} />}
        {loading && <LoadingRows rows={4} />}
        {!loading && !error && visible.length === 0 && (
          <EmptyState
            title={t("emptyTitle")}
            sub="Use Quick Capture, or connect WhatsApp Business and email to feed the Inbox automatically."
            action={<Button size="sm" variant="outline" onClick={() => useNexora.getState().setCapture(true)}>{t("quickCapture")}</Button>}
          />
        )}
        <div className="rounded-lg border border-border bg-card divide-y divide-border overflow-hidden">
          {visible.map((item) => {
            const Icon = CHANNEL_ICON[item.channel] ?? PenLine;
            const mine = item.ownerId === user?.id;
            return (
              <button
                key={item.id}
                onClick={() => { setSelected(item); setExtracted(null); }}
                className="w-full flex items-start gap-3 px-3.5 py-3 text-start hover:bg-muted/50 transition-colors"
              >
                <div className="mt-0.5 rounded-md bg-muted p-1.5 shrink-0">
                  <Icon className="h-4 w-4 text-muted-foreground" />
                </div>
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-2">
                    <p className="text-[13.5px] font-medium truncate">{item.senderName}</p>
                    {item.contact && item.contact.name !== item.senderName && (
                      <Badge variant="outline" className="text-[10.5px] hidden sm:inline-flex">{item.contact.name}</Badge>
                    )}
                    <span className="text-[11px] text-muted-foreground font-tnum ms-auto shrink-0">
                      {new Date(item.receivedAt).toLocaleDateString(lang === "ar" ? "ar-SA" : "en-US", { month: "short", day: "numeric" })}
                    </span>
                  </div>
                  <p className="text-[12.5px] text-muted-foreground line-clamp-2 mt-0.5">{item.content}</p>
                </div>
                <div className="flex flex-col items-end gap-1.5 shrink-0">
                  <StatusBadge status={item.status} />
                  <span className="text-[10px] uppercase tracking-wide text-muted-foreground/70 font-medium">{item.channel}</span>
                </div>
              </button>
            );
          })}
        </div>
      </div>

      {/* Detail sheet */}
      <Sheet open={!!selected} onOpenChange={(open) => !open && setSelected(null)}>
        <SheetContent className="w-full sm:max-w-lg overflow-y-auto nexora-scroll p-0" side={lang === "ar" ? "left" : "right"}>
          {selected && (
            <div className="p-5">
              <SheetHeader className="p-0 space-y-1">
                <SheetTitle className="text-[15px] flex items-center gap-2">
                  {selected.senderName}
                  <StatusBadge status={selected.status} />
                </SheetTitle>
                <SheetDescription className="text-[12px]">
                  {selected.channel} · {selected.senderInfo ?? "—"} ·{" "}
                  {new Date(selected.receivedAt).toLocaleString(lang === "ar" ? "ar-SA" : "en-US", { dateStyle: "medium", timeStyle: "short" })}
                </SheetDescription>
              </SheetHeader>

              <div className="mt-4 rounded-lg border border-border bg-muted/40 p-3.5">
                <p className="text-[11px] uppercase tracking-wide text-muted-foreground font-medium mb-1.5">Original content (preserved)</p>
                <p className="text-[13.5px] leading-relaxed whitespace-pre-wrap">{selected.content}</p>
                {selected.originalRef && (
                  <p className="text-[11px] text-muted-foreground mt-2.5 font-mono">ref: {selected.originalRef}</p>
                )}
              </div>

              {extracted && (
                <div className="mt-3 rounded-lg border border-[#8b5cf6]/30 bg-[#8b5cf6]/[0.06] p-3.5">
                  <div className="flex items-center gap-2 mb-1.5">
                    <Bot className="h-4 w-4 text-[#6d3fc4] dark:text-[#b79df5]" />
                    <p className="text-[12.5px] font-medium">{t("extractWithAI")}</p>
                    <OriginBadge origin={extracted.origin} label={t("aiExtracted")} />
                    <Badge variant="outline" className="text-[10.5px] ms-auto font-tnum">conf {extracted.confidence ?? "—"}%</Badge>
                  </div>
                  <pre className="text-[11.5px] whitespace-pre-wrap font-mono leading-relaxed max-h-48 overflow-y-auto nexora-scroll">
                    {(() => {
                      try {
                        return JSON.stringify(JSON.parse(extracted.content), null, 2);
                      } catch {
                        return extracted.content;
                      }
                    })()}
                  </pre>
                  <p className="text-[11px] text-muted-foreground mt-2">{t("aiConfidenceNotVerification")}</p>
                </div>
              )}

              <div className="mt-4 flex flex-wrap gap-2">
                {!extracted && (
                  <Button size="sm" className="h-8 gap-1.5 text-[12px]" onClick={() => extract(selected)} disabled={extracting}>
                    <Bot className="h-3.5 w-3.5" /> {extracting ? t("loading") : t("extractWithAI")}
                  </Button>
                )}
                <Button variant="outline" size="sm" className="h-8 text-[12px]" onClick={() => setStatus(selected, "PROCESSED")}>
                  <CheckCheck className="h-3.5 w-3.5" /> {t("markProcessed")}
                </Button>
                <Button variant="ghost" size="sm" className="h-8 text-[12px]" onClick={() => setStatus(selected, "ARCHIVED")}>
                  <Archive className="h-3.5 w-3.5" /> {t("archive")}
                </Button>
              </div>
            </div>
          )}
        </SheetContent>
      </Sheet>
    </div>
  );
}
