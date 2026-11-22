"use client";

import * as React from "react";
import { useNexora } from "@/lib/store";
import { makeT, localDigits, biText, timelineLabel, placeListLabel, serverMessage, type Lang } from "@/lib/i18n";
import { categoryLabel } from "@/lib/matching-i18n";
import { api, fetchWithSession, getSessionToken, type InboxRow, type EvidenceRow } from "@/lib/api-client";
import { useResourceRefresh } from "@/lib/use-refresh-stream";
import { cn } from "@/lib/utils";
import { Stagger, StaggerItem, Shimmer } from "../motion-primitives";
import {
  PageContainer, StatusBadge, ErrorState, EmptyState, InlineSpinner, UserAvatar,
  ViewHeader, Segmented, LoadingRows, Eyebrow, channelSpec, ChannelTile, relativeTime, hueFromString, statusLabels,
  LoadMore,
} from "../shared";
import { formatMoney } from "@/lib/money";
import { Button } from "@/components/ui/button";
import { Sheet, SheetContent, SheetHeader, SheetTitle, SheetDescription } from "@/components/ui/sheet";
import { Badge } from "@/components/ui/badge";
import { useToast } from "@/hooks/use-toast";
import {
  Archive, AudioLines, Bot, CheckCheck, Download, FileText, Inbox as InboxIcon, RotateCcw, Search, ShieldCheck,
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
/** Count of captures excluded by the active filter — Arabic-Indic digits in AR. */
function emptyFilterSub(total: number, lang: Lang): string {
  if (lang === "ar") return `جميع الالتقاطات (${localDigits("ar", total)}) خارج هذا التصنيف.`;
  return `All ${total} ${total === 1 ? "capture is" : "captures are"} outside this filter.`;
}
/** Localized percent — Arabic-Indic digits with the Arabic percent sign (deal-room pattern). */
function pct(lang: Lang, n: number): string {
  return `${localDigits(lang, n)}${lang === "ar" ? "٪" : "%"}`;
}

/** Human file size for the stored-original row — Arabic-Indic digits and
 * Arabic unit abbreviations in AR (same convention as the size-limit hints). */
function humanFileSize(lang: Lang, bytes: number | null | undefined): string {
  if (bytes == null || !Number.isFinite(bytes) || bytes < 0) return "";
  const t = makeT(lang);
  if (bytes < 1024) return `${localDigits(lang, bytes)} ${t("unitBytes")}`;
  if (bytes < 1024 * 1024) return `${localDigits(lang, Math.ceil(bytes / 1024))} ${t("unitKb")}`;
  return `${localDigits(lang, Math.ceil(bytes / (1024 * 1024)))} ${t("unitMb")}`;
}

/** GET /api/inbox response (cursor pagination, register #9). */
interface InboxPage {
  items: InboxRow[];
  pending: number;
  /** Whole-inbox status counts — exact regardless of the loaded window. */
  counts: Record<string, number>;
  nextCursor: string | null;
}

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

/** Normalized comparison form — whitespace-folded, case/diacritic-insensitive
 *  enough for a containment check (Arabic tashkeel stripped, both cases). */
function normText(s: string): string {
  return s
    .replace(/[\u064B-\u065F\u0670]/g, "")
    .replace(/\s+/g, " ")
    .trim()
    .toLowerCase();
}

/** True when the AI summary just restates the original capture — showing it
 *  again ("Summary" box above the identical "Original content" box) doubles
 *  the reading with zero signal. The structured fields stay; only the prose
 *  echo is dropped. Verified against live data: short notes produce
 *  summaries that are near-prefixes of the content. */
function summaryDuplicatesContent(summary: string | null | undefined, content: string | null | undefined): boolean {
  const s = normText(summary ?? "");
  const c = normText(content ?? "");
  if (!s || !c) return false;
  // Containment either way (the summary may compress the head of the note).
  return c.includes(s) || s.includes(c);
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
  /** Whole-inbox status counts from the server — tabs stay exact under pagination. */
  const [counts, setCounts] = React.useState<Record<string, number> | null>(null);
  const [nextCursor, setNextCursor] = React.useState<string | null>(null);
  const [loadingMore, setLoadingMore] = React.useState(false);
  const [selected, setSelected] = React.useState<InboxRow | null>(null);
  const [extracting, setExtracting] = React.useState(false);
  const [extracted, setExtracted] = React.useState<EvidenceRow | null>(null);
  const [uploading, setUploading] = React.useState<"doc" | "voice" | null>(null);
  /** Stored-original download in flight (D42) — one row, one spinner. */
  const [downloading, setDownloading] = React.useState(false);
  const docInputRef = React.useRef<HTMLInputElement>(null);
  const voiceInputRef = React.useRef<HTMLInputElement>(null);
  const sweepRef = React.useRef(false);

  // Cursor pagination (register #9): the filter is a SERVER query — the page
  // window already matches it; `silent` refreshes (SSE, focus, interval)
  // never blank the list the user is reading.
  const load = React.useCallback(async (silent = false) => {
    if (!silent) setLoading(true);
    setError(null);
    try {
      const d = await api<InboxPage>(`/api/inbox${filter === "ALL" ? "" : `?status=${filter}`}`);
      setItems(d.items);
      setCounts(d.counts);
      setNextCursor(d.nextCursor);
      setLoading(false);
      // Zero-manual-work sweep: NEW items are processed automatically. The
      // refresh stream (D34) pushes each status transition — NEW → PROCESSING
      // → PROCESSED — so the draft appearing live needs no local poll; the
      // sweep guard just prevents re-kicking the processor on every refetch.
      if (d.pending > 0 && !sweepRef.current) {
        sweepRef.current = true;
        try { await api("/api/inbox/process", { method: "POST" }); } catch { /* best-effort */ }
      } else if (d.pending === 0) {
        sweepRef.current = false;
      }
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
      setLoading(false);
    }
  }, [filter]);

  /** Append the next window of the active filter (keyset cursor). */
  const loadMore = React.useCallback(async () => {
    if (!nextCursor || loadingMore) return;
    setLoadingMore(true);
    try {
      const params = new URLSearchParams({ cursor: nextCursor });
      if (filter !== "ALL") params.set("status", filter);
      const d = await api<InboxPage>(`/api/inbox?${params.toString()}`);
      setItems((prev) => [...(prev ?? []), ...d.items]);
      setCounts(d.counts);
      setNextCursor(d.nextCursor);
    } catch (e) {
      toast({ title: t("errorTitle"), description: e instanceof Error ? e.message : String(e), variant: "destructive" });
    } finally {
      setLoadingMore(false);
    }
  }, [nextCursor, loadingMore, filter, t, toast]);

  // Server events (inbox transitions, new captures) + legacy local wildcards
  // both land here; the 2-min safety poll covers a degraded/dead stream.
  useResourceRefresh(["inbox", "notifications"], () => void load(true));

  React.useEffect(() => {
    // Filter changes reload through here. The skeleton flip + fetch hop to a
    // microtask so no setState runs in the effect body (react-hooks v7
    // set-state-in-effect) — same tick, before paint, so a tab switch still
    // swaps straight to skeletons.
    queueMicrotask(() => void load());
    const timer = setInterval(() => void load(true), 120_000);
    return () => clearInterval(timer);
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
  // Under pagination the focus target may sit outside the loaded window —
  // widen to ALL once, then give up gracefully (never a stuck focus).
  React.useEffect(() => {
    if (!focus || focus.kind !== "inbox" || items == null) return;
    const item = items.find((i) => i.id === focus.id);
    // The setState legs (open the item, or widen the filter for a second
    // look) hop to a microtask so nothing runs synchronously in the effect
    // body (react-hooks v7 set-state-in-effect) — same tick, before paint.
    // clearFocus() is a store mutation, not setState, and stays in place.
    if (item) {
      queueMicrotask(() => void openItem(item));
      clearFocus();
    } else if (filter !== "ALL") {
      queueMicrotask(() => setFilter("ALL"));
    } else {
      clearFocus();
    }
  }, [focus, items, filter, openItem, clearFocus]);

  // "NEW" means "needs you": NEW + PROCESSING rows, and the tab count matches
  // the list exactly — one number, one meaning. Server counts are the truth
  // (whole inbox); the client-side pass is a belt-and-braces filter so a row
  // never renders under the wrong tab between refreshes.
  const matchesFilter = (i: InboxRow, f: string) =>
    f === "ALL" ? true : f === "NEW" ? i.status === "NEW" || i.status === "PROCESSING" : i.status === f;
  const visible = (items ?? []).filter((i) => matchesFilter(i, filter));
  const totalInbox = counts?.ALL ?? items?.length ?? 0;
  const countsEffective: Record<string, number> = counts ?? {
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

  /* ---------- Stored original download (D42 int-file-storage) ---------- */
  /** Fetch the stored original via the session-authenticated file route and
   * hand it to the browser as a named download. Goes through fetch (not a
   * plain anchor) so embedded contexts that block cookies still authenticate
   * via the x-nexora-session header — same transport contract as api(). */
  const downloadFile = async (item: InboxRow) => {
    if (!item.fileName || downloading) return;
    setDownloading(true);
    try {
      const token = getSessionToken();
      const res = await fetch(`/api/inbox/${item.id}/file`, {
        credentials: "include",
        headers: token ? { "x-nexora-session": token } : undefined,
      });
      if (!res.ok) {
        if (res.status === 401) {
          window.dispatchEvent(new CustomEvent("nexora:unauthorized"));
          throw new Error(serverMessage("Authentication required", lang));
        }
        throw new Error(serverMessage(`Request failed (${res.status})`, lang));
      }
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = item.fileName;
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);
    } catch (e) {
      toast({ title: t("fileDownloadFailed"), description: e instanceof Error ? e.message : String(e), variant: "destructive" });
    } finally {
      setDownloading(false);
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
      // fetchWithSession = api()'s transport for multipart bodies: session
      // header fallback + the D45 CSRF token on this cookie-authed POST.
      const res = await fetchWithSession("/api/inbox/document", {
        method: "POST",
        body: form,
      });
      const d = await res.json().catch(() => ({}));
      if (!res.ok) {
        // Same contract as api(): a 401 means the session died — route back to
        // the sign-in gate instead of a dead-end toast. Error strings are
        // English (API contract) — AR users see them localized via serverMessage
        // (exact table + dynamic document-error prefixes), same as ai.tsx.
        if (res.status === 401) {
          window.dispatchEvent(new CustomEvent("nexora:unauthorized"));
          throw new Error(serverMessage(String(d.error || "Authentication required"), lang));
        }
        throw new Error(serverMessage(String(d.error || `Request failed (${res.status})`), lang));
      }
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
        json: { audioBase64, senderName: user?.name, originalRef: `voicefile:${file.name}:${file.size}`, fileName: file.name, mimeType: file.type || undefined },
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
    // Counts carry weight — render them only when there is something to count.
    // NEW is the exception: it is the "needs you" tab, so its count shows even
    // at zero — an absent count would read as "unknown", not "none".
    count: f === "NEW" ? countsEffective.NEW : countsEffective[f] > 0 ? countsEffective[f] : undefined,
  }));

  return (
    <PageContainer>
      <ViewHeader title={t("inbox")} />

      {/* Toolbar — the standard row: status tabs at the inline start (the one
          counting layer, counts match the list exactly), capture uploads at the
          inline end. */}
      <div className="mt-4 flex flex-wrap items-center justify-between gap-3">
        <Segmented
          value={filter}
          onChange={setFilter}
          options={filterTabs}
          ariaLabel={lang === "ar" ? "تصفية حسب الحالة" : "Filter by status"}
        />
        <div className="ms-auto flex flex-wrap items-center gap-2">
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
            className="press h-9 gap-1.5 text-[12.5px] sm:h-8 sm:text-[12px]"
            disabled={!!uploading}
            onClick={() => docInputRef.current?.click()}
          >
            {uploading === "doc" ? <InlineSpinner className="h-3.5 w-3.5" /> : <Upload className="h-3.5 w-3.5" aria-hidden />}
            <span className="whitespace-nowrap">{uploading === "doc" ? t("uploading") : t("document")}</span>
          </Button>
          <Button
            variant="outline"
            size="sm"
            className="press h-9 gap-1.5 text-[12.5px] sm:h-8 sm:text-[12px]"
            disabled={!!uploading}
            onClick={() => voiceInputRef.current?.click()}
          >
            {uploading === "voice" ? <InlineSpinner className="h-3.5 w-3.5" /> : <AudioLines className="h-3.5 w-3.5" aria-hidden />}
            <span className="whitespace-nowrap">{uploading === "voice" ? t("uploading") : t("voice")}</span>
          </Button>
        </div>
      </div>

      <div className="mt-6">
        {error && <ErrorState message={error} onRetry={load} retryLabel={t("retry")} />}
        {loading && <LoadingRows rows={5} />}
        {!loading && !error && visible.length === 0 && totalInbox === 0 && (
          <EmptyState
            icon={InboxIcon}
            title={t("emptyTitle")}
            sub={t("inboxZeroHint")}
            action={
              <div className="flex gap-2">
                <Button size="sm" variant="outline" className="press" onClick={() => useNexora.getState().setCapture(true)}>{t("quickCapture")}</Button>
                <Button size="sm" variant="ghost" className="press" onClick={() => useNexora.getState().setView("channels")}>{t("integrations")}</Button>
              </div>
            }
          />
        )}
        {!loading && !error && visible.length === 0 && totalInbox > 0 && (
          <EmptyState
            icon={Search}
            title={EMPTY_FILTER_TITLE[lang]}
            sub={emptyFilterSub(totalInbox, lang)}
            action={
              <Button size="sm" variant="outline" className="press" onClick={() => setFilter("ALL")}>
                {t("all")}
              </Button>
            }
          />
        )}
        {!loading && !error && visible.length > 0 && (
          <Stagger as="ul" className="space-y-2">
            {visible.map((item) => {
              const open = selected?.id === item.id;
              const spec = channelSpec(item.channel);
              // Optional person mention folds into the preview line — never a
              // standalone chip, so the row anatomy never shifts.
              const mention = item.contact && (biText(lang, item.contact.name, item.contact.nameAr) ?? item.contact.name) !== (biText(lang, item.senderName, item.senderNameAr) ?? item.senderName)
                ? biText(lang, item.contact.name, item.contact.nameAr) ?? item.contact.name
                : null;
              return (
                <StaggerItem as="li" key={item.id}>
                  {/* UNIFORM row anatomy — ChannelTile | two text lines |
                      StatusBadge at the inline end. Subject and linked-contact
                      mentions fold into the preview, status is always the one
                      badge, timestamps always relative. */}
                  <button
                    onClick={() => void openItem(item)}
                    aria-label={`${lang === "ar" ? "فتح الالتقاط من" : "Open capture from"} ${biText(lang, item.senderName, item.senderNameAr) ?? item.senderName} ${lang === "ar" ? "عبر" : "via"} ${spec.label[lang]}`}
                    className={cn(
                      "press group flex w-full items-center gap-3 rounded-xl border border-border bg-card p-3.5 text-start transition-colors hover:bg-accent/50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/50",
                      open && "bg-accent/50 ring-1 ring-inset ring-border"
                    )}
                  >
                    <ChannelTile channel={item.channel} size={34} className="shrink-0" />
                    <div className="min-w-0 flex-1">
                      <div className="flex items-baseline gap-2">
                        <p dir="auto" className="min-w-0 truncate text-[13.5px] font-medium tracking-tight">{biText(lang, item.senderName, item.senderNameAr) ?? ""}</p>
                        {/* Verified-draft tick rides the name line — the right
                            rail is ALWAYS exactly one badge, so rows align. */}
                        {item.verified && (
                          <span
                            className="inline-flex shrink-0 translate-y-px items-center text-emerald-600 dark:text-emerald-400"
                            title={t("draftVerified")}
                          >
                            <ShieldCheck className="size-3" aria-hidden />
                            <span className="sr-only">{t("draftVerified")}</span>
                          </span>
                        )}
                        <span className={cn("hidden shrink-0 text-[11px] font-medium sm:inline", spec.text)}>{spec.label[lang]}</span>
                        <span className="tnum ms-auto shrink-0 text-[11px] text-muted-foreground">
                          {relativeTime(item.receivedAt, lang)}
                        </span>
                      </div>
                      <p dir="auto" className={cn(
                        "mt-1 line-clamp-2 text-start text-[12.5px] leading-relaxed",
                        item.status === "NEW" ? "text-foreground/80" : "text-muted-foreground"
                      )}>
                        {item.subject && <span dir="auto" className="font-medium">{biText(lang, item.subject, item.subjectAr) ?? ""}</span>}
                        {item.subject && item.content && <span className="text-muted-foreground">{" —\u00A0"}</span>}
                        {biText(lang, item.content, item.contentAr) ?? ""}
                        {mention && <span dir="auto" className="text-muted-foreground">{" ·\u00A0"}{mention}</span>}
                      </p>
                    </div>
                    <span className="flex shrink-0 items-center">
                      <StatusBadge status={item.status} />
                    </span>
                  </button>
                </StaggerItem>
              );
            })}
          </Stagger>
        )}
        {/* Cursor pagination (register #9) — only while a next window exists.
            Per-filter total comes from the server counts, so the caption stays
            honest even when the ALL window is only partially loaded. */}
        {!loading && !error && nextCursor && visible.length > 0 && (
          <LoadMore
            className="mt-3"
            onClick={() => void loadMore()}
            loading={loadingMore}
            label={t("loadMore")}
            loaded={visible.length}
            total={filter === "ALL" ? countsEffective.ALL : countsEffective[filter]}
          />
        )}
      </div>

      {/* Detail sheet — original content + structured draft + actions */}
      <Sheet open={!!selected} onOpenChange={(open) => !open && setSelected(null)}>
        <SheetContent className="w-full overflow-y-auto p-0 nexora-scroll sm:max-w-lg" side={lang === "ar" ? "left" : "right"}>
          {selected && (
            <div className="p-5">
              <SheetHeader className="space-y-3 p-0">
                <div className="flex items-start gap-3">
                  <UserAvatar name={biText(lang, selected.senderName, selected.senderNameAr) ?? selected.senderName} hue={hueFromString(selected.senderName)} size={40} />
                  <div className="min-w-0 flex-1">
                    <SheetTitle dir="auto" className="text-[17px] leading-snug tracking-tight">{biText(lang, selected.senderName, selected.senderNameAr) ?? ""}</SheetTitle>
                    <SheetDescription className="mt-1 flex flex-wrap items-center gap-x-1.5 gap-y-0.5 text-[12px]">
                      <span className="inline-flex items-center gap-1">
                        <ChannelTile channel={selected.channel} size={20} />
                        {channelSpec(selected.channel).label[lang]}
                      </span>
                      {selected.senderInfo && (
                        <>
                          <span aria-hidden className="text-muted-foreground">·</span>
                          <span dir="auto">{selected.senderInfo}</span>
                        </>
                      )}
                      <span aria-hidden className="text-muted-foreground">·</span>
                      <span className="tnum">
                        {new Date(selected.receivedAt).toLocaleString(lang === "ar" ? "ar-SA" : "en-US", { calendar: "gregory", dateStyle: "medium", timeStyle: "short" })}
                      </span>
                    </SheetDescription>
                  </div>
                  <StatusBadge status={selected.status} className="shrink-0" />
                </div>
              </SheetHeader>

              <div className="mt-4 rounded-xl border border-border bg-muted/40 p-4">
                <Eyebrow className="mb-2">{t("originalContentPreserved")}</Eyebrow>
                <p dir="auto" className="whitespace-pre-wrap text-[13.5px] leading-relaxed">{biText(lang, selected.content, selected.contentAr) ?? ""}</p>
                {selected.originalRef && (
                  <p className="mt-3 font-mono text-[11px] text-muted-foreground">
                    {t("refShort")}: <span dir="ltr" className="break-all">{selected.originalRef}</span>
                  </p>
                )}
                {/* Stored original (D42) — ONE quiet row inside the original-content
                    card, not a separate card: icon + truncated name + human size.
                    44px touch target; dir-safe (dir="auto" name, ms-auto size). */}
                {selected.fileName && (
                  <button
                    type="button"
                    onClick={() => void downloadFile(selected)}
                    disabled={downloading}
                    className="press -mx-2 mt-2 flex min-h-11 items-center gap-2 rounded-lg px-2 text-start transition-colors hover:bg-accent/60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/50 disabled:opacity-60"
                  >
                    {downloading ? (
                      <InlineSpinner className="h-3.5 w-3.5 shrink-0" />
                    ) : (
                      <Download className="h-3.5 w-3.5 shrink-0 text-muted-foreground" aria-hidden />
                    )}
                    <span className="sr-only">{t("downloadOriginalFile")}: </span>
                    <span dir="auto" className="min-w-0 truncate text-[12.5px] font-medium">{selected.fileName}</span>
                    {selected.fileSizeBytes != null && humanFileSize(lang, selected.fileSizeBytes) && (
                      <span className="tnum ms-auto shrink-0 text-[11px] text-muted-foreground">
                        {humanFileSize(lang, selected.fileSizeBytes)}
                      </span>
                    )}
                  </button>
                )}
              </div>

              <DraftPanel
                evidence={extracted}
                lang={lang}
                extracting={extracting}
                onRerun={() => extract(selected)}
                onChanged={(e) => setExtracted(e)}
                originalContent={biText(lang, selected.content, selected.contentAr) ?? selected.content}
                onVerified={(verified) => {
                  // Keep the row's honest verified flag in sync with the evidence verdict.
                  setItems((prev) => prev?.map((i) => (i.id === selected.id ? { ...i, verified } : i)) ?? null);
                  setSelected((s) => (s?.id === selected.id ? { ...s, verified } : s));
                }}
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
    </PageContainer>
  );
}

/* ---------- The structured draft — review, verify, then act ---------- */

function DraftPanel({
  evidence,
  lang,
  extracting,
  onRerun,
  onChanged,
  onVerified,
  originalContent,
}: {
  evidence: EvidenceRow | null;
  lang: Lang;
  extracting: boolean;
  onRerun: () => void;
  onChanged: (e: EvidenceRow | null) => void;
  /** Reports the human verdict so the row's verified flag stays honest. */
  onVerified: (verified: boolean) => void;
  /** The capture's own text — powers the summary-echo guard. */
  originalContent: string | null | undefined;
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
      onVerified(status === "VERIFIED");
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
      // Carry the extracted person — the form links or hints, never guesses.
      personName: draft.person?.name ?? undefined,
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
        <Button size="sm" variant="outline" className="press h-9 shrink-0 text-[12.5px] sm:h-8 sm:text-[12px]" onClick={onRerun}>
          <Sparkles className="h-3.5 w-3.5" aria-hidden /> {t("rerunExtraction")}
        </Button>
      </div>
    );
  }

  const o = draft.opportunity;
  const person = draft.person;
  // Summary-echo guard: hide the prose summary when it merely restates the
  // capture the user just read above ("Original content" card).
  const showSummary = !!draft.summary && !summaryDuplicatesContent(draft.summary, originalContent);
  return (
    <div className="mt-3 rounded-xl border border-border bg-card p-4">
      {/* Draft header — Sparkles + title already say "AI"; the verdict +
          confidence are the two numbers that matter. Re-run lives here (an
          icon affordance on what it re-runs) instead of competing with the
          three decision actions below. */}
      <div className="flex flex-wrap items-center gap-2">
        <Sparkles className="h-4 w-4 shrink-0 text-primary" aria-hidden />
        <p className="text-[13px] font-semibold">{t("inboxExtractedDraft")}</p>
        {/* The verification verdict, visible — no silent state changes. */}
        <StatusBadge status={evidence.status} className="shrink-0" />
        <span className="ms-auto flex shrink-0 items-center gap-2">
          {evidence.confidence != null && (
            <Badge variant="outline" className="tnum text-[11px]">{t("confidenceShort")} {pct(lang, evidence.confidence)}</Badge>
          )}
          <Button
            variant="ghost"
            size="sm"
            className="press h-8 w-8 shrink-0 gap-1.5 p-0"
            onClick={onRerun}
            aria-label={t("rerunExtraction")}
            title={t("rerunExtraction")}
          >
            <RotateCcw className="h-3.5 w-3.5" aria-hidden />
          </Button>
        </span>
      </div>

      {/* Sections separated by hairlines — same recipe as the opportunity
          detail sheet. No muted box-in-box stacking: one card, one rhythm. */}
      {showSummary && (
        <div className="mt-3">
          <Eyebrow className="mb-1">{t("inboxDraftSummary")}</Eyebrow>
          <p dir="auto" className="text-[13px] leading-relaxed">{draft.summary}</p>
        </div>
      )}

      {person && (person.name || person.company || person.role) && (
        <div className={cn(showSummary && "mt-3")}>
          <Eyebrow className="mb-1">{t("inboxDraftPerson")}</Eyebrow>
          <p dir="auto" className="text-[13px] leading-relaxed">
            {person.name}
            {person.role && <span className="text-muted-foreground"> — {person.role}</span>}
            {person.company && <span className="text-muted-foreground"> · {person.company}</span>}
          </p>
        </div>
      )}

      {/* Opportunity signals */}
      {hasSignals && o && (
        <div className="mt-3">
          <Eyebrow className="mb-2">{t("inboxDraftOpportunity")}</Eyebrow>
          <div className="grid grid-cols-2 gap-x-4 gap-y-1.5 text-[12.5px]">
            {o.title && <p dir="auto" className="col-span-2 font-medium">{o.title}</p>}
            {o.category && <p><span className="text-muted-foreground">{t("category")}: </span>{categoryLabel(o.category, lang)}</p>}
            {o.budget != null && (
              <p className="tnum"><span className="text-muted-foreground">{t("budget")}: </span>{formatMoney(Math.round(o.budget * 100), o.currency ?? "SAR", lang === "ar" ? "ar" : "en")}</p>
            )}
            {o.location && <p dir="auto"><span className="text-muted-foreground">{t("location")}: </span>{placeListLabel(o.location, lang)}</p>}
            {o.timeline && <p dir="auto"><span className="text-muted-foreground">{t("timeline")}: </span>{timelineLabel(o.timeline, lang)}</p>}
          </div>
          {o.requirements && <p dir="auto" className="mt-2 text-[12px] leading-relaxed text-muted-foreground"><span className="font-medium text-foreground">{t("requirements")}: </span>{o.requirements}</p>}
          {o.offer && <p dir="auto" className="mt-1 text-[12px] leading-relaxed text-muted-foreground"><span className="font-medium text-foreground">{t("offer")}: </span>{o.offer}</p>}
        </div>
      )}

      {/* Suggested follow-ups */}
      {draft.tasks && draft.tasks.length > 0 && (
        <div className="mt-3">
          <Eyebrow className="mb-1.5">{t("inboxDraftTasks")}</Eyebrow>
          <ul className="space-y-1">
            {draft.tasks.map((tk, i) => (
              <li key={i} dir="auto" className="flex items-center gap-2 text-[12.5px]">
                <span aria-hidden className="size-1.5 shrink-0 rounded-full bg-primary/60" />
                {tk.title}
              </li>
            ))}
          </ul>
        </div>
      )}

      {((showSummary || person) || hasSignals || (draft.tasks?.length ?? 0) > 0) && <div className="hairline mt-3.5" />}

      {/* Decision row — three actions, one hierarchy: create (primary),
          verify, dispute. Re-run moved to the card header. */}
      <div className="mt-3 flex flex-wrap items-center gap-2">
        <Button size="sm" className="press h-9 gap-1.5 text-[12.5px] sm:h-8 sm:text-[12px]" onClick={createFromDraft} disabled={!hasSignals}>
          <FileText className="h-3.5 w-3.5" aria-hidden /> {t("inboxCreateFromDraft")}
        </Button>
        {evidence.status !== "VERIFIED" && (
          <Button size="sm" variant="outline" className="press h-9 gap-1.5 text-[12.5px] sm:h-8 sm:text-[12px]" onClick={() => verify("VERIFIED")}>
            <ShieldCheck className="h-3.5 w-3.5" aria-hidden /> {t("markVerified")}
          </Button>
        )}
        {evidence.status !== "DISPUTED" && (
          <Button size="sm" variant="ghost" className="press h-9 gap-1.5 text-[12.5px] sm:h-8 sm:text-[12px]" onClick={() => verify("DISPUTED")}>
            <ShieldX className="h-3.5 w-3.5" aria-hidden /> {t("markDisputed")}
          </Button>
        )}
      </div>
      <p className="mt-2 text-[11px] leading-relaxed text-muted-foreground">{t("aiConfidenceNotVerification")}</p>
    </div>
  );
}
