"use client";

import * as React from "react";
import { useNexora } from "@/lib/store";
import { makeT } from "@/lib/i18n";
import { api, getSessionToken, type InboxRow, type EvidenceRow } from "@/lib/api-client";
import { StatusBadge, LoadingRows, ErrorState, EmptyState, SectionTitle, OriginBadge, InlineSpinner, statusLabels } from "../shared";
import { Button } from "@/components/ui/button";
import { Sheet, SheetContent, SheetHeader, SheetTitle, SheetDescription } from "@/components/ui/sheet";
import { Badge } from "@/components/ui/badge";
import { useToast } from "@/hooks/use-toast";
import { Archive, CheckCheck, MessageSquare, Mic, FileText, Mail, PenLine, Bot, Upload, AudioLines } from "lucide-react";

const CHANNEL_ICON: Record<string, React.ComponentType<{ className?: string }>> = {
  MANUAL: PenLine,
  WHATSAPP: MessageSquare,
  TELEGRAM: Bot,
  VOICE: Mic,
  DOCUMENT: FileText,
  EMAIL: Mail,
};

/** Bilingual labels for the channel enum (schema: MANUAL | WHATSAPP | TELEGRAM | VOICE | EMAIL | DOCUMENT). */
const CHANNEL_LABELS: Record<string, { en: string; ar: string }> = {
  MANUAL: { en: "Manual", ar: "يدوي" },
  WHATSAPP: { en: "WhatsApp", ar: "واتساب" },
  TELEGRAM: { en: "Telegram", ar: "تيليجرام" },
  VOICE: { en: "Voice note", ar: "رسالة صوتية" },
  DOCUMENT: { en: "Document", ar: "مستند" },
  EMAIL: { en: "Email", ar: "بريد" },
};

/** Filter pills: the shared status enum labels plus an ALL entry. */
const INBOX_FILTER_LABELS: Record<string, { en: string; ar: string }> = {
  ALL: { en: "All", ar: "الكل" },
  ...statusLabels,
};

const DOC_ACCEPT = ".pdf,.docx,.txt,.md,.csv,.json,.rtf,.log,.vcf,.yml,.yaml,.xml,.html";
const AUDIO_ACCEPT = ".mp3,.wav,.m4a,.ogg,.flac,.webm";
const MAX_DOC_BYTES = 15 * 1024 * 1024;
const MAX_AUDIO_BYTES = 20 * 1024 * 1024;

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
  const [uploading, setUploading] = React.useState<"doc" | "voice" | null>(null);
  const docInputRef = React.useRef<HTMLInputElement>(null);
  const voiceInputRef = React.useRef<HTMLInputElement>(null);
  const sweepRef = React.useRef(false);
  const pollRef = React.useRef<ReturnType<typeof setInterval> | null>(null);

  const stopPolling = React.useCallback(() => {
    if (pollRef.current) { clearInterval(pollRef.current); pollRef.current = null; }
    sweepRef.current = false;
  }, []);

  const load = React.useCallback(async () => {
    setError(null);
    try {
      const d = await api<{ items: InboxRow[]; pending: number }>("/api/inbox");
      setItems(d.items);
      setLoading(false);
      // Zero-manual-work sweep: if anything is NEW (or a retry left pending),
      // queue automatic AI processing once and poll briefly until it settles.
      if (d.pending > 0 && !sweepRef.current) {
        sweepRef.current = true;
        try { await api("/api/inbox/process", { method: "POST" }); } catch { /* best-effort */ }
        let polls = 0;
        pollRef.current = setInterval(async () => {
          polls++;
          try {
            const dd = await api<{ items: InboxRow[]; pending: number }>("/api/inbox");
            setItems(dd.items);
            if (dd.pending === 0 || polls >= 6) stopPolling();
          } catch { /* keep polling silently */ }
        }, 3000);
      }
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
      setLoading(false);
    }
  }, [stopPolling]);

  React.useEffect(() => {
    setLoading(true);
    load();
    const onRefresh = () => load();
    window.addEventListener("nexora:refresh", onRefresh);
    return () => {
      window.removeEventListener("nexora:refresh", onRefresh);
      if (pollRef.current) clearInterval(pollRef.current);
    };
  }, [load]);

  const visible = (items ?? []).filter((i) => filter === "ALL" || i.status === filter);
  const counts = {
    ALL: items?.length ?? 0,
    NEW: items?.filter((i) => i.status === "NEW" || i.status === "PROCESSING").length ?? 0,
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
      const d = await api<{ evidence: EvidenceRow | null; status?: string }>(`/api/inbox/${item.id}/extract`, { method: "POST" });
      if (d.evidence) {
        setExtracted(d.evidence);
        setItems((prev) => prev?.map((i) => (i.id === item.id ? { ...i, status: (d.status as InboxRow["status"]) || "PROCESSED" } : i)) ?? null);
        toast({ title: t("extractWithAI"), description: `${t("unverified")} — ${t("aiConfidenceNotVerification")}` });
      } else {
        toast({ title: t("errorTitle"), description: t("aiConfidenceNotVerification"), variant: "destructive" });
        load();
      }
    } catch (e) {
      toast({ title: t("errorTitle"), description: e instanceof Error ? e.message : String(e), variant: "destructive" });
    } finally {
      setExtracting(false);
    }
  };

  /* ---------- Upload ingestion (documents / voice) ---------- */
  const ingestResponse = (d: { deduplicated?: boolean }, name: string) => {
    if (d.deduplicated) {
      toast({ title: t("captureDeduped"), description: name });
    } else {
      toast({ title: t("captureIngested"), description: name });
    }
    load();
  };

  const onDocFile = async (file: File) => {
    if (file.size > MAX_DOC_BYTES) {
      toast({ title: t("uploadFailed"), description: t("fileTooLarge"), variant: "destructive" });
      return;
    }
    setUploading("doc");
    try {
      const form = new FormData();
      form.append("file", file);
      const token = getSessionToken();
      const res = await fetch("/api/inbox/document", {
        method: "POST",
        body: form,
        credentials: "include",
        headers: token ? { "x-nexora-session": token } : undefined,
      });
      const d = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(d.error || `Request failed (${res.status})`);
      ingestResponse(d, file.name);
    } catch (e) {
      toast({ title: t("uploadFailed"), description: e instanceof Error ? e.message : String(e), variant: "destructive" });
    } finally {
      setUploading(null);
    }
  };

  const onVoiceFile = async (file: File) => {
    if (file.size > MAX_AUDIO_BYTES) {
      toast({ title: t("uploadFailed"), description: t("audioTooLarge"), variant: "destructive" });
      return;
    }
    setUploading("voice");
    try {
      const audioBase64 = await new Promise<string>((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => resolve(String(reader.result).split(",")[1] ?? "");
        reader.onerror = () => reject(new Error(t("fileReadFailed")));
        reader.readAsDataURL(file);
      });
      const d = await api<{ deduplicated?: boolean }>("/api/inbox/voice", {
        method: "POST",
        json: { audioBase64, senderName: user?.name, originalRef: `voicefile:${file.name}:${file.size}` },
      });
      ingestResponse(d, file.name);
    } catch (e) {
      toast({ title: t("uploadFailed"), description: e instanceof Error ? e.message : String(e), variant: "destructive" });
    } finally {
      setUploading(null);
    }
  };

  return (
    <div className="p-4 md:p-6 max-w-[900px]">
      <SectionTitle
        title={t("inbox")}
        sub={t("autoPipelineSub")}
        action={
          <Button size="sm" className="h-8 gap-1.5 text-[12.5px]" onClick={() => useNexora.getState().setCapture(true)}>
            <PenLine className="h-3.5 w-3.5" /> {t("quickCapture")}
          </Button>
        }
      />

      <div className="mt-4 flex items-center gap-1.5 flex-wrap">
        {(["ALL", "NEW", "PROCESSED", "ARCHIVED"] as const).map((f) => (
          <button
            key={f}
            onClick={() => setFilter(f)}
            className={`rounded-full px-3 py-1.5 text-[12px] font-medium transition-colors ${
              filter === f ? "bg-primary text-primary-foreground" : "bg-secondary text-secondary-foreground hover:bg-secondary/70"
            }`}
          >
            {INBOX_FILTER_LABELS[f]?.[lang] ?? f} <span className="font-tnum opacity-70">({counts[f]})</span>
          </button>
        ))}
        <div className="flex-1" />
        <input
          ref={docInputRef}
          type="file"
          accept={DOC_ACCEPT}
          className="hidden"
          onChange={(e) => { const f = e.target.files?.[0]; if (f) onDocFile(f); e.target.value = ""; }}
        />
        <input
          ref={voiceInputRef}
          type="file"
          accept={AUDIO_ACCEPT}
          className="hidden"
          onChange={(e) => { const f = e.target.files?.[0]; if (f) onVoiceFile(f); e.target.value = ""; }}
        />
        <Button
          variant="outline"
          size="sm"
          className="h-8 gap-1.5 text-[12px]"
          disabled={!!uploading}
          onClick={() => docInputRef.current?.click()}
          aria-label={t("docUpload")}
        >
          {uploading === "doc" ? <InlineSpinner className="h-3.5 w-3.5" /> : <Upload className="h-3.5 w-3.5" />}
          <span className="hidden sm:inline">{uploading === "doc" ? t("uploading") : t("docUpload")}</span>
        </Button>
        <Button
          variant="outline"
          size="sm"
          className="h-8 gap-1.5 text-[12px]"
          disabled={!!uploading}
          onClick={() => voiceInputRef.current?.click()}
          aria-label={t("voiceUpload")}
        >
          {uploading === "voice" ? <InlineSpinner className="h-3.5 w-3.5" /> : <AudioLines className="h-3.5 w-3.5" />}
          <span className="hidden sm:inline">{uploading === "voice" ? t("uploading") : t("voiceUpload")}</span>
        </Button>
      </div>

      <div className="mt-4">
        {error && <ErrorState message={error} onRetry={load} retryLabel={t("retry")} />}
        {loading && <LoadingRows rows={4} />}
        {!loading && !error && visible.length === 0 && (
          <EmptyState
            icon={Mail}
            title={t("emptyTitle")}
            sub={t("integrationsSub")}
            action={
              <div className="flex gap-2">
                <Button size="sm" variant="outline" onClick={() => useNexora.getState().setCapture(true)}>{t("quickCapture")}</Button>
                <Button size="sm" variant="ghost" onClick={() => useNexora.getState().setView("settings")}>{t("integrations")}</Button>
              </div>
            }
          />
        )}
        {!loading && (visible.length > 0 || error) && !error && (
          <div className="rounded-xl border border-border bg-card divide-y divide-border overflow-hidden">
            {visible.map((item) => {
              const Icon = CHANNEL_ICON[item.channel] ?? PenLine;
              return (
                <button
                  key={item.id}
                  onClick={() => { setSelected(item); setExtracted(null); }}
                  className="w-full flex items-start gap-3 px-3.5 py-3 text-start hover:bg-muted/50 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/40 focus-visible:ring-inset"
                >
                  <div className="mt-0.5 rounded-md bg-muted p-1.5 shrink-0">
                    <Icon className="h-4 w-4 text-muted-foreground" aria-hidden />
                  </div>
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-2">
                      <p className="text-[13.5px] font-medium truncate">{item.senderName}</p>
                      {item.contact && item.contact.name !== item.senderName && (
                        <Badge variant="outline" className="text-[10.5px] hidden sm:inline-flex">{item.contact.name}</Badge>
                      )}
                      <span className="text-[11px] text-muted-foreground font-tnum ms-auto shrink-0">
                        {new Date(item.receivedAt).toLocaleDateString(lang === "ar" ? "ar-SA" : "en-US", { calendar: "gregory", month: "short", day: "numeric" })}
                      </span>
                    </div>
                    <p className="text-[12.5px] text-muted-foreground line-clamp-2 mt-0.5">{item.content}</p>
                  </div>
                  <div className="flex flex-col items-end gap-1.5 shrink-0">
                    {item.status === "PROCESSING" ? (
                      <span className="inline-flex items-center gap-1 rounded-full border border-primary/25 bg-primary/10 text-primary px-2 py-0.5 text-[11px] font-medium">
                        <InlineSpinner className="h-3 w-3" /> {t("processing")}
                      </span>
                    ) : (
                      <StatusBadge status={item.status} />
                    )}
                    <span className="text-[10px] uppercase tracking-wide text-muted-foreground/70 font-medium">{CHANNEL_LABELS[item.channel]?.[lang] ?? item.channel}</span>
                  </div>
                </button>
              );
            })}
          </div>
        )}
      </div>

      {/* Detail sheet */}
      <Sheet open={!!selected} onOpenChange={(open) => !open && setSelected(null)}>
        <SheetContent className="w-full sm:max-w-lg overflow-y-auto nexora-scroll p-0" side={lang === "ar" ? "left" : "right"}>
          {selected && (
            <div className="p-5">
              <SheetHeader className="p-0 space-y-1">
                <SheetTitle className="text-[15px] flex items-center gap-2">
                  {selected.senderName}
                  {selected.status === "PROCESSING" ? (
                    <span className="inline-flex items-center gap-1 rounded-full border border-primary/25 bg-primary/10 text-primary px-2 py-0.5 text-[11px] font-medium">
                      <InlineSpinner className="h-3 w-3" /> {t("processing")}
                    </span>
                  ) : (
                    <StatusBadge status={selected.status} />
                  )}
                </SheetTitle>
                <SheetDescription className="text-[12px]">
                  {CHANNEL_LABELS[selected.channel]?.[lang] ?? selected.channel} · {selected.senderInfo ?? "—"} ·{" "}
                  {new Date(selected.receivedAt).toLocaleString(lang === "ar" ? "ar-SA" : "en-US", { calendar: "gregory", dateStyle: "medium", timeStyle: "short" })}
                </SheetDescription>
              </SheetHeader>

              <div className="mt-4 rounded-lg border border-border bg-muted/40 p-3.5">
                <p className="text-[11px] uppercase tracking-wide text-muted-foreground font-medium mb-1.5">{t("originalContentPreserved")}</p>
                <p className="text-[13.5px] leading-relaxed whitespace-pre-wrap">{selected.content}</p>
                {selected.originalRef && (
                  <p className="text-[11px] text-muted-foreground mt-2.5 font-mono">{t("refShort")}: {selected.originalRef}</p>
                )}
              </div>

              {extracted && (
                <div className="mt-3 rounded-lg border border-[#8b5cf6]/30 bg-[#8b5cf6]/[0.06] p-3.5">
                  <div className="flex items-center gap-2 mb-1.5">
                    <Bot className="h-4 w-4 text-[#6d3fc4] dark:text-[#b79df5]" aria-hidden />
                    <p className="text-[12.5px] font-medium">{t("extractWithAI")}</p>
                    <OriginBadge origin={extracted.origin} label={t("aiExtracted")} />
                    <Badge variant="outline" className="text-[10.5px] ms-auto font-tnum">{t("confidenceShort")} {extracted.confidence ?? "—"}%</Badge>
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
                <Button size="sm" variant="outline" className="h-8 gap-1.5 text-[12px]" onClick={() => extract(selected)} disabled={extracting || selected.status === "PROCESSING"}>
                  <Bot className="h-3.5 w-3.5" aria-hidden /> {extracting ? t("loading") : t("rerunExtraction")}
                </Button>
                {selected.status !== "PROCESSED" && (
                  <Button variant="outline" size="sm" className="h-8 text-[12px]" onClick={() => setStatus(selected, "PROCESSED")}>
                    <CheckCheck className="h-3.5 w-3.5" aria-hidden /> {t("markProcessed")}
                  </Button>
                )}
                <Button variant="ghost" size="sm" className="h-8 text-[12px]" onClick={() => setStatus(selected, "ARCHIVED")}>
                  <Archive className="h-3.5 w-3.5" aria-hidden /> {t("archive")}
                </Button>
              </div>
            </div>
          )}
        </SheetContent>
      </Sheet>
    </div>
  );
}
