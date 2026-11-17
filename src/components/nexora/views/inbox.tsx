"use client";

import * as React from "react";
import { motion } from "framer-motion";
import { useNexora } from "@/lib/store";
import { makeT, type Lang } from "@/lib/i18n";
import { api, getSessionToken, type InboxRow, type EvidenceRow } from "@/lib/api-client";
import { SPRINGS, useMotionSafe } from "@/lib/motion";
import { Stagger, StaggerItem, Shimmer } from "../motion-primitives";
import {
  StatusBadge,
  ErrorState,
  EmptyState,
  SectionTitle,
  OriginBadge,
  InlineSpinner,
  UserAvatar,
  statusLabels,
} from "../shared";
import { Button } from "@/components/ui/button";
import { Sheet, SheetContent, SheetHeader, SheetTitle, SheetDescription } from "@/components/ui/sheet";
import { Badge } from "@/components/ui/badge";
import { useToast } from "@/hooks/use-toast";
import {
  Archive,
  AudioLines,
  Bot,
  CheckCheck,
  FileText,
  Inbox as InboxIcon,
  Mail,
  MessageSquare,
  PenLine,
  Send,
  Upload,
} from "lucide-react";

/* ---------- Channel identity system (tone + icon, consistent across the view) ---------- */
const CHANNEL_ICON: Record<string, React.ComponentType<{ className?: string }>> = {
  MANUAL: PenLine,
  WHATSAPP: MessageSquare,
  TELEGRAM: Send,
  VOICE: AudioLines,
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

/** Soft tinted tile (12% bg + matching text/icon ring). Email/Manual stay neutral. */
const CHANNEL_TONES: Record<string, { tile: string }> = {
  MANUAL: { tile: "bg-secondary text-secondary-foreground ring-foreground/10" },
  WHATSAPP: { tile: "bg-teal/12 text-teal-strong ring-teal/30" },
  TELEGRAM: { tile: "bg-blue/12 text-blue ring-blue/30" },
  VOICE: { tile: "bg-amber/12 text-amber-strong ring-amber/30" },
  DOCUMENT: { tile: "bg-violet/12 text-violet-strong ring-violet/30" },
  EMAIL: { tile: "bg-muted text-muted-foreground ring-foreground/10" },
};

/** Filter pills: the shared status enum labels plus an ALL entry. */
const INBOX_FILTER_LABELS: Record<string, { en: string; ar: string }> = {
  ALL: { en: "All", ar: "الكل" },
  ...statusLabels,
};

/* ---------- View-local bilingual strings ---------- */
const EYEBROW: { en: string; ar: string } = { en: "Capture", ar: "التدفق" };
const FILTER_ARIA: { en: string; ar: string } = { en: "Filter by status", ar: "تصفية حسب الحالة" };
const OPEN_CAPTURE_ARIA: { en: string; ar: string } = { en: "Open capture from", ar: "فتح الالتقاط من" };

const DOC_ACCEPT = ".pdf,.docx,.txt,.md,.csv,.json,.rtf,.log,.vcf,.yml,.yaml,.xml,.html";
const AUDIO_ACCEPT = ".mp3,.wav,.m4a,.ogg,.flac,.webm";
const MAX_DOC_BYTES = 15 * 1024 * 1024;
const MAX_AUDIO_BYTES = 20 * 1024 * 1024;

/* ---------- Helpers ---------- */

/** Deterministic hue for sender monograms (no contact hue on inbox rows). */
function hueFromString(s: string): number {
  let hash = 0;
  for (let i = 0; i < s.length; i += 1) hash = (hash * 31 + s.charCodeAt(i)) >>> 0;
  return hash % 360;
}

/** Bilingual relative time — Intl.RelativeTimeFormat, Gregorian date fallback. */
function RelativeTime({ date, lang }: { date: string; lang: Lang }) {
  const text = React.useMemo(() => {
    const locale = lang === "ar" ? "ar-SA" : "en-US";
    const then = new Date(date).getTime();
    if (Number.isNaN(then)) return "—";
    const diffMin = Math.round((Date.now() - then) / 60000);
    const rtf = new Intl.RelativeTimeFormat(locale, { numeric: "auto" });
    if (Math.abs(diffMin) < 60) return rtf.format(-diffMin, "minute");
    const diffH = Math.round(diffMin / 60);
    if (Math.abs(diffH) < 24) return rtf.format(-diffH, "hour");
    const diffD = Math.round(diffH / 24);
    if (Math.abs(diffD) < 7) return rtf.format(-diffD, "day");
    return new Date(date).toLocaleDateString(locale, { calendar: "gregory", month: "short", day: "numeric" });
  }, [date, lang]);
  return <span className="tnum">{text}</span>;
}

/** Tinted channel tile — the channel identity anchor used in rows and the sheet header. */
function ChannelTile({ channel, size = "md" }: { channel: string; size?: "md" | "sm" }) {
  const { lang } = useNexora();
  const Icon = CHANNEL_ICON[channel] ?? PenLine;
  const tone = CHANNEL_TONES[channel] ?? CHANNEL_TONES.MANUAL;
  const label = CHANNEL_LABELS[channel]?.[lang] ?? channel;
  return (
    <span
      role="img"
      aria-label={label}
      title={label}
      className={`grid shrink-0 place-items-center rounded-xl ring-1 ring-inset ${tone.tile} ${
        size === "md" ? "size-10" : "size-8"
      }`}
    >
      <Icon className={size === "md" ? "size-4.5" : "size-3.5"} aria-hidden />
    </span>
  );
}

/** Status tabs — sliding layoutId pill (spring), counts in tabular numerals, RTL-safe. */
function StatusTabs({
  value,
  onChange,
  counts,
}: {
  value: string;
  onChange: (v: string) => void;
  counts: Record<string, number>;
}) {
  const { lang } = useNexora();
  const layoutId = React.useId();
  const safe = useMotionSafe();
  return (
    <div
      role="tablist"
      aria-label={FILTER_ARIA[lang]}
      className="inline-flex max-w-full items-center gap-1 overflow-x-auto rounded-xl border border-border bg-muted/50 p-1 nexora-scroll"
    >
      {(["ALL", "NEW", "PROCESSED", "ARCHIVED"] as const).map((f) => {
        const active = value === f;
        return (
          <button
            key={f}
            role="tab"
            aria-selected={active}
            onClick={() => onChange(f)}
            className={`relative flex h-7 shrink-0 items-center gap-1.5 rounded-lg px-3 text-[12.5px] font-medium transition-colors ${
              active ? "text-foreground" : "text-muted-foreground hover:text-foreground"
            }`}
          >
            {active &&
              (safe ? (
                <motion.span
                  layoutId={layoutId}
                  className="absolute inset-0 rounded-lg bg-card shadow-sm ring-1 ring-border"
                  transition={{ type: "spring", stiffness: SPRINGS.soft.stiffness, damping: SPRINGS.soft.damping }}
                />
              ) : (
                <span className="absolute inset-0 rounded-lg bg-card shadow-sm ring-1 ring-border" />
              ))}
            <span className="relative z-10">{INBOX_FILTER_LABELS[f]?.[lang] ?? f}</span>
            <span className={`relative z-10 tnum text-[11px] ${active ? "text-primary" : "text-muted-foreground/70"}`}>
              {counts[f]}
            </span>
          </button>
        );
      })}
    </div>
  );
}

/** Empty-state glyph composition: inbox + channel icons at low opacity. */
function InboxEmptyGlyph({ className }: { className?: string }) {
  return (
    <span className={`relative inline-flex size-5 ${className ?? ""}`} aria-hidden>
      <InboxIcon className="relative z-10 h-5 w-5 text-muted-foreground" />
      <MessageSquare className="absolute -end-3.5 -top-1 size-3 text-teal/60" />
      <AudioLines className="absolute -end-4 top-2.5 size-3 text-amber/60" />
      <FileText className="absolute -end-3 top-5 size-3 text-violet/60" />
    </span>
  );
}

/** Shimmer skeleton shaped like list rows. */
function InboxSkeleton() {
  return (
    <div role="status" aria-label="Loading" aria-busy="true" className="space-y-2.5">
      {Array.from({ length: 5 }).map((_, i) => (
        <div key={i} className="surface-card rounded-xl bg-card p-3.5" style={{ opacity: 1 - i * 0.12 }}>
          <div className="flex items-center gap-3">
            <Shimmer className="size-9 rounded-full" />
            <div className="min-w-0 flex-1 space-y-2">
              <Shimmer className="h-3 w-1/3 rounded-full" />
              <Shimmer className="h-3 w-2/3 rounded-full" />
            </div>
            <Shimmer className="size-10 rounded-xl" />
          </div>
        </div>
      ))}
    </div>
  );
}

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
  const counts: Record<string, number> = {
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
        eyebrow={EYEBROW[lang]}
        title={t("inbox")}
        sub={t("autoPipelineSub")}
        action={
          <Button size="sm" className="press h-8 gap-1.5 text-[12.5px]" onClick={() => useNexora.getState().setCapture(true)}>
            <PenLine className="h-3.5 w-3.5" aria-hidden /> {t("quickCapture")}
          </Button>
        }
      />

      {/* Control bar: status tabs + capture quick actions */}
      <div className="mt-4 flex flex-wrap items-center gap-2">
        <StatusTabs value={filter} onChange={setFilter} counts={counts} />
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
          className="press h-8 gap-1.5 text-[12px]"
          disabled={!!uploading}
          onClick={() => docInputRef.current?.click()}
          aria-label={t("docUpload")}
        >
          {uploading === "doc" ? <InlineSpinner className="h-3.5 w-3.5" /> : <Upload className="h-3.5 w-3.5" aria-hidden />}
          <span className="hidden sm:inline">{uploading === "doc" ? t("uploading") : t("docUpload")}</span>
        </Button>
        <Button
          variant="outline"
          size="sm"
          className="press h-8 gap-1.5 text-[12px]"
          disabled={!!uploading}
          onClick={() => voiceInputRef.current?.click()}
          aria-label={t("voiceUpload")}
        >
          {uploading === "voice" ? <InlineSpinner className="h-3.5 w-3.5" /> : <AudioLines className="h-3.5 w-3.5" aria-hidden />}
          <span className="hidden sm:inline">{uploading === "voice" ? t("uploading") : t("voiceUpload")}</span>
        </Button>
      </div>

      <div className="mt-4">
        {error && <ErrorState message={error} onRetry={load} retryLabel={t("retry")} />}
        {loading && <InboxSkeleton />}
        {!loading && !error && visible.length === 0 && (
          <EmptyState
            icon={InboxEmptyGlyph}
            title={t("emptyTitle")}
            sub={t("integrationsSub")}
            action={
              <div className="flex gap-2">
                <Button size="sm" variant="outline" className="press" onClick={() => useNexora.getState().setCapture(true)}>{t("quickCapture")}</Button>
                <Button size="sm" variant="ghost" className="press" onClick={() => useNexora.getState().setView("settings")}>{t("integrations")}</Button>
              </div>
            }
          />
        )}
        {!loading && !error && visible.length > 0 && (
          <Stagger as="ul" className="space-y-2.5">
            {visible.map((item) => {
              const open = selected?.id === item.id;
              return (
                <StaggerItem as="li" key={item.id}>
                  <div
                    className={`group surface-card surface-card-hover relative rounded-xl bg-card transition-colors ${
                      open ? "bg-primary/[0.02] ring-1 ring-inset ring-primary/40" : ""
                    }`}
                  >
                    {/* Full-row hit target (single tab stop); quick actions sit above it */}
                    <button
                      onClick={() => { setSelected(item); setExtracted(null); }}
                      className="absolute inset-0 z-10 rounded-xl text-start focus-visible:z-20 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring/50"
                      aria-label={`${OPEN_CAPTURE_ARIA[lang]} ${item.senderName}`}
                    />
                    <div className="flex items-start gap-3 p-3.5">
                      <UserAvatar name={item.senderName} hue={hueFromString(item.senderName)} size={38} />
                      <div className="min-w-0 flex-1">
                        <div className="flex items-baseline gap-2">
                          <p className="truncate text-[13.5px] font-semibold tracking-tight">{item.senderName}</p>
                          {item.senderInfo && (
                            <span className="hidden truncate text-[11.5px] text-muted-foreground sm:block">{item.senderInfo}</span>
                          )}
                          <span className="ms-auto shrink-0 text-[11px] text-muted-foreground">
                            <RelativeTime date={item.receivedAt} lang={lang} />
                          </span>
                        </div>
                        {item.subject && <p className="mt-0.5 truncate text-[12.5px] font-medium">{item.subject}</p>}
                        <p className="mt-0.5 text-[12.5px] leading-relaxed text-muted-foreground line-clamp-2">{item.content}</p>
                        <div className="mt-2.5 flex flex-wrap items-center gap-1.5">
                          {item.status === "PROCESSING" ? (
                            <span className="inline-flex items-center gap-1 rounded-full border border-primary/25 bg-primary/10 px-2 py-0.5 text-[11px] font-medium text-primary">
                              <InlineSpinner className="h-3 w-3" /> {t("processing")}
                            </span>
                          ) : (
                            <StatusBadge status={item.status} />
                          )}
                          {item.contact && item.contact.name !== item.senderName && (
                            <Badge variant="outline" className="hidden text-[10.5px] sm:inline-flex">{item.contact.name}</Badge>
                          )}
                          <span className="ms-auto flex items-center gap-1 transition-opacity sm:opacity-0 sm:group-hover:opacity-100 sm:group-focus-within:opacity-100">
                            {item.status !== "PROCESSED" && item.status !== "ARCHIVED" && (
                              <button
                                onClick={() => setStatus(item, "PROCESSED")}
                                className="press relative z-20 inline-flex h-7 items-center gap-1 rounded-lg border border-border bg-card px-2 text-[11px] font-medium text-muted-foreground hover:bg-muted hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/50"
                                aria-label={t("markProcessed")}
                                title={t("markProcessed")}
                              >
                                <CheckCheck className="h-3 w-3" aria-hidden />
                              </button>
                            )}
                            {item.status !== "ARCHIVED" && (
                              <button
                                onClick={() => setStatus(item, "ARCHIVED")}
                                className="press relative z-20 inline-flex h-7 items-center gap-1 rounded-lg border border-border bg-card px-2 text-[11px] font-medium text-muted-foreground hover:bg-muted hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/50"
                                aria-label={t("archive")}
                                title={t("archive")}
                              >
                                <Archive className="h-3 w-3" aria-hidden />
                              </button>
                            )}
                          </span>
                        </div>
                      </div>
                      <ChannelTile channel={item.channel} />
                    </div>
                  </div>
                </StaggerItem>
              );
            })}
          </Stagger>
        )}
      </div>

      {/* Detail sheet */}
      <Sheet open={!!selected} onOpenChange={(open) => !open && setSelected(null)}>
        <SheetContent className="w-full overflow-y-auto p-0 nexora-scroll sm:max-w-lg" side={lang === "ar" ? "left" : "right"}>
          {selected && (
            <div className="p-5">
              <SheetHeader className="space-y-3 p-0">
                <div className="flex items-start gap-3">
                  <ChannelTile channel={selected.channel} />
                  <div className="min-w-0 flex-1">
                    <SheetTitle className="text-[16px] leading-snug tracking-display">{selected.senderName}</SheetTitle>
                    <SheetDescription className="mt-1 flex flex-wrap items-center gap-x-1.5 gap-y-0.5 text-[12px]">
                      <span>{CHANNEL_LABELS[selected.channel]?.[lang] ?? selected.channel}</span>
                      {selected.senderInfo && (
                        <>
                          <span aria-hidden className="text-muted-foreground/60">·</span>
                          <span>{selected.senderInfo}</span>
                        </>
                      )}
                      <span aria-hidden className="text-muted-foreground/60">·</span>
                      <span className="tnum">
                        {new Date(selected.receivedAt).toLocaleString(lang === "ar" ? "ar-SA" : "en-US", { calendar: "gregory", dateStyle: "medium", timeStyle: "short" })}
                      </span>
                    </SheetDescription>
                  </div>
                  {selected.status === "PROCESSING" ? (
                    <span className="inline-flex shrink-0 items-center gap-1 rounded-full border border-primary/25 bg-primary/10 px-2 py-0.5 text-[11px] font-medium text-primary">
                      <InlineSpinner className="h-3 w-3" /> {t("processing")}
                    </span>
                  ) : (
                    <StatusBadge status={selected.status} className="shrink-0" />
                  )}
                </div>
              </SheetHeader>

              <div className="mt-4 rounded-xl border border-border bg-muted/40 p-4">
                <p className="mb-2 text-[11px] font-medium uppercase tracking-[0.08em] text-muted-foreground">{t("originalContentPreserved")}</p>
                <p className="text-[13.5px] leading-relaxed whitespace-pre-wrap">{selected.content}</p>
                {selected.originalRef && (
                  <p className="mt-3 font-mono text-[11px] text-muted-foreground">{t("refShort")}: {selected.originalRef}</p>
                )}
              </div>

              {extracted && (
                <div className="mt-3 rounded-xl border border-[#8b5cf6]/30 bg-[#8b5cf6]/[0.06] p-4">
                  <div className="mb-2 flex items-center gap-2 flex-wrap">
                    <Bot className="h-4 w-4 text-[#6d3fc4] dark:text-[#b79df5]" aria-hidden />
                    <p className="text-[12.5px] font-medium">{t("extractWithAI")}</p>
                    <OriginBadge origin={extracted.origin} label={t("aiExtracted")} />
                    <Badge variant="outline" className="tnum ms-auto text-[10.5px]">{t("confidenceShort")} {extracted.confidence ?? "—"}%</Badge>
                  </div>
                  <pre className="max-h-48 overflow-y-auto whitespace-pre-wrap rounded-lg border border-border/60 bg-card/50 p-2.5 font-mono text-[11.5px] leading-relaxed nexora-scroll">
                    {(() => {
                      try {
                        return JSON.stringify(JSON.parse(extracted.content), null, 2);
                      } catch {
                        return extracted.content;
                      }
                    })()}
                  </pre>
                  <p className="mt-2 text-[11px] text-muted-foreground">{t("aiConfidenceNotVerification")}</p>
                </div>
              )}

              <div className="hairline mt-5" />
              <div className="mt-3 flex flex-wrap gap-2">
                <Button size="sm" variant="outline" className="press h-8 gap-1.5 text-[12px]" onClick={() => extract(selected)} disabled={extracting || selected.status === "PROCESSING"}>
                  <Bot className="h-3.5 w-3.5" aria-hidden /> {extracting ? t("loading") : t("rerunExtraction")}
                </Button>
                {selected.status !== "PROCESSED" && (
                  <Button variant="outline" size="sm" className="press h-8 text-[12px]" onClick={() => setStatus(selected, "PROCESSED")}>
                    <CheckCheck className="h-3.5 w-3.5" aria-hidden /> {t("markProcessed")}
                  </Button>
                )}
                <Button variant="ghost" size="sm" className="press h-8 text-[12px]" onClick={() => setStatus(selected, "ARCHIVED")}>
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
