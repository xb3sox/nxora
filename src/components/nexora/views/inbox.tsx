"use client";

import * as React from "react";
import { useNexora } from "@/lib/store";
import { makeT, type Lang } from "@/lib/i18n";
import { api, getSessionToken, type InboxRow, type EvidenceRow } from "@/lib/api-client";
import { cn } from "@/lib/utils";
import { Stagger, StaggerItem, Shimmer } from "../motion-primitives";
import {
  StatusBadge, ErrorState, EmptyState, OriginBadge, InlineSpinner, UserAvatar,
  ViewHeader, channelSpec, ChannelTile, relativeTime, hueFromString, statusLabels,
} from "../shared";
import { Button } from "@/components/ui/button";
import { Sheet, SheetContent, SheetHeader, SheetTitle, SheetDescription } from "@/components/ui/sheet";
import { Badge } from "@/components/ui/badge";
import { useToast } from "@/hooks/use-toast";
import {
  Archive, AudioLines, Bot, CheckCheck, FileText, Inbox as InboxIcon, ShieldCheck,
  ShieldX, Sparkles, Upload,
} from "lucide-react";

/* =====================================================================
   Inbox — the intelligent capture core.
   Capture anything → AI extracts a structured draft → a human reviews it
   and turns it into an opportunity. One number per status (the tabs),
   one channel identity per row (the tile), no debug JSON.
   ===================================================================== */

const DOC_ACCEPT = ".pdf,.docx,.txt,.md,.csv,.json,.rtf,.log,.vcf,.yml,.yaml,.xml,.html";
const AUDIO_ACCEPT = ".mp3,.wav,.m4a,.ogg,.flac,.webm";
const MAX_DOC_BYTES = 15 * 1024 * 1024;
const MAX_AUDIO_BYTES = 20 * 1024 * 1024;

const EMPTY_FILTER_TITLE: { en: string; ar: string } = { en: "Nothing under this filter", ar: "لا شيء تحت هذا التصنيف" };
const EMPTY_FILTER_SUB = (total: number): { en: string; ar: string } => ({
  en: `All ${total} ${total === 1 ? "capture is" : "captures are"} outside this filter.`,
  ar: `جميع الالتقاطات (${total}) خارج هذا التصنيف.`,
});

/* ---------- Structured extraction draft (shape produced by lib/extract.ts) ---------- */

interface ExtractionDraft {
  summary?: string | null;
  person?: { name?: string | null; company?: string | null; role?: string | null } | null;
  opportunity?: {
    title?: string | null;
    category?: string | null;
    budget?: number | null;
    currency?: string | null;
    location?: string | null;
    timeline?: string | null;
    requirements?: string | null;
    offer?: string | null;
  } | null;
  tasks?: Array<{ title?: string | null; priority?: string | null }> | null;
}

function parseDraft(evidence: EvidenceRow | null): ExtractionDraft | null {
  if (!evidence) return null;
  try {
    const parsed = JSON.parse(evidence.content) as ExtractionDraft;
    return parsed && typeof parsed === "object" ? parsed : null;
  } catch {
    return null;
  }
}

/** True when the draft carries at least one usable opportunity signal. */
function draftHasSignals(d: ExtractionDraft | null): boolean {
  return !!d?.opportunity && Object.values(d.opportunity).some((v) => v != null && v !== "");
}

/* ---------- View ---------- */

export function InboxView() {
  const { lang, user, focus, clearFocus } = useNexora();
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
      // Zero-manual-work sweep: NEW items are processed automatically; poll
      // briefly until they settle so the user sees the draft appear live.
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

  /** Load the existing extraction for an item when its sheet opens. */
  const openItem = React.useCallback(async (item: InboxRow) => {
    setSelected(item);
    setExtracted(null);
    try {
      const d = await api<{ evidence: EvidenceRow[] }>(`/api/evidence?subjectType=INBOX&subjectId=${item.id}`);
      const ai = d.evidence.find((e) => e.origin === "AI_EXTRACTED") ?? null;
      setExtracted(ai);
    } catch { /* best-effort — the re-run button remains */ }
  }, []);

  // Cross-view focus: Command Center (or search) can open THIS capture directly.
  React.useEffect(() => {
    if (!focus || focus.kind !== "inbox" || !items) return;
    const item = items.find((i) => i.id === focus.id);
    if (item) {
      void openItem(item);
      clearFocus();
    }
  }, [focus, items]);

  // "NEW" means "needs you": NEW + PROCESSING rows, and the tab count matches
  // the list exactly — one number, one meaning.
  const matchesFilter = (i: InboxRow, f: string) =>
    f === "ALL" ? true : f === "NEW" ? i.status === "NEW" || i.status === "PROCESSING" : i.status === f;
  const visible = (items ?? []).filter((i) => matchesFilter(i, filter));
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
    try {
      const d = await api<{ evidence: EvidenceRow | null; status?: string }>(`/api/inbox/${item.id}/extract`, { method: "POST" });
      if (d.evidence) {
        setExtracted(d.evidence);
        setItems((prev) => prev?.map((i) => (i.id === item.id ? { ...i, status: (d.status as InboxRow["status"]) || "PROCESSED" } : i)) ?? null);
        setSelected((s) => (s?.id === item.id ? { ...s, status: (d.status as InboxRow["status"]) || "PROCESSED" } : s));
      }
    } catch (e) {
      toast({ title: t("errorTitle"), description: e instanceof Error ? e.message : String(e), variant: "destructive" });
    } finally {
      setExtracting(false);
    }
  };

  /* ---------- Upload ingestion (documents / voice) ---------- */
  const ingestResponse = (d: { deduplicated?: boolean }, name: string) => {
    if (d.deduplicated) toast({ title: t("captureDeduped"), description: name });
    else toast({ title: t("captureIngested"), description: name });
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

  const filterTabs = (["ALL", "NEW", "PROCESSED", "ARCHIVED"] as const).map((f) => ({
    value: f as string,
    label: f === "ALL" ? t("all") : statusLabels[f][lang],
    count: counts[f],
  }));

  return (
    <div className="mx-auto w-full max-w-[1100px] p-4 md:p-6">
      <ViewHeader
        eyebrow={t("autoPipeline")}
        title={t("inbox")}
        sub={t("autoPipelineSub")}
        action={
          <div className="flex gap-2">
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
            {/* Primary capture actions keep their labels at every width. */}
            <Button
              variant="outline"
              size="sm"
              className="press h-8 gap-1.5 text-[12px]"
              disabled={!!uploading}
              onClick={() => docInputRef.current?.click()}
            >
              {uploading === "doc" ? <InlineSpinner className="h-3.5 w-3.5" /> : <Upload className="h-3.5 w-3.5" aria-hidden />}
              <span className="whitespace-nowrap">{uploading === "doc" ? t("uploading") : t("document")}</span>
            </Button>
            <Button
              variant="outline"
              size="sm"
              className="press h-8 gap-1.5 text-[12px]"
              disabled={!!uploading}
              onClick={() => voiceInputRef.current?.click()}
            >
              {uploading === "voice" ? <InlineSpinner className="h-3.5 w-3.5" /> : <AudioLines className="h-3.5 w-3.5" aria-hidden />}
              <span className="whitespace-nowrap">{uploading === "voice" ? t("uploading") : t("voice")}</span>
            </Button>
          </div>
        }
      />

      {/* Status tabs — the one counting layer (counts match the list exactly) */}
      <div className="mt-4 flex flex-wrap items-center gap-2">
        <SegmentedTabs value={filter} onChange={setFilter} options={filterTabs} lang={lang} />
      </div>

      <div className="mt-4">
        {error && <ErrorState message={error} onRetry={load} retryLabel={t("retry")} />}
        {loading && <InboxSkeleton />}
        {!loading && !error && visible.length === 0 && (items == null || items.length === 0) && (
          <EmptyState
            icon={InboxIcon}
            title={t("emptyTitle")}
            sub={t("integrationsSub")}
            action={
              <div className="flex gap-2">
                <Button size="sm" variant="outline" className="press" onClick={() => useNexora.getState().setCapture(true)}>{t("quickCapture")}</Button>
                <Button size="sm" variant="ghost" className="press" onClick={() => useNexora.getState().setView("channels")}>{t("integrations")}</Button>
              </div>
            }
          />
        )}
        {!loading && !error && visible.length === 0 && items != null && items.length > 0 && (
          <div className="animate-scale-in flex flex-col items-center rounded-xl border border-dashed border-border bg-card/60 px-6 py-10 text-center">
            <InboxIcon className="mb-3 h-6 w-6 text-muted-foreground" aria-hidden />
            <p className="text-[14px] font-medium">{EMPTY_FILTER_TITLE[lang]}</p>
            <p className="mt-1 text-[12.5px] leading-relaxed text-muted-foreground">{EMPTY_FILTER_SUB(items.length)[lang]}</p>
            <Button size="sm" variant="outline" className="press mt-4" onClick={() => setFilter("ALL")}>
              {t("all")}
            </Button>
          </div>
        )}
        {!loading && !error && visible.length > 0 && (
          <Stagger as="ul" className="space-y-2">
            {visible.map((item) => {
              const open = selected?.id === item.id;
              const spec = channelSpec(item.channel);
              return (
                <StaggerItem as="li" key={item.id}>
                  <div className={`group relative rounded-xl border border-border bg-card transition-colors hover:bg-accent/50 ${open ? "bg-primary/[0.02] ring-1 ring-inset ring-primary/40" : ""}`}>
                    <button
                      onClick={() => void openItem(item)}
                      className="absolute inset-0 z-10 rounded-xl text-start focus-visible:z-20 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring/50"
                      aria-label={`${lang === "ar" ? "فتح الالتقاط من" : "Open capture from"} ${item.senderName}`}
                    />
                    <div className="flex items-center gap-3 p-3.5">
                      <span className="relative shrink-0">
                        <UserAvatar name={item.senderName} hue={hueFromString(item.senderName)} size={36} />
                        {item.status === "NEW" && (
                          <span aria-hidden className="absolute -end-0.5 -top-0.5 size-2.5 rounded-full bg-primary ring-2 ring-card" />
                        )}
                      </span>
                      <div className="min-w-0 flex-1">
                        <div className="flex items-baseline gap-2">
                          <p className="truncate text-[13.5px] font-semibold tracking-tight">{item.senderName}</p>
                          <span className={cn("hidden shrink-0 text-[11px] font-medium sm:block", spec.text)}>{spec.label[lang]}</span>
                          <span className="ms-auto shrink-0 text-[11px] text-muted-foreground">
                            {relativeTime(item.receivedAt, lang)}
                          </span>
                        </div>
                        {item.subject && <p className="mt-0.5 truncate text-[12.5px] font-medium">{item.subject}</p>}
                        <p className={`mt-0.5 line-clamp-2 text-[12.5px] leading-relaxed ${item.status === "NEW" ? "text-foreground/80" : "text-muted-foreground"}`}>{item.content}</p>
                        <div className="mt-2 flex flex-wrap items-center gap-1.5">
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
                                className="press relative z-20 inline-flex h-8 items-center gap-1 rounded-lg border border-border bg-card px-2 text-[11px] font-medium text-muted-foreground hover:bg-muted hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/50"
                                aria-label={t("markProcessed")}
                                title={t("markProcessed")}
                              >
                                <CheckCheck className="h-3 w-3" aria-hidden />
                              </button>
                            )}
                            {item.status !== "ARCHIVED" && (
                              <button
                                onClick={() => setStatus(item, "ARCHIVED")}
                                className="press relative z-20 inline-flex h-8 items-center gap-1 rounded-lg border border-border bg-card px-2 text-[11px] font-medium text-muted-foreground hover:bg-muted hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/50"
                                aria-label={t("archive")}
                                title={t("archive")}
                              >
                                <Archive className="h-3 w-3" aria-hidden />
                              </button>
                            )}
                          </span>
                        </div>
                      </div>
                      <ChannelTile channel={item.channel} size={36} className="shrink-0" />
                    </div>
                  </div>
                </StaggerItem>
              );
            })}
          </Stagger>
        )}
      </div>

      {/* Detail sheet — original content + structured draft + actions */}
      <Sheet open={!!selected} onOpenChange={(open) => !open && setSelected(null)}>
        <SheetContent className="w-full overflow-y-auto p-0 nexora-scroll sm:max-w-lg" side={lang === "ar" ? "left" : "right"}>
          {selected && (
            <div className="p-5">
              <SheetHeader className="space-y-3 p-0">
                <div className="flex items-start gap-3">
                  <ChannelTile channel={selected.channel} size={40} />
                  <div className="min-w-0 flex-1">
                    <SheetTitle className="text-[17px] leading-snug tracking-tight">{selected.senderName}</SheetTitle>
                    <SheetDescription className="mt-1 flex flex-wrap items-center gap-x-1.5 gap-y-0.5 text-[12px]">
                      <span>{channelSpec(selected.channel).label[lang]}</span>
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

              <div className="mt-4 rounded-xl border border-border border-s-2 border-s-primary/30 bg-muted/40 p-4">
                <p className="mb-2 text-[11px] font-medium uppercase tracking-[0.08em] text-muted-foreground">{t("originalContentPreserved")}</p>
                <p className="whitespace-pre-wrap text-[13.5px] leading-relaxed">{selected.content}</p>
                {selected.originalRef && (
                  <p className="mt-3 font-mono text-[11px] text-muted-foreground">{t("refShort")}: {selected.originalRef}</p>
                )}
              </div>

              <DraftPanel
                evidence={extracted}
                lang={lang}
                extracting={extracting}
                onRerun={() => extract(selected)}
                onChanged={(e) => setExtracted(e)}
              />

              <div className="hairline mt-5" />
              <div className="mt-3 flex flex-wrap gap-2">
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

/* ---------- Status tabs (radiogroup semantics, counts that match the list) ---------- */

function SegmentedTabs({
  value,
  onChange,
  options,
  lang,
}: {
  value: string;
  onChange: (v: string) => void;
  options: Array<{ value: string; label: string; count: number }>;
  lang: Lang;
}) {
  const ariaLabel = lang === "ar" ? "تصفية حسب الحالة" : "Filter by status";
  return (
    <div
      role="radiogroup"
      aria-label={ariaLabel}
      className="inline-flex max-w-full items-center gap-1 overflow-x-auto rounded-xl border border-border bg-muted/50 p-1 nexora-scroll"
    >
      {options.map((opt) => {
        const active = value === opt.value;
        return (
          <button
            key={opt.value}
            type="button"
            role="radio"
            aria-checked={active}
            onClick={() => onChange(opt.value)}
            className={`relative flex h-7 shrink-0 items-center gap-1.5 rounded-lg px-3 text-[12.5px] font-medium transition-colors ${
              active ? "bg-card text-foreground ring-1 ring-border" : "text-muted-foreground hover:text-foreground"
            }`}
          >
            <span>{opt.label}</span>
            <span className={`tnum text-[11px] ${active ? "text-primary" : "text-muted-foreground/70"}`}>{opt.count}</span>
          </button>
        );
      })}
    </div>
  );
}

/* ---------- The structured draft — review, verify, then act ---------- */

function DraftPanel({
  evidence,
  lang,
  extracting,
  onRerun,
  onChanged,
}: {
  evidence: EvidenceRow | null;
  lang: Lang;
  extracting: boolean;
  onRerun: () => void;
  onChanged: (e: EvidenceRow | null) => void;
}) {
  const t = makeT(lang);
  const { toast } = useToast();
  const { startOpportunityDraft } = useNexora();
  const draft = parseDraft(evidence);
  const hasSignals = draftHasSignals(draft);

  const verify = async (status: "VERIFIED" | "DISPUTED") => {
    if (!evidence) return;
    try {
      const d = await api<{ evidence: EvidenceRow }>(`/api/evidence/${evidence.id}`, { method: "PATCH", json: { status } });
      onChanged(d.evidence);
      toast({ title: status === "VERIFIED" ? t("verified") : t("disputed") });
    } catch (e) {
      toast({ title: t("errorTitle"), description: e instanceof Error ? e.message : String(e), variant: "destructive" });
    }
  };

  const createFromDraft = () => {
    if (!draft?.opportunity) return;
    const o = draft.opportunity;
    startOpportunityDraft({
      title: o.title ?? undefined,
      category: o.category ?? undefined,
      budget: o.budget != null ? String(o.budget) : undefined,
      currency: o.currency ?? undefined,
      location: o.location ?? undefined,
      timeline: o.timeline ?? undefined,
      requirements: o.requirements ?? undefined,
      offer: o.offer ?? undefined,
      description: draft.summary ?? undefined,
    });
    toast({ title: t("inboxCreateFromDraft"), description: t("inboxDraftConsumed") });
  };

  if (extracting) {
    return (
      <div className="mt-3 rounded-xl border border-border bg-muted/40 p-4" role="status" aria-busy="true">
        <div className="flex items-center gap-2 text-[12.5px] font-medium">
          <InlineSpinner className="h-4 w-4" /> {t("processing")}
        </div>
        <Shimmer className="mt-3 h-4 w-2/3 rounded-full" />
        <Shimmer className="mt-2 h-4 w-1/2 rounded-full" />
      </div>
    );
  }

  if (!evidence || !draft) {
    return (
      <div className="mt-3 flex items-center justify-between gap-3 rounded-xl border border-dashed border-border p-4">
        <div className="min-w-0">
          <p className="flex items-center gap-1.5 text-[13px] font-medium">
            <Bot className="h-3.5 w-3.5 text-muted-foreground" aria-hidden /> {t("extractWithAI")}
          </p>
          <p className="mt-0.5 text-[12px] text-muted-foreground">{t("inboxDraftNoSignals")}</p>
        </div>
        <Button size="sm" variant="outline" className="press h-8 shrink-0 text-[12px]" onClick={onRerun}>
          <Sparkles className="h-3.5 w-3.5" aria-hidden /> {t("rerunExtraction")}
        </Button>
      </div>
    );
  }

  const o = draft.opportunity;
  const person = draft.person;
  return (
    <div className="mt-3 rounded-xl border border-primary/20 bg-primary/[0.03] p-4">
      {/* Draft header */}
      <div className="flex flex-wrap items-center gap-2">
        <Sparkles className="h-4 w-4 text-primary" aria-hidden />
        <p className="text-[13px] font-semibold">{t("inboxExtractedDraft")}</p>
        <OriginBadge origin={evidence.origin} label={t("aiExtracted")} />
        {evidence.confidence != null && (
          <Badge variant="outline" className="tnum ms-auto text-[10.5px]">{t("confidenceShort")} {evidence.confidence}%</Badge>
        )}
      </div>
      <p className="mt-1.5 text-[11.5px] leading-relaxed text-muted-foreground">{t("inboxDraftSub")}</p>

      {/* Summary */}
      {draft.summary && (
        <div className="mt-3 rounded-lg bg-card/70 p-3">
          <p className="mb-1 text-[11px] font-medium uppercase tracking-[0.08em] text-muted-foreground">{t("inboxDraftSummary")}</p>
          <p className="text-[13px] leading-relaxed">{draft.summary}</p>
        </div>
      )}

      {/* Person */}
      {person && (person.name || person.company || person.role) && (
        <div className="mt-2 rounded-lg bg-card/70 p-3">
          <p className="mb-1 text-[11px] font-medium uppercase tracking-[0.08em] text-muted-foreground">{t("inboxDraftPerson")}</p>
          <p className="text-[13px] leading-relaxed">
            {person.name}
            {person.role && <span className="text-muted-foreground"> — {person.role}</span>}
            {person.company && <span className="text-muted-foreground"> · {person.company}</span>}
          </p>
        </div>
      )}

      {/* Opportunity signals */}
      {hasSignals && o && (
        <div className="mt-2 rounded-lg bg-card/70 p-3">
          <p className="mb-2 text-[11px] font-medium uppercase tracking-[0.08em] text-muted-foreground">{t("inboxDraftOpportunity")}</p>
          <div className="grid grid-cols-2 gap-x-4 gap-y-1.5 text-[12.5px]">
            {o.title && <p className="col-span-2 font-medium">{o.title}</p>}
            {o.category && <p><span className="text-muted-foreground">{t("category")}: </span>{o.category}</p>}
            {o.budget != null && (
              <p className="tnum"><span className="text-muted-foreground">{t("budget")}: </span>{o.currency ?? "SAR"} {o.budget.toLocaleString(lang === "ar" ? "ar-SA" : "en-US")}</p>
            )}
            {o.location && <p><span className="text-muted-foreground">{t("location")}: </span>{o.location}</p>}
            {o.timeline && <p><span className="text-muted-foreground">{t("timeline")}: </span>{o.timeline}</p>}
          </div>
          {o.requirements && <p className="mt-2 text-[12px] leading-relaxed text-muted-foreground"><span className="font-medium text-foreground">{t("requirements")}: </span>{o.requirements}</p>}
          {o.offer && <p className="mt-1 text-[12px] leading-relaxed text-muted-foreground"><span className="font-medium text-foreground">{t("offer")}: </span>{o.offer}</p>}
        </div>
      )}

      {/* Suggested follow-ups */}
      {draft.tasks && draft.tasks.length > 0 && (
        <div className="mt-2 rounded-lg bg-card/70 p-3">
          <p className="mb-1.5 text-[11px] font-medium uppercase tracking-[0.08em] text-muted-foreground">{t("inboxDraftTasks")}</p>
          <ul className="space-y-1">
            {draft.tasks.map((tk, i) => (
              <li key={i} className="flex items-center gap-2 text-[12.5px]">
                <span aria-hidden className="size-1.5 shrink-0 rounded-full bg-primary/60" />
                {tk.title}
              </li>
            ))}
          </ul>
        </div>
      )}

      {/* Verification + act */}
      <div className="mt-3 flex flex-wrap items-center gap-2">
        <Button size="sm" className="press h-8 gap-1.5 text-[12px]" onClick={createFromDraft} disabled={!hasSignals}>
          <FileText className="h-3.5 w-3.5" aria-hidden /> {t("inboxCreateFromDraft")}
        </Button>
        {evidence.status !== "VERIFIED" && (
          <Button size="sm" variant="outline" className="press h-8 gap-1.5 text-[12px]" onClick={() => verify("VERIFIED")}>
            <ShieldCheck className="h-3.5 w-3.5" aria-hidden /> {t("markVerified")}
          </Button>
        )}
        {evidence.status !== "DISPUTED" && (
          <Button size="sm" variant="ghost" className="press h-8 gap-1.5 text-[12px]" onClick={() => verify("DISPUTED")}>
            <ShieldX className="h-3.5 w-3.5" aria-hidden /> {t("markDisputed")}
          </Button>
        )}
        <Button size="sm" variant="ghost" className="press ms-auto h-8 text-[12px]" onClick={onRerun}>
          <Bot className="h-3.5 w-3.5" aria-hidden /> {t("rerunExtraction")}
        </Button>
      </div>
      <p className="mt-2 text-[11px] leading-relaxed text-muted-foreground">{t("aiConfidenceNotVerification")}</p>
    </div>
  );
}

/* ---------- Skeleton ---------- */

function InboxSkeleton() {
  return (
    <div role="status" aria-label="Loading" aria-busy="true" className="space-y-2.5">
      {Array.from({ length: 5 }).map((_, i) => (
        <div key={i} className="rounded-xl bg-card p-3.5" style={{ opacity: 1 - i * 0.12 }}>
          <div className="flex items-center gap-3">
            <Shimmer className="size-9 rounded-full" />
            <div className="min-w-0 flex-1 space-y-2">
              <Shimmer className="h-3 w-1/3 rounded-full" />
              <Shimmer className="h-3 w-2/3 rounded-full" />
            </div>
            <Shimmer className="size-9 rounded-xl" />
          </div>
        </div>
      ))}
    </div>
  );
}
