"use client";

/**
 * Connections — the connector hub. Two partner channels (WhatsApp, Telegram)
 * can be linked live: WhatsApp through a real QR / phone-number pairing flow,
 * Telegram through a BotFather token. Linked channels expose "watched sources"
 * (chats/groups) whose messages flow into the inbox pipeline automatically.
 *
 * Honesty rules: connector-service liveness comes from the API payload, never
 * faked; link state comes from the service via socket.io (room per connection)
 * with a polling fallback — the UI never pretends a channel is connected.
 */

import * as React from "react";
import Image from "next/image";
import { io, type ManagerOptions, type SocketOptions } from "socket.io-client";
import { useNexora } from "@/lib/store";
import { makeT, localDigits, serverMessage, type Lang } from "@/lib/i18n";
import { api } from "@/lib/api-client";
import { cn } from "@/lib/utils";
import { ZOMBIE_RELINK_ERROR } from "@/lib/connector-strings";
import { useToast } from "@/hooks/use-toast";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { Skeleton } from "@/components/ui/skeleton";
import { Separator } from "@/components/ui/separator";
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from "@/components/ui/tooltip";
import { ChannelTile, EmptyState, ErrorState, InlineSpinner, LoadingCards, LoadingRows, PageContainer, Segmented, StatTile, StatusBadge, ViewHeader, eyebrowClass } from "../shared";
import {
  Activity,
  ArrowRight,
  Check,
  ChevronDown,
  Clock,
  Copy,
  Eye,
  EyeOff,
  Link2,
  MessageCircle,
  RefreshCcw,
  Search,
  Send,
  Smartphone,
  QrCode,
  Trash2,
  Unlink,
} from "lucide-react";

/* ============================ types ============================ */

type LinkStatus = "DISCONNECTED" | "LINKING" | "CONNECTED" | "ERROR";
type Provider = "WHATSAPP" | "TELEGRAM_BOT";
type SourceMode = "ALL" | "MENTIONS" | "SUMMARY";

interface SourceRow {
  id: string;
  connectionId: string;
  externalId: string;
  name: string;
  type: "GROUP" | "DM";
  mode: SourceMode;
  enabled: boolean;
  lastMessageAt: string | null;
  /** Live captures attributed to this chat (server-computed; seed rows never count). */
  capturedCount?: number;
}

interface ConnRow {
  id: string;
  provider: Provider;
  status: LinkStatus;
  phone: string | null;
  accountName: string | null;
  lastError: string | null;
  connectedAt: string | null;
  lastSyncAt: string | null;
  /** Live connector runtime present for this row (service /status). */
  runtimePresent?: boolean;
  /** Last socket event / connection update on the runtime, ISO. */
  lastEventAt?: string | null;
  sources: SourceRow[];
}

interface ConnectionsPayload {
  connections: ConnRow[];
  serviceOnline: boolean;
  stats: {
    connections: number;
    watchedSources: number;
    ingested24h: number;
    pipeline: { pending: number; working: boolean };
  };
}

interface LinkStatusPayload {
  status: LinkStatus;
  qrDataUrl?: string | null;
  qrExpiresAt?: string | null;
  pairingCode?: string | null;
  phone?: string | null;
  accountName?: string | null;
  lastError?: string | null;
}

/** GET /api/connections/[id]/check — live runtime state for the toast. */
interface CheckPayload {
  runtimePresent: boolean;
  status: LinkStatus;
  phone?: string | null;
  accountName?: string | null;
  lastError?: string | null;
  watchedSources?: number;
  lastEventAt?: string | null;
}

/** Sources route response — honest sync outcome + per-source capture counts. */
interface SourcesResponse {
  sources: SourceRow[];
  sync?: { synced: boolean; count?: number; error?: string };
  syncTriggered?: boolean;
}

type T = ReturnType<typeof makeT>;

/** View-scoped bilingual summary for the collapsible ingestion explainer. */
const HOW_INGESTION: Record<Lang, string> = {
  en: "How ingestion works",
  ar: "كيف يعمل الالتقاط",
};

/** Business-language stat labels — ingestion jargon stays in the engine room. */
const STAT_CAPTURED_24H: Record<Lang, string> = {
  en: "Captured · 24h",
  ar: "الملتقط خلال ٢٤ ساعة",
};
const STAT_AUTO_PROCESSING: Record<Lang, string> = {
  en: "Auto-processing",
  ar: "المعالجة الآلية",
};
const STAT_AUTO_WORKING: Record<Lang, string> = {
  en: "Processing captures…",
  ar: "جارٍ معالجة الالتقاطات…",
};
const STAT_AUTO_IDLE: Record<Lang, string> = {
  en: "Up to date",
  ar: "محدَّث",
};
const STAT_WATCHED_HINT: Record<Lang, string> = {
  en: "chats you switched on",
  ar: "محادثات فعّلت قراءتها",
};
const STAT_CAPTURED_HINT: Record<Lang, string> = {
  en: "messages from linked channels",
  ar: "رسائل من القنوات المرتبطة",
};

/** View-scoped bilingual copy for the three-step pipeline explainer. */
const PIPELINE_STEPS: Array<{ num: string; title: Record<Lang, string>; desc: Record<Lang, string> }> = [
  {
    num: "01",
    title: { en: "Link once", ar: "اربط مرة واحدة" },
    desc: {
      en: "Connect WhatsApp as a linked device or add the Telegram bot to a chat — no forwarding apps, no copy-paste.",
      ar: "اربط واتساب كجهاز مقترن أو أضف بوت تليجرام إلى المحادثة — دون تطبيقات إعادة توجيه أو نسخ ولصق.",
    },
  },
  {
    num: "02",
    title: { en: "Choose what flows", ar: "اختر ما يصل" },
    desc: {
      en: "Watch only the chats you pick. Voice notes are transcribed, images described, files parsed — originals preserved.",
      ar: "راقب المحادثات التي تختارها فقط. الملاحظات الصوتية تُنسخ نصيًا، والصور تُوصف، والملفات تُحلل — مع حفظ الأصل.",
    },
  },
  {
    num: "03",
    title: { en: "Work the inbox", ar: "اعمل من الصندوق" },
    desc: {
      en: "Every capture lands in your inbox as structured, AI-triaged items you can verify, link and turn into opportunities.",
      ar: "كل رسالة تصل إلى صندوق الوارد كبند منظم مرتب بالذكاء الاصطناعي يمكنك التحقق منه وربطه وتحويله إلى فرصة.",
    },
  },
];

const SOCKET_OPTS: Partial<ManagerOptions & SocketOptions> = {
  transports: ["websocket", "polling"],
  forceNew: true,
  reconnectionAttempts: 3,
  timeout: 8000,
};

function fmtTime(value: string | null | undefined, lang: Lang): string {
  if (!value) return "—";
  return new Date(value).toLocaleString(lang === "ar" ? "ar-SA" : "en-US", { calendar: "gregory",
    dateStyle: "medium",
    timeStyle: "short",
  });
}

/** "Last message" rendering: today → time only, older days → date + time. */
function fmtWhen(value: string, lang: Lang): string {
  const d = new Date(value);
  const now = new Date();
  const sameDay =
    d.getFullYear() === now.getFullYear() &&
    d.getMonth() === now.getMonth() &&
    d.getDate() === now.getDate();
  const locale = lang === "ar" ? "ar-SA" : "en-US";
  if (sameDay) {
    return d.toLocaleTimeString(locale, { calendar: "gregory", timeStyle: "short" });
  }
  return d.toLocaleString(locale, { calendar: "gregory", dateStyle: "medium", timeStyle: "short" });
}

/** Compact relative age for the live chips — native AR plural forms, never a
 *  machine-stilted transliteration (قبل دقيقتين / قبل ٣ ساعات / قبل يومين…). */
function fmtAgo(iso: string | null | undefined, lang: Lang): string | null {
  if (!iso) return null;
  const ms = Date.now() - new Date(iso).getTime();
  if (Number.isNaN(ms) || ms < 0) return null;
  const n = (v: number) => localDigits(lang, String(v));
  const minutes = Math.floor(ms / 60_000);
  if (minutes < 1) return lang === "ar" ? "الآن" : "just now";
  if (minutes < 60) {
    if (lang === "ar") {
      if (minutes === 1) return "قبل دقيقة";
      if (minutes === 2) return "قبل دقيقتين";
      return minutes <= 10 ? `قبل ${n(minutes)} دقائق` : `قبل ${n(minutes)} دقيقة`;
    }
    return `${minutes}m ago`;
  }
  const hours = Math.floor(minutes / 60);
  if (hours < 24) {
    if (lang === "ar") {
      if (hours === 1) return "قبل ساعة";
      if (hours === 2) return "قبل ساعتين";
      return hours <= 10 ? `قبل ${n(hours)} ساعات` : `قبل ${n(hours)} ساعة`;
    }
    return `${hours}h ago`;
  }
  const days = Math.floor(hours / 24);
  if (lang === "ar") {
    if (days === 1) return "قبل يوم";
    if (days === 2) return "قبل يومين";
    return days <= 10 ? `قبل ${n(days)} أيام` : `قبل ${n(days)} يومًا`;
  }
  return `${days}d ago`;
}

/** Subtle per-source chip: EN "3 captured", AR "التُقطت ٣" (order flips). */
function capturedLabel(count: number, lang: Lang): string {
  return lang === "ar" ? `التُقطت ${localDigits(lang, count)}` : `${count} captured`;
}

/** Sync-success toast detail: EN "3 chats found", AR "عدد المحادثات: ٣". */
function syncResultDesc(count: number, lang: Lang): string {
  return lang === "ar"
    ? `عدد المحادثات: ${localDigits(lang, count)}`
    : `${count} ${count === 1 ? "chat" : "chats"} found`;
}

/** Check-connection toast detail: "Watching 3 chats · last activity 2h ago". */
function checkLiveDesc(watched: number, lastEventAt: string | null | undefined, t: T, lang: Lang): string {
  const watching =
    lang === "ar"
      ? watched === 1
        ? "يراقب محادثة واحدة"
        : watched === 2
          ? "يراقب محادثتين"
          : watched <= 10
            ? `يراقب ${localDigits(lang, watched)} محادثات`
            : `يراقب ${localDigits(lang, watched)} محادثة`
      : `Watching ${watched} ${watched === 1 ? "chat" : "chats"}`;
  const ago = fmtAgo(lastEventAt, lang);
  const activity = ago
    ? `${t("lastActivity")} ${ago}`
    : lang === "ar"
      ? "لا نشاط بعد"
      : "no activity yet";
  return `${watching} · ${activity}`;
}

/** Stored EN connector errors → friendly bilingual copy. The zombie marker
 *  (ZOMBIE_RELINK_ERROR) is stored verbatim by the API; unknown strings pass
 *  through unchanged — never guess. */
function friendlyConnError(message: string | null | undefined, t: T): string | null {
  if (!message) return null;
  if (message === ZOMBIE_RELINK_ERROR) return t("errConnectorRestarted");
  return message;
}

/* ---------- view-local bilingual strings (channel states, Telegram help) ---------- */

/** One-line trust note in the WhatsApp connect flow — factual per the connector
 *  service docs: only chats explicitly marked as watched are bridged, and the
 *  link can be severed at any time. Never promise more than the service does. */
const WA_TRUST_LINE: Record<Lang, string> = {
  en: "Nexora reads only the chats you mark as watched — you can disconnect at any time.",
  ar: "يقرأ نيكسورا المحادثات التي تعلّمها كمرصودة فقط — ويمكنك إلغاء الربط في أي وقت.",
};

/** Muted identity line for a disconnected channel — kept for relink context. */
const PREVIOUSLY_LINKED: Record<Lang, string> = {
  en: "Previously linked as",
  ar: "كان مرتبطًا بـ",
};

const REMOVE_CHANNEL: Record<Lang, string> = { en: "Remove channel", ar: "إزالة القناة" };
const REMOVE_CONFIRM_TITLE: Record<Lang, string> = { en: "Remove this channel?", ar: "إزالة هذه القناة؟" };
const REMOVE_CONFIRM_BODY: Record<Lang, string> = {
  en: "The channel record and its watched-chats list are removed from Nexora. Messages already captured stay in your inbox. Linking again starts from scratch.",
  ar: "يُحذف سجل القناة وقائمة محادثاتها المرصودة من نيكسورا. الرسائل الملتقطة سابقًا تبقى في صندوق الوارد، والربط لاحقًا يبدأ من جديد.",
};
const CHANNEL_REMOVED: Record<Lang, string> = { en: "Channel removed", ar: "تمت إزالة القناة" };

/** Telegram bot-token shape from BotFather: 8–10 digits, colon, 35 token chars. */
const TG_TOKEN_RE = /^\d{8,10}:[A-Za-z0-9_-]{35}$/;
const TG_TOKEN_INVALID: Record<Lang, string> = {
  en: "This doesn't look like a BotFather token — expected the form 123456789:AA… (8–10 digits, a colon, then 35 characters).",
  ar: "هذا لا يشبه رمز BotFather — الصيغة المتوقعة 123456789:AA… (٨–١٠ أرقام ثم نقطتان ثم ٣٥ حرفًا).",
};
const TG_TOKEN_REJECTED: Record<Lang, string> = {
  en: "Telegram rejected this token. Regenerate it with @BotFather (/token) and paste the new one.",
  ar: "رفض تيليجرام هذا الرمز. أنشئ رمزًا جديدًا عبر @BotFather (الأمر /token) والصقه هنا.",
};
const TG_STEP4: Record<Lang, string> = {
  en: "If the bot stops working later, send /token to @BotFather for a fresh token and paste it here.",
  ar: "إذا توقف البوت لاحقًا، أرسل الأمر /token إلى @BotFather للحصول على رمز جديد والصقه هنا.",
};

/** Raw connector-service errors → friendly bilingual copy. The service speaks
 *  grammY ("Call to 'getMe' failed! (401: Unauthorized)") — users should not
 *  have to. Unknown strings pass through unchanged — never guess. */
function friendlyTgError(message: string, lang: Lang): string {
  if (/\(401:\s*Unauthorized\)/i.test(message)) return TG_TOKEN_REJECTED[lang];
  return message;
}

/** Ticket-gated room join (register #8): fetch a short-lived single-use ticket
 *  from the session-authenticated API, then subscribe. Returns false when the
 *  ticket can't be obtained — callers fall back to their polling paths, which
 *  are authenticated REST calls, so live updates degrade but never die. */
async function emitSubscribe(
  sock: { emit: (event: string, payload: unknown) => void },
  connectionId: string
): Promise<boolean> {
  try {
    const d = await api<{ ticket: string }>(`/api/connections/${connectionId}/socket-ticket`, {
      method: "POST",
    });
    if (!d?.ticket) return false;
    sock.emit("subscribe", { connectionId, ticket: d.ticket });
    return true;
  } catch {
    return false;
  }
}

/* ============================ WhatsApp link dialog ============================ */

function WaLinkDialog({
  connectionId,
  open,
  t,
  onClose,
  onConnected,
}: {
  connectionId: string;
  open: boolean;
  t: T;
  onClose: () => void;
  onConnected: () => void;
}) {
  const { toast } = useToast();
  const { lang } = useNexora();
  const [status, setStatus] = React.useState<LinkStatus>("LINKING");
  const [qr, setQr] = React.useState<{ dataUrl: string; expiresAt: string | null } | null>(null);
  const [qrLoading, setQrLoading] = React.useState(true);
  const [pairingCode, setPairingCode] = React.useState<string | null>(null);
  const [lastError, setLastError] = React.useState<string | null>(null);
  const [inlineError, setInlineError] = React.useState<string | null>(null);
  const [mode, setMode] = React.useState<"qr" | "phone">("qr");
  const [phone, setPhone] = React.useState("");
  const [pairingBusy, setPairingBusy] = React.useState(false);
  const [now, setNow] = React.useState(() => Date.now());

  const onConnectedRef = React.useRef(onConnected);
  React.useEffect(() => {
    onConnectedRef.current = onConnected;
  });
  const fetchQrRef = React.useRef<() => Promise<void>>(async () => {});

  React.useEffect(() => {
    if (!open) return;
    let disposed = false;
    let pollTimer: ReturnType<typeof setInterval> | null = null;
    let socketOk = false;

    const stopPolling = () => {
      if (pollTimer) {
        clearInterval(pollTimer);
        pollTimer = null;
      }
    };
    const startPolling = () => {
      if (pollTimer || disposed) return;
      pollTimer = setInterval(() => void fetchQrRef.current(), 3000);
    };

    const fetchQr = async () => {
      try {
        const d = await api<LinkStatusPayload>(`/api/connections/${connectionId}/qr`);
        if (disposed) return;
        setStatus(d.status);
        setQr(d.qrDataUrl ? { dataUrl: d.qrDataUrl, expiresAt: d.qrExpiresAt ?? null } : null);
        setPairingCode(d.pairingCode ?? null);
        setLastError(d.lastError ?? null);
        setQrLoading(false);
        setInlineError(null);
        if (d.status === "CONNECTED") {
          stopPolling();
          onConnectedRef.current();
        }
      } catch (e) {
        if (disposed) return;
        setQrLoading(false);
        setInlineError(e instanceof Error ? e.message : String(e));
        startPolling(); // transient failure — keep trying, never fake state
      }
    };
    fetchQrRef.current = fetchQr;
    void fetchQr();

    // Live updates: socket.io room per connectionId, polling as the fallback.
    // Room joins are ticket-gated (register #8) — each connect (incl. reconnects)
    // fetches a fresh single-use ticket; rejection or ticket failure falls back
    // to the authenticated /qr polling path.
    const sock = io("/?XTransformPort=3031", SOCKET_OPTS);
    sock.on("connect", () => {
      if (disposed) return;
      void emitSubscribe(sock, connectionId).then((ok) => {
        if (disposed) return;
        socketOk = ok;
        if (ok) stopPolling();
        else startPolling();
      });
    });
    sock.on("unauthorized", () => {
      if (disposed) return;
      socketOk = false;
      startPolling();
    });
    sock.on("connect_error", () => {
      if (disposed) return;
      socketOk = false;
      startPolling();
    });
    sock.on("disconnect", () => {
      if (disposed) return;
      socketOk = false;
      startPolling();
    });
    sock.on("qr", (p: { qrDataUrl?: string; expiresAt?: string } | undefined) => {
      if (disposed || !p) return;
      setStatus("LINKING");
      setQr(p.qrDataUrl ? { dataUrl: p.qrDataUrl, expiresAt: p.expiresAt ?? null } : null);
      setQrLoading(false);
    });
    sock.on("status", (p: { status?: LinkStatus; pairingCode?: string | null; lastError?: string | null } | undefined) => {
      if (disposed || !p?.status) return;
      setStatus(p.status);
      if (p.pairingCode) setPairingCode(p.pairingCode);
      if (p.lastError) setLastError(p.lastError);
      if (p.status === "CONNECTED") {
        stopPolling();
        onConnectedRef.current();
      }
    });
    sock.on("connected", () => {
      if (disposed) return;
      setStatus("CONNECTED");
      stopPolling();
      onConnectedRef.current();
    });

    // If the socket never lands within 4s, polling takes over.
    const fallbackTimer = setTimeout(() => {
      if (!socketOk && !disposed) startPolling();
    }, 4000);

    const tick = setInterval(() => setNow(Date.now()), 1000);

    return () => {
      disposed = true;
      sock.disconnect();
      stopPolling();
      clearTimeout(fallbackTimer);
      clearInterval(tick);
    };
  }, [open, connectionId]);

  const secondsLeft = React.useMemo(() => {
    if (!qr?.expiresAt) return null;
    return Math.max(0, Math.ceil((new Date(qr.expiresAt).getTime() - now) / 1000));
  }, [qr, now]);
  const qrExpired = secondsLeft !== null && secondsLeft <= 0;

  const requestPairing = async () => {
    setPairingBusy(true);
    setInlineError(null);
    try {
      const d = await api<{ pairingCode: string }>(`/api/connections/${connectionId}`, {
        method: "PATCH",
        json: { phone },
      });
      setPairingCode(d.pairingCode);
    } catch (e) {
      setInlineError(e instanceof Error ? e.message : String(e));
    } finally {
      setPairingBusy(false);
    }
  };

  const copyCode = async () => {
    if (!pairingCode) return;
    try {
      await navigator.clipboard.writeText(pairingCode);
      toast({ title: t("copied") });
    } catch {
      toast({ title: t("errorTitle"), description: t("copyFailed"), variant: "destructive" });
    }
  };

  const connected = status === "CONNECTED";
  const formattedCode = pairingCode
    ? pairingCode.length > 4
      ? `${pairingCode.slice(0, 4)}-${pairingCode.slice(4)}`
      : pairingCode
    : null;

  const steps = [t("waStep1"), t("waStep2"), t("waStep3")];

  return (
    <Dialog open={open} onOpenChange={(v) => (!v ? onClose() : undefined)}>
      <DialogContent
        className="sm:max-w-md"
        aria-describedby={undefined}
        onCloseAutoFocus={(e) => {
          // The Connect button that opened this dialog unmounts once linked — land on the channel heading instead.
          if (!connected) return;
          e.preventDefault();
          document.getElementById("wa-channel-heading")?.focus();
        }}
      >
        {connected ? (
          <div className="flex flex-col items-center py-6 text-center" role="status">
            <span className="flex h-14 w-14 animate-scale-in items-center justify-center rounded-full bg-emerald-600/10 ring-1 ring-emerald-600/30">
              <Check className="h-7 w-7 text-emerald-700 dark:text-emerald-400" aria-hidden />
            </span>
            <DialogHeader className="mt-4 items-center space-y-1.5">
              <DialogTitle className="text-[15px]">{t("waLinkedTitle")}</DialogTitle>
              <DialogDescription className="text-[13px] leading-relaxed max-w-xs">
                {t("waLinkedBody")}
              </DialogDescription>
            </DialogHeader>
            {/* Testing hint — the #1 "it didn't work" cause: the user tests by
                texting from the very phone that hosts the linked session. */}
            <p className="mt-3 max-w-xs text-center text-[11.5px] leading-relaxed text-muted-foreground">
              {t("ownPhoneNotCaptured")}
            </p>
            <Button className="mt-5 gap-1.5" onClick={onClose}>
              <Check className="h-4 w-4" aria-hidden /> {t("done")}
            </Button>
          </div>
        ) : (
          <>
            <DialogHeader>
              <DialogTitle className="text-[15px]">{t("waLinkTitle")}</DialogTitle>
              <DialogDescription className="sr-only">{t("waQrHint")}</DialogDescription>
            </DialogHeader>

            <Segmented
              value={mode}
              onChange={(v) => setMode(v)}
              className="mx-auto"
              ariaLabel={t("waLinkTitle")}
              options={[
                { value: "qr" as const, label: t("waQrTab"), icon: QrCode },
                { value: "phone" as const, label: t("waPhoneTab"), icon: Smartphone },
              ]}
            />

            {/* One-line trust note — what linking means, plainly. */}
            <p className="text-center text-[11.5px] leading-relaxed text-muted-foreground">{WA_TRUST_LINE[lang]}</p>

            {(lastError || inlineError) && (
              <p role="alert" className="rounded-lg border border-destructive/25 bg-destructive/[0.05] px-3 py-2 text-[12px] text-destructive break-words">
                {inlineError ?? lastError}
              </p>
            )}

            {mode === "qr" ? (
              <div className="flex flex-col items-center gap-3">
                {/* QR plate with scanner viewfinder ticks — static, never motion near a scannable code */}
                <div className="relative">
                  <span aria-hidden className="absolute -left-2 -top-2 h-5 w-5 rounded-tl-lg border-l-2 border-t-2 border-emerald-600/60" />
                  <span aria-hidden className="absolute -right-2 -top-2 h-5 w-5 rounded-tr-lg border-r-2 border-t-2 border-emerald-600/60" />
                  <span aria-hidden className="absolute -bottom-2 -left-2 h-5 w-5 rounded-bl-lg border-b-2 border-l-2 border-emerald-600/60" />
                  <span aria-hidden className="absolute -bottom-2 -right-2 h-5 w-5 rounded-br-lg border-b-2 border-r-2 border-emerald-600/60" />
                  {/* min() keeps the plate inside sm:max-w-md dialogs on sub-340px phones */}
                  <div className="relative flex size-[min(260px,calc(100vw-8rem))] items-center justify-center overflow-hidden rounded-xl border border-border bg-white ring-1 ring-inset ring-foreground/5">
                    {qrLoading ? (
                      <Skeleton className="h-full w-full rounded-xl" />
                    ) : qr && !qrExpired ? (
                      <Image
                        src={qr.dataUrl}
                        alt={t("waQrTab")}
                        width={244}
                        height={244}
                        unoptimized
                        className="h-full w-full"
                      />
                    ) : (
                      <div className="flex flex-col items-center gap-2 px-6 text-center" aria-live="polite">
                        <InlineSpinner className="h-5 w-5 text-muted-foreground" />
                        <p className="text-[12px] text-muted-foreground">{qrExpired ? t("qrExpired") : t("waQrWaiting")}</p>
                      </div>
                    )}
                  </div>
                </div>
                {secondsLeft !== null && !qrExpired && (
                  <p
                    className={`tnum inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-[11px] font-medium ${
 secondsLeft <= 10
 ? "border-amber-500/30 bg-amber-500/10 text-amber-700 dark:text-amber-400"
                        : "border-border bg-muted/50 text-muted-foreground"
                    }`}
                    aria-live="off"
                  >
                    <Clock className="h-3 w-3" aria-hidden />
                    {t("qrExpiresIn")} {localDigits(lang, secondsLeft)}
                    {t("secondsShort")}
                  </p>
                )}
                <p className="text-[12px] text-muted-foreground text-center leading-relaxed max-w-xs">{t("waQrHint")}</p>
              </div>
            ) : (
              <div className="flex flex-col gap-3">
                <div className="space-y-1.5">
                  <Label htmlFor="wa-phone" className="text-[13px]">{t("waPhoneLabel")}</Label>
                  <div className="flex gap-2">
                    <Input
                      id="wa-phone"
                      dir="ltr"
                      inputMode="tel"
                      placeholder={t("waPhonePlaceholder")}
                      value={phone}
                      onChange={(e) => setPhone(e.target.value)}
                      className="h-9 tnum text-start"
                      onKeyDown={(e) => {
                        if (e.key === "Enter" && phone.replace(/\D/g, "").length >= 8 && !pairingBusy) void requestPairing();
                      }}
                    />
                    <Button className="gap-1.5 shrink-0" disabled={phone.replace(/\D/g, "").length < 8 || pairingBusy} onClick={() => void requestPairing()}>
                      {pairingBusy ? <InlineSpinner className="h-4 w-4" /> : <Smartphone className="h-4 w-4" aria-hidden />}
                      {t("getPairingCode")}
                    </Button>
                  </div>
                </div>

                {formattedCode && (
                  <div className="rounded-xl border border-emerald-600/30 bg-emerald-600/[0.06] px-4 py-3 text-center">
                    {/* RTL rule: no uppercase/letter-spacing on Arabic — EN keeps the eyebrow recipe. */}
                    <p
                      className={cn(
                        "text-[11.5px] text-emerald-700 dark:text-emerald-400",
                        lang === "ar" ? "font-arabic font-semibold" : "font-medium uppercase tracking-wide"
                      )}
                    >
                      {t("pairingCodeLabel")}
                    </p>
                    <div className="mt-1.5 flex items-center justify-center gap-2">
                      <span dir="ltr" className="tnum font-mono text-[24px] font-semibold tracking-[0.25em] text-foreground">
                        {formattedCode}
                      </span>
                      <TooltipProvider delayDuration={200}>
                        <Tooltip>
                          <TooltipTrigger asChild>
                            <Button variant="ghost" size="icon" className="h-8 w-8" onClick={() => void copyCode()} aria-label={t("copy")}>
                              <Copy className="h-4 w-4" aria-hidden />
                            </Button>
                          </TooltipTrigger>
                          <TooltipContent>{t("copy")}</TooltipContent>
                        </Tooltip>
                      </TooltipProvider>
                    </div>
                  </div>
                )}

                <Separator />

                <ol className="space-y-0" aria-label={t("waPhoneTab")}>
                  {steps.map((s, i) => (
                    <li key={i} className="relative flex items-start gap-3 pb-3 last:pb-0">
                      {i < steps.length - 1 && <span aria-hidden className="absolute bottom-0 top-5 start-[9px] w-px bg-border" />}
                      <span className="tnum relative z-10 flex h-[19px] w-[19px] shrink-0 items-center justify-center rounded-full border border-border bg-card elev-1 text-[10px] font-semibold text-muted-foreground">
                        {localDigits(lang, i + 1)}
                      </span>
                      <span className="pt-0.5 text-[13px] leading-relaxed text-muted-foreground">{s}</span>
                    </li>
                  ))}
                </ol>
              </div>
            )}
          </>
        )}
      </DialogContent>
    </Dialog>
  );
}

/* ============================ Telegram link dialog ============================ */

function TgLinkDialog({
  open,
  t,
  onClose,
  onConnected,
}: {
  open: boolean;
  t: T;
  onClose: () => void;
  onConnected: () => void;
}) {
  const { lang } = useNexora();
  const [token, setToken] = React.useState("");
  const [showToken, setShowToken] = React.useState(false);
  const [phase, setPhase] = React.useState<"input" | "watching" | "linked">("input");
  const [inlineError, setInlineError] = React.useState<string | null>(null);
  const [accountName, setAccountName] = React.useState<string | null>(null);
  const [watchId, setWatchId] = React.useState<string | null>(null);

  const tokenOk = TG_TOKEN_RE.test(token.trim());

  const onConnectedRef = React.useRef(onConnected);
  React.useEffect(() => {
    onConnectedRef.current = onConnected;
  });

  React.useEffect(() => {
    if (!open || !watchId || phase !== "watching") return;
    // Watch the freshly created connection until the service validates the
    // token (getMe) and reports CONNECTED — or ERROR with the bot's verdict.
    let disposed = false;
    let tries = 0;
    let pollTimer: ReturnType<typeof setInterval> | null = null;
    let sock: ReturnType<typeof io> | null = null;

    const stop = () => {
      disposed = true;
      if (pollTimer) clearInterval(pollTimer);
      sock?.disconnect();
    };

    const finishLinked = () => {
      stop();
      setPhase("linked");
      onConnectedRef.current();
    };
    const finishError = (message: string) => {
      stop();
      setInlineError(friendlyTgError(message, lang));
      setPhase("input");
    };
    const poll = async (connectionId: string) => {
      try {
        const d = await api<LinkStatusPayload>(`/api/connections/${connectionId}/qr`);
        if (disposed) return;
        if (d.status === "CONNECTED") {
          setAccountName(d.accountName ?? null);
          finishLinked();
        } else if (d.status === "ERROR") {
          finishError(d.lastError ?? t("errorTitle"));
        }
      } catch {
        /* transient — the next tick retries */
      }
    };

    // Ticket-gated subscribe (register #8); the 2s /qr polling below already
    // runs alongside, so a rejected join just means the socket stays quiet.
    sock = io("/?XTransformPort=3031", SOCKET_OPTS);
    sock.on("connect", () => {
      if (sock && !disposed) void emitSubscribe(sock, watchId);
    });
    sock.on("connected", (p: { accountName?: string } | undefined) => {
      if (p?.accountName) setAccountName(p.accountName);
      finishLinked();
    });
    sock.on("status", (p: { status?: LinkStatus; lastError?: string | null } | undefined) => {
      if (p?.status === "CONNECTED") finishLinked();
      if (p?.status === "ERROR") finishError(p.lastError ?? t("errorTitle"));
    });
    pollTimer = setInterval(() => {
      tries += 1;
      if (tries > 10) finishError(t("serviceOfflineMsg"));
      else void poll(watchId);
    }, 2000);

    return stop;
  }, [open, watchId, phase, t, lang]);

  const submit = async () => {
    // Friendly gate before the wire: the BotFather token has a known shape.
    if (!tokenOk) {
      setInlineError(TG_TOKEN_INVALID[lang]);
      return;
    }
    setInlineError(null);
    setPhase("watching");
    try {
      const d = await api<{ connection: { id: string } }>("/api/connections", {
        method: "POST",
        json: { provider: "TELEGRAM_BOT", token: token.trim() },
      });
      setWatchId(d.connection.id);
    } catch (e) {
      setInlineError(friendlyTgError(e instanceof Error ? e.message : String(e), lang));
      setPhase("input");
    }
  };

  const steps = [t("tgStep1"), t("tgStep2"), t("tgStep3"), TG_STEP4[lang]];

  return (
    <Dialog open={open} onOpenChange={(v) => (!v ? onClose() : undefined)}>
      <DialogContent
        className="sm:max-w-md"
        aria-describedby={undefined}
        onCloseAutoFocus={(e) => {
          // The Connect button that opened this dialog unmounts once linked — land on the channel heading instead.
          if (phase !== "linked") return;
          e.preventDefault();
          document.getElementById("tg-channel-heading")?.focus();
        }}
      >
        {phase === "linked" ? (
          <div className="flex flex-col items-center py-6 text-center" role="status">
            <span className="flex h-14 w-14 animate-scale-in items-center justify-center rounded-full bg-emerald-600/10 ring-1 ring-emerald-600/30">
              <Check className="h-7 w-7 text-emerald-700 dark:text-emerald-400" aria-hidden />
            </span>
            <DialogHeader className="mt-4 items-center space-y-1.5">
              <DialogTitle className="text-[15px]">{t("tgLinkedTitle")}</DialogTitle>
              <DialogDescription className="text-[13px] leading-relaxed max-w-xs">
                {accountName ? `${accountName} — ` : ""}
                {t("tgLinkedBody")}
              </DialogDescription>
            </DialogHeader>
            <Button className="mt-5 gap-1.5" onClick={onClose}>
              <Check className="h-4 w-4" aria-hidden /> {t("done")}
            </Button>
          </div>
        ) : (
          <>
            <DialogHeader>
              <DialogTitle className="text-[15px]">{t("tgLinkTitle")}</DialogTitle>
              <DialogDescription className="sr-only">{t("chTelegramDesc")}</DialogDescription>
            </DialogHeader>

            {inlineError && (
              <p role="alert" className="rounded-lg border border-destructive/25 bg-destructive/[0.05] px-3 py-2 text-[12px] text-destructive break-words">
                {inlineError}
              </p>
            )}

            <ol className="space-y-0" aria-label={t("tgLinkTitle")}>
              {steps.map((s, i) => (
                <li key={i} className="relative flex items-start gap-3 pb-3 last:pb-0">
                  {i < steps.length - 1 && <span aria-hidden className="absolute bottom-0 top-5 start-[9px] w-px bg-border" />}
                  <span className="tnum relative z-10 flex h-[19px] w-[19px] shrink-0 items-center justify-center rounded-full border border-border bg-card elev-1 text-[10px] font-semibold text-muted-foreground">
                    {localDigits(lang, i + 1)}
                  </span>
                  <span className="pt-0.5 text-[13px] leading-relaxed text-muted-foreground">{s}</span>
                </li>
              ))}
            </ol>

            <div className="space-y-1.5">
              <Label htmlFor="tg-token" className="text-[13px]">{t("tgTokenLabel")}</Label>
              <div className="flex gap-2">
                <div className="relative flex-1">
                  <Input
                    id="tg-token"
                    type={showToken ? "text" : "password"}
                    dir="ltr"
                    autoComplete="off"
                    placeholder={t("tgTokenPlaceholder")}
                    value={token}
                    onChange={(e) => {
                      setToken(e.target.value);
                      // The format hint clears the moment the shape is right.
                      if (!tokenOk && TG_TOKEN_RE.test(e.target.value.trim())) setInlineError(null);
                    }}
                    className="h-9 pe-10 font-mono text-[12px]"
                    aria-invalid={(token.trim().length > 0 && !tokenOk) || undefined}
                    onKeyDown={(e) => {
                      if (e.key === "Enter" && tokenOk && phase !== "watching") void submit();
                    }}
                  />
                  <button
                    type="button"
                    onClick={() => setShowToken((v) => !v)}
                    className="absolute end-0 top-0 flex h-full w-9 items-center justify-center rounded-e-md text-muted-foreground hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring max-sm:w-11"
                    aria-label={showToken ? t("hide") : t("reveal")}
                  >
                    {showToken ? <EyeOff className="h-4 w-4" aria-hidden /> : <Eye className="h-4 w-4" aria-hidden />}
                  </button>
                </div>
                <Button className="gap-1.5 shrink-0" disabled={!tokenOk || phase === "watching"} onClick={() => void submit()}>
                  {phase === "watching" ? <InlineSpinner className="h-4 w-4" /> : <Send className="h-4 w-4" aria-hidden />}
                  {t("linkBot")}
                </Button>
              </div>
              {/* Live format hint — why the button is disabled, in plain words. */}
              {token.trim().length > 0 && !tokenOk && phase === "input" && (
                <p role="alert" className="text-[11.5px] leading-relaxed text-destructive">
                  {TG_TOKEN_INVALID[lang]}
                </p>
              )}
              {phase === "watching" && (
                <p className="text-[11.5px] text-muted-foreground" aria-live="polite">
                  {t("statusLinking")}
                </p>
              )}
            </div>
          </>
        )}
      </DialogContent>
    </Dialog>
  );
}

/* ============================ watched sources ============================ */

function SourcesCard({
  connection,
  t,
  lang,
}: {
  connection: ConnRow;
  t: T;
  lang: Lang;
}) {
  const { toast } = useToast();
  const [sources, setSources] = React.useState<SourceRow[] | null>(null);
  const [loading, setLoading] = React.useState(true);
  const [syncing, setSyncing] = React.useState(false);
  const [filter, setFilter] = React.useState("");
  const [error, setError] = React.useState<string | null>(null);
  const resyncTimer = React.useRef<number | null>(null);
  // Latest-callback indirection: the D19 auto-sync re-read below schedules
  // itself through this ref instead of referencing `load` inside its own
  // declaration (react-hooks v7 immutability — a const cannot be accessed
  // before its declaration completes). `load` is stable per (connection,
  // lang), so the ref simply tracks the current one.
  const loadRef = React.useRef<(withSync: boolean) => Promise<void>>(async () => {});

  React.useEffect(() => {
    return () => {
      if (resyncTimer.current !== null) window.clearTimeout(resyncTimer.current);
    };
  }, []);

  const load = React.useCallback(
    async (withSync: boolean) => {
      if (withSync) setSyncing(true);
      else setLoading(true);
      setError(null);
      try {
        const d = await api<SourcesResponse>(
          `/api/connections/${connection.id}/sources${withSync ? "?sync=1" : ""}`
        );
        setSources(d.sources);
        // Honest sync outcome (manual "Sync chats"): success carries the count
        // the service found; failure carries the service's error verbatim —
        // never a silent swallow.
        if (withSync && d.sync) {
          if (d.sync.synced) {
            toast({ title: t("syncDoneTitle"), description: syncResultDesc(d.sync.count ?? 0, lang) });
          } else {
            toast({
              title: t("syncFailedTitle"),
              description: d.sync.error ? serverMessage(d.sync.error, lang) : undefined,
              variant: "destructive",
            });
          }
        }
        // D19 auto-sync: when the stored list is stale, the server kicks off a
        // background re-discovery and answers immediately — one silent re-read
        // a moment later picks up whatever landed. The list refreshes itself.
        if (d.syncTriggered && resyncTimer.current === null) {
          resyncTimer.current = window.setTimeout(() => {
            resyncTimer.current = null;
            void loadRef.current(false);
          }, 2500);
        }
      } catch (e) {
        setError(e instanceof Error ? e.message : String(e));
      } finally {
        setSyncing(false);
        setLoading(false);
      }
    },
    [connection.id, lang, t]
  );

  React.useEffect(() => {
    loadRef.current = load;
  }, [load]);

  React.useEffect(() => {
    // Initial load reads the stored list; the backend auto-syncs in the
    // background when that list is stale (D19) and the re-read above picks
    // up the results. "Sync chats" stays for an immediate refresh.
    // `loading` starts true and `error` starts null, so the synchronous flag
    // flips inside `load` are no-ops on this mount-only run; the call hops to
    // a microtask so no setState runs in the effect body (react-hooks v7
    // set-state-in-effect) — same tick, before paint.
    queueMicrotask(() => void load(false));
  }, [load]);

  // Live message-activity bumps straight from the connector service.
  // Ticket-gated room join (register #8); the 20s parent refresh folds fresh
  // rows in via props, so a rejected join only loses the instant path.
  React.useEffect(() => {
    const sock = io("/?XTransformPort=3031", SOCKET_OPTS);
    sock.on("connect", () => void emitSubscribe(sock, connection.id));
    sock.on("source-message", (p: { externalId?: string } | undefined) => {
      if (!p?.externalId) return;
      setSources((prev) =>
        prev
          ? prev.map((s) =>
              s.externalId === p.externalId ? { ...s, lastMessageAt: new Date().toISOString() } : s
            )
          : prev
      );
    });
    return () => {
      sock.disconnect();
    };
  }, [connection.id]);

  // Polling fallback: the parent view refreshes its payload every 20s and the
  // fresh rows arrive through the connection prop — fold the read-only fields
  // (lastMessageAt, captured count, name) into the local rows so the card
  // stays honest even without socket.io. The socket listener above remains
  // the instant path; enabled/mode stay local (they are PATCHed on change).
  // Applied during render on prop identity change (react-hooks v7
  // set-state-in-effect), same guard semantics as the old ref+effect pair.
  const propSources = connection.sources;
  const [prevPropSources, setPrevPropSources] = React.useState(propSources);
  if (prevPropSources !== propSources) {
    setPrevPropSources(propSources);
    if (propSources.length > 0) {
      setSources((prev) => {
        if (!prev) return prev;
        const freshById = new Map(propSources.map((s) => [s.id, s]));
        return prev.map((s) => {
          const fresh = freshById.get(s.id);
          return fresh
            ? { ...s, name: fresh.name, lastMessageAt: fresh.lastMessageAt, capturedCount: fresh.capturedCount }
            : s;
        });
      });
    }
  }

  const patch = async (sourceId: string, body: { enabled?: boolean; mode?: SourceMode }) => {
    const prev = sources;
    setSources((cur) => cur?.map((s) => (s.id === sourceId ? { ...s, ...body } : s)) ?? cur);
    try {
      await api(`/api/connections/${connection.id}/sources`, { method: "PATCH", json: { sourceId, ...body } });
    } catch (e) {
      setSources(prev);
      toast({
        title: t("errorTitle"),
        description: e instanceof Error ? e.message : String(e),
        variant: "destructive",
      });
    }
  };

  const trimmed = filter.trim().toLowerCase();
  const filtered = (sources ?? []).filter(
    (s) => !trimmed || s.name.toLowerCase().includes(trimmed) || s.externalId.toLowerCase().includes(trimmed)
  );

  return (
    <section className="rounded-xl border border-border bg-card elev-1" aria-label={t("watchedTitle")}>
      <div className="flex flex-wrap items-center justify-between gap-3 p-4">
        <div className="min-w-0">
          <h3 className="flex items-center gap-2 text-[14px] font-semibold">
            {/* Channel identity is icon-only — color is reserved for status (ChannelTile grammar). */}
            {connection.provider === "WHATSAPP" ? (
              <MessageCircle className="h-4 w-4 text-muted-foreground" aria-hidden />
            ) : (
              <Send className="h-4 w-4 text-muted-foreground" aria-hidden />
            )}
            {t("watchedTitle")}
            <span className="text-[12px] font-normal text-muted-foreground">
              {connection.provider === "WHATSAPP" ? t("whatsapp") : t("telegram")}
            </span>
          </h3>
          <p className="text-[12px] text-muted-foreground mt-0.5">{t("watchedSub")}</p>
        </div>
        <div className="flex items-center gap-2">
          {connection.lastSyncAt && (
            <span className="hidden sm:block text-[11.5px] text-muted-foreground">
              {t("lastSync")}: {fmtTime(connection.lastSyncAt, lang)}
            </span>
          )}
          {/* Manual sync is always available — not just in the empty state —
              and its outcome is honest (toast with count or error). */}
          <Button
            variant="outline"
            size="sm"
            className="press h-7 gap-1.5 text-[12px]"
            disabled={syncing}
            onClick={() => void load(true)}
          >
            {syncing ? <InlineSpinner className="h-3.5 w-3.5" /> : <RefreshCcw className="h-3.5 w-3.5" aria-hidden />}
            {syncing ? t("syncing") : t("syncChats")}
          </Button>
        </div>
      </div>

      <Separator />

      <div className="p-4">
        {loading ? (
          <LoadingRows rows={4} />
        ) : error ? (
          <ErrorState title={t("errorTitle")} message={error} onRetry={() => void load(false)} retryLabel={t("retry")} />
        ) : (sources ?? []).length === 0 ? (
          <EmptyState
            icon={connection.provider === "WHATSAPP" ? MessageCircle : Send}
            title={connection.provider === "WHATSAPP" ? t("watchedEmptyWa") : t("watchedEmptyTg")}
            primary={{
              label: syncing ? t("syncing") : t("syncChats"),
              icon: syncing ? InlineSpinner : RefreshCcw,
              disabled: syncing,
              onClick: () => void load(true),
            }}
          />
        ) : (
          <>
            <div className="relative mb-3">
              <Search className="absolute start-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-muted-foreground" aria-hidden />
              <Input
                value={filter}
                onChange={(e) => setFilter(e.target.value)}
                placeholder={t("filterChats")}
                aria-label={t("filterChats")}
                className="h-9 ps-8 text-[13px]"
              />
            </div>
            {filtered.length === 0 ? (
              <EmptyState compact icon={Search} title={t("watchedEmptyFiltered")} />
            ) : (
              <div className="nexora-scroll max-h-96 overflow-y-auto -mx-1 px-1">
                <ul className="divide-y divide-border">
                  {filtered.map((s) => (
                    <li key={s.id} className="flex flex-wrap items-center gap-x-3 gap-y-2 rounded-lg px-3 py-2.5 transition-colors hover:bg-accent/50">
                      {/* watch-state dot — teal while the source feeds the pipeline */}
                      <span
                        aria-hidden
                        className={cn("size-1.5 shrink-0 rounded-full", s.enabled ? "bg-emerald-600" : "bg-muted-foreground/35")}
                      />
                      {/* basis keeps desktop one-line; below ~430px the mode select +
                          switch wrap under the chat instead of crushing its name. */}
                      <div className={`min-w-0 flex-1 basis-52 ${s.enabled ? "" : "opacity-50"}`}>
                        <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
                          <p dir="auto" className="min-w-[120px] flex-1 truncate text-[13px] font-medium">{s.name}</p>
                          <Badge variant="outline" className="shrink-0 border-border bg-muted text-[11px] font-medium text-muted-foreground">
                            {s.type === "GROUP" ? t("typeGroup") : t("typeDm")}
                          </Badge>
                          {/* Live captures attributed to this chat — seed rows
                              never count, so a non-zero chip means the pipe
                              actually delivered. */}
                          {(s.capturedCount ?? 0) > 0 && (
                            <Badge variant="outline" className="shrink-0 border-border bg-muted/60 text-[11px] font-medium text-muted-foreground">
                              {capturedLabel(s.capturedCount ?? 0, lang)}
                            </Badge>
                          )}
                        </div>
                        {/* Last message: honest time when the pipe saw activity,
                            a muted listening note when it has not — never "—". */}
                        <p className="mt-0.5 truncate text-[11.5px] text-muted-foreground">
                          {t("lastMessage")}:{" "}
                          {s.lastMessageAt ? fmtWhen(s.lastMessageAt, lang) : t("listeningNoMessages")}
                        </p>
                      </div>
                      <Select
                        value={s.mode}
                        onValueChange={(v) => void patch(s.id, { mode: v as SourceMode })}
                        disabled={!s.enabled}
                      >
                        <SelectTrigger size="sm" className="w-[132px] shrink-0 text-[12px]" aria-label={`${s.name} — ${t("modeLabel")}`}>
                          <SelectValue />
                        </SelectTrigger>
                        <SelectContent>
                          <SelectItem value="ALL" className="text-[13px]">{t("modeAll")}</SelectItem>
                          <SelectItem value="MENTIONS" className="text-[13px]">{t("modeMentions")}</SelectItem>
                          <SelectItem value="SUMMARY" className="text-[13px]">{t("modeSummary")}</SelectItem>
                        </SelectContent>
                      </Select>
                      <Switch
                        checked={s.enabled}
                        onCheckedChange={(v) => void patch(s.id, { enabled: v })}
                        aria-label={s.name}
                      />
                    </li>
                  ))}
                </ul>
              </div>
            )}
          </>
        )}
        {/* Testing hint (WhatsApp only): the #1 "connected but nothing
            arrived" cause is testing from the linked phone itself. */}
        {connection.provider === "WHATSAPP" && !error && (
          <p className="mt-3 border-t border-border pt-3 text-[11.5px] leading-relaxed text-muted-foreground">
            {t("ownPhoneNotCaptured")}
          </p>
        )}
      </div>
    </section>
  );
}

/* ============================ main view ============================ */

export function ConnectionsView() {
  const { lang, setView } = useNexora();
  const t = makeT(lang);
  const { toast } = useToast();
  const [data, setData] = React.useState<ConnectionsPayload | null>(null);
  const [loading, setLoading] = React.useState(true);
  const [error, setError] = React.useState<string | null>(null);
  const [waDialogFor, setWaDialogFor] = React.useState<string | null>(null);
  const [tgDialogOpen, setTgDialogOpen] = React.useState(false);
  const [confirmFor, setConfirmFor] = React.useState<ConnRow | null>(null);
  const [removeFor, setRemoveFor] = React.useState<ConnRow | null>(null);
  const [busy, setBusy] = React.useState(false);
  const [checkingId, setCheckingId] = React.useState<string | null>(null);

  const load = React.useCallback(async () => {
    setError(null);
    try {
      const d = await api<ConnectionsPayload>("/api/connections");
      setData(d);
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setLoading(false);
    }
  }, []);

  React.useEffect(() => {
    // Initial fetch. `loading` starts true and `error` starts null, so the
    // synchronous flag flips inside `load` are no-ops on this mount-only run;
    // the call hops to a microtask so no setState runs in the effect body
    // (react-hooks v7 set-state-in-effect) — same tick, before paint.
    queueMicrotask(() => void load());
  }, [load]);

  // Refresh orchestrator (D34, register #10): connector status transitions,
  // discovered chats and message activity arrive the moment they happen
  // (the connector reports to /api/connections/events → bus → stream) — no
  // 20s tick. The slow safety poll covers a degraded/dead stream and pauses
  // while any dialog is open (the dialogs own their tighter QR polls).
  const dialogBusy = waDialogFor !== null || tgDialogOpen || confirmFor !== null || removeFor !== null;
  useResourceRefresh(["connections"], load);
  React.useEffect(() => {
    if (dialogBusy) return;
    const timer = setInterval(() => void load(), 120_000);
    return () => clearInterval(timer);
  }, [dialogBusy, load]);

  const serviceOffline = error !== null && /offline/i.test(error);
  const online = serviceOffline ? false : (data?.serviceOnline ?? false);

  const connectWhatsApp = async () => {
    setBusy(true);
    try {
      // Recovery path for a broken session: wipe, then start a fresh link.
      const broken = data?.connections.find((c) => c.provider === "WHATSAPP" && c.status === "ERROR");
      if (broken) {
        await api(`/api/connections/${broken.id}?wipe=true`, { method: "DELETE" });
      }
      const d = await api<{ connection: ConnRow }>("/api/connections", {
        method: "POST",
        json: { provider: "WHATSAPP" },
      });
      await load();
      setWaDialogFor(d.connection.id);
    } catch (e) {
      toast({ title: t("errorTitle"), description: e instanceof Error ? e.message : String(e), variant: "destructive" });
    } finally {
      setBusy(false);
    }
  };

  const disconnect = async (conn: ConnRow) => {
    setBusy(true);
    try {
      await api(`/api/connections/${conn.id}`, { method: "DELETE" });
      setConfirmFor(null);
      await load();
      toast({ title: t("disconnectedToast") });
      window.dispatchEvent(new Event("nexora:refresh"));
    } catch (e) {
      toast({ title: t("errorTitle"), description: e instanceof Error ? e.message : String(e), variant: "destructive" });
    } finally {
      setBusy(false);
    }
  };

  /** Remove a dead channel record (DISCONNECTED/ERROR) — the row and its
   *  watched-chats list are deleted; captured inbox items are untouched. */
  const removeChannel = async (conn: ConnRow) => {
    setBusy(true);
    try {
      await api(`/api/connections/${conn.id}?remove=true`, { method: "DELETE" });
      setRemoveFor(null);
      await load();
      toast({ title: CHANNEL_REMOVED[lang] });
      window.dispatchEvent(new Event("nexora:refresh"));
    } catch (e) {
      toast({ title: t("errorTitle"), description: e instanceof Error ? e.message : String(e), variant: "destructive" });
    } finally {
      setBusy(false);
    }
  };

  /** "Check connection" — one live service /status call at click time; the
   *  toast answers the owner's real question: is the pipe alive, how many
   *  chats is it watching, and when did it last see anything. */
  const checkConnection = async (conn: ConnRow) => {
    setCheckingId(conn.id);
    try {
      const d = await api<CheckPayload>(`/api/connections/${conn.id}/check`);
      const label = conn.provider === "WHATSAPP" ? t("whatsapp") : t("telegram");
      if (!d.runtimePresent) {
        toast({ title: `${label} — ${t("checkNoRuntime")}`, variant: "destructive" });
        await load(); // the endpoint already reconciled the zombie row
      } else if (d.status === "CONNECTED") {
        toast({
          title: `${label} — ${t("liveChip")}`,
          description: checkLiveDesc(d.watchedSources ?? 0, d.lastEventAt ?? null, t, lang),
        });
      } else if (d.status === "LINKING") {
        toast({ title: `${label} — ${t("statusLinking")}` });
      } else {
        toast({
          title: `${label} — ${t("reconnectNeeded")}`,
          description: friendlyConnError(d.lastError, t) ?? undefined,
          variant: "destructive",
        });
      }
    } catch (e) {
      toast({ title: t("errorTitle"), description: e instanceof Error ? e.message : String(e), variant: "destructive" });
    } finally {
      setCheckingId(null);
    }
  };

  const connections = data?.connections ?? [];
  const wa = connections.find((c) => c.provider === "WHATSAPP") ?? null;
  const tg = connections.find((c) => c.provider === "TELEGRAM_BOT") ?? null;
  const stats = data?.stats ?? null;

  const offlineBanner = !online && !loading;

  return (
    <PageContainer>
      <ViewHeader
        title={t("channelsSection")}
        sub={t("channelsSub")}
      />

      {/* Live-status chips — service liveness + per-channel runtime state from
          the API payload (runtimePresent + lastEventAt), never faked. While the
          service is offline the per-channel chips are omitted: the DB status on
          the cards below still tells the truth. */}
      {!loading && (
        <div className="mt-4 flex flex-wrap items-center gap-2" aria-live="off">
          <span
            className={cn(
              "inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-[11px] font-medium",
              online
                ? "border-emerald-600/30 bg-emerald-600/[0.06] text-emerald-700 dark:text-emerald-400"
                : "border-amber-500/30 bg-amber-500/10 text-amber-700 dark:text-amber-400"
            )}
          >
            <span
              aria-hidden
              className={cn("size-1.5 shrink-0 rounded-full", online ? "bg-emerald-600 motion-safe:animate-pulse" : "bg-amber-500")}
            />
            {online ? t("serviceOnlineChip") : t("serviceOfflineChip")}
          </span>
          {online &&
            connections
              .filter((c) => c.status !== "DISCONNECTED")
              .map((c) => {
                const label = c.provider === "WHATSAPP" ? t("whatsapp") : t("telegram");
                const live = c.status === "CONNECTED" && c.runtimePresent;
                const ago = fmtAgo(c.lastEventAt, lang);
                const text =
                  c.status === "LINKING"
                    ? `${label} · ${t("statusLinking")}`
                    : live && ago
                      ? `${label} · ${t("liveChip")} · ${t("lastActivity")} ${ago}`
                      : live
                        ? `${label} · ${t("liveNoActivity")}`
                        : `${label} · ${t("reconnectNeeded")}`; // ERROR or zombie
                return (
                  <span
                    key={c.id}
                    className={cn(
                      "inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-[11px] font-medium",
                      live
                        ? "border-emerald-600/30 bg-emerald-600/[0.06] text-emerald-700 dark:text-emerald-400"
                        : "border-amber-500/30 bg-amber-500/10 text-amber-700 dark:text-amber-400"
                    )}
                  >
                    <span
                      aria-hidden
                      className={cn("size-1.5 shrink-0 rounded-full", live ? "bg-emerald-600" : "bg-amber-500", live && "motion-safe:animate-pulse")}
                    />
                    {text}
                  </span>
                );
              })}
        </div>
      )}

      {(serviceOffline || (offlineBanner && !error)) && (
        <div className="mt-6">
          <ErrorState title={t("serviceOfflineTitle")} message={t("serviceOfflineMsg")} onRetry={() => void load()} retryLabel={t("retry")} />
        </div>
      )}
      {!serviceOffline && error && (
        <div className="mt-6">
          <ErrorState title={t("errorTitle")} message={error} onRetry={() => void load()} retryLabel={t("retry")} />
        </div>
      )}

      {/* Health tiles — every tile earns its place: connection state lives on
          the channel cards below (max 2), and the pipeline tile appears only
          while there is work in flight (no steady-state "0 · up to date").
          With NO channel linked and nothing captured lately, the whole band
          hides — "0 watched · 0 captured" under unconnected cards is
          zero-state noise; the Connect CTAs own that moment instead. */}
      {(data?.connections?.length ?? 0) > 0 || (stats?.ingested24h ?? 0) > 0 ? (
      <div className="mt-6 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
        <StatTile
          label={t("statWatched")}
          value={stats ? stats.watchedSources : "—"}
          hint={STAT_WATCHED_HINT[lang]}
          icon={Search}
          tone="neutral"
          loading={loading || (!data && !error)}
        />
        <StatTile
          label={STAT_CAPTURED_24H[lang]}
          value={stats ? stats.ingested24h : "—"}
          hint={STAT_CAPTURED_HINT[lang]}
          icon={MessageCircle}
          tone="attention"
          loading={loading || (!data && !error)}
        />
        {stats && stats.pipeline.pending > 0 && (
          <StatTile
            label={STAT_AUTO_PROCESSING[lang]}
            value={stats.pipeline.pending}
            hint={stats.pipeline.working ? STAT_AUTO_WORKING[lang] : STAT_AUTO_IDLE[lang]}
            icon={RefreshCcw}
            tone="positive"
            onClick={() => setView("inbox")}
          />
        )}
      </div>
      ) : null}

      {/* Channels */}
      <div className="mt-6 mb-3 flex items-center gap-2.5">
        <h3 className={eyebrowClass(lang)}>{t("channelsSection")}</h3>
        <div className="hairline flex-1" aria-hidden />
      </div>
      <div className="grid gap-3 lg:grid-cols-2">
        {/* WhatsApp — one channel identity system (ChannelTile); status lives in the StatusBadge */}
        <section className="rounded-xl border border-border bg-card elev-1" aria-label={t("whatsapp")}>
          <div className="p-4">
            <div className="flex items-start gap-3">
              <ChannelTile channel="WHATSAPP" size={40} />
              <div className="min-w-0 flex-1">
                <div className="flex flex-wrap items-center gap-2">
                  <h4 id="wa-channel-heading" tabIndex={-1} className="rounded-sm text-[14px] font-semibold focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">{t("whatsapp")}</h4>
                  <StatusBadge status={wa?.status ?? "DISCONNECTED"} />
                </div>
                <p className="mt-1 text-[13px] leading-relaxed text-muted-foreground">{t("chWhatsappDesc")}</p>
              </div>
            </div>

            {wa && wa.status === "DISCONNECTED" ? (
              /* Dead record — muted context only: no live "Linked as", no "Last sync — Never". */
              (wa.phone || wa.accountName) && (
                <div className="mt-3 overflow-hidden rounded-lg border border-border divide-y divide-border">
                  <div className="flex items-center justify-between gap-3 px-3 py-2 text-[12px]">
                    <span className="shrink-0 text-muted-foreground">{PREVIOUSLY_LINKED[lang]}</span>
                    <span dir="ltr" className="tnum min-w-0 truncate text-muted-foreground">
                      {wa.phone ?? wa.accountName}
                    </span>
                  </div>
                </div>
              )
            ) : wa && (
              <div className="mt-3 overflow-hidden rounded-lg border border-border divide-y divide-border">
                {(wa.phone || wa.accountName) && (
                  <div className="flex items-center justify-between gap-3 px-3 py-2 text-[12px]">
                    <span className="shrink-0 text-muted-foreground">{t("linkedAs")}</span>
                    <span dir="ltr" className="tnum min-w-0 truncate font-medium text-foreground/85">
                      {wa.phone ?? wa.accountName}
                    </span>
                  </div>
                )}
                <div className="flex items-center justify-between gap-3 px-3 py-2 text-[12px]">
                  <span className="shrink-0 text-muted-foreground">{t("lastSync")}</span>
                  <span className="tnum min-w-0 truncate text-foreground/85">{wa.lastSyncAt ? fmtTime(wa.lastSyncAt, lang) : t("never")}</span>
                </div>
                {wa.status === "ERROR" && wa.lastError && (
                  <div className="px-3 py-2">
                    <p role="alert" className="text-[11.5px] leading-relaxed text-destructive break-words">
                      {friendlyConnError(wa.lastError, t)}
                    </p>
                  </div>
                )}
              </div>
            )}

            <div className="mt-4 flex flex-wrap items-center gap-2">
              {offlineBanner && (
                <Button size="sm" className="press h-8 gap-1.5 text-[12px] max-sm:h-11" disabled aria-describedby="connect-offline-hint-wa">
                  <Link2 className="h-3.5 w-3.5" aria-hidden /> {t("connect")}
                </Button>
              )}
              {!offlineBanner && (!wa || wa.status === "DISCONNECTED" || wa.status === "ERROR") && (
                <Button size="sm" className="press h-8 gap-1.5 text-[12px] max-sm:h-11" disabled={busy} onClick={() => void connectWhatsApp()}>
                  {busy ? <InlineSpinner className="h-3.5 w-3.5" /> : <Link2 className="h-3.5 w-3.5" aria-hidden />}
                  {wa?.status === "ERROR" ? t("reconnect") : t("connect")}
                </Button>
              )}
              {!offlineBanner && wa?.status === "LINKING" && (
                <Button size="sm" variant="outline" className="press h-8 gap-1.5 text-[12px] max-sm:h-11" onClick={() => setWaDialogFor(wa.id)}>
                  <QrCode className="h-3.5 w-3.5" aria-hidden /> {t("continueLabel")}
                </Button>
              )}
              {/* Verify the pipe at click time — live runtime state, watched count, last activity. */}
              {wa?.status === "CONNECTED" && (
                <Button
                  size="sm"
                  variant="outline"
                  className="press h-8 gap-1.5 text-[12px] max-sm:h-11"
                  disabled={checkingId === wa.id}
                  onClick={() => void checkConnection(wa)}
                >
                  {checkingId === wa.id ? <InlineSpinner className="h-3.5 w-3.5" /> : <Activity className="h-3.5 w-3.5" aria-hidden />}
                  {t("checkConnection")}
                </Button>
              )}
              {/* Live/broken states: Disconnect stops the link but keeps the record for relink. */}
              {(wa?.status === "CONNECTED" || wa?.status === "LINKING") && (
                <Button
                  size="sm"
                  variant="ghost"
                  className="press h-8 gap-1.5 text-[12px] max-sm:h-11 text-destructive hover:text-destructive"
                  disabled={busy}
                  onClick={() => setConfirmFor(wa)}
                >
                  <Unlink className="h-3.5 w-3.5" aria-hidden /> {t("disconnect")}
                </Button>
              )}
              {/* Dead rows get a quiet destructive out — removes the record for good. */}
              {(wa?.status === "DISCONNECTED" || wa?.status === "ERROR") && (
                <Button
                  size="sm"
                  variant="ghost"
                  className="press h-8 gap-1.5 text-[12px] max-sm:h-11 text-muted-foreground hover:text-destructive"
                  disabled={busy}
                  onClick={() => setRemoveFor(wa)}
                >
                  <Trash2 className="h-3.5 w-3.5" aria-hidden /> {REMOVE_CHANNEL[lang]}
                </Button>
              )}
            </div>
            {offlineBanner && (
              <p id="connect-offline-hint-wa" className="mt-2 text-[12px] leading-relaxed text-muted-foreground">
                {t("connectOfflineHint")}
              </p>
            )}
          </div>
        </section>

        {/* Telegram — one channel identity system (ChannelTile); status lives in the StatusBadge */}
        <section className="rounded-xl border border-border bg-card elev-1" aria-label={t("telegram")}>
          <div className="p-4">
            <div className="flex items-start gap-3">
              <ChannelTile channel="TELEGRAM" size={40} />
              <div className="min-w-0 flex-1">
                <div className="flex flex-wrap items-center gap-2">
                  <h4 id="tg-channel-heading" tabIndex={-1} className="rounded-sm text-[14px] font-semibold focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">{t("telegram")}</h4>
                  <StatusBadge status={tg?.status ?? "DISCONNECTED"} />
                </div>
                <p className="mt-1 text-[13px] leading-relaxed text-muted-foreground">{t("chTelegramDesc")}</p>
              </div>
            </div>

            {tg && tg.status === "DISCONNECTED" ? (
              /* Dead record — muted context only: no live "Linked as", no "Last sync — Never". */
              tg.accountName && (
                <div className="mt-3 overflow-hidden rounded-lg border border-border divide-y divide-border">
                  <div className="flex items-center justify-between gap-3 px-3 py-2 text-[12px]">
                    <span className="shrink-0 text-muted-foreground">{PREVIOUSLY_LINKED[lang]}</span>
                    <span dir="ltr" className="min-w-0 truncate text-muted-foreground">
                      {tg.accountName}
                    </span>
                  </div>
                </div>
              )
            ) : tg && (
              <div className="mt-3 overflow-hidden rounded-lg border border-border divide-y divide-border">
                {tg.accountName && (
                  <div className="flex items-center justify-between gap-3 px-3 py-2 text-[12px]">
                    <span className="shrink-0 text-muted-foreground">{t("linkedAs")}</span>
                    <span dir="ltr" className="min-w-0 truncate font-medium text-foreground/85">
                      {tg.accountName}
                    </span>
                  </div>
                )}
                <div className="flex items-center justify-between gap-3 px-3 py-2 text-[12px]">
                  <span className="shrink-0 text-muted-foreground">{t("lastSync")}</span>
                  <span className="tnum min-w-0 truncate text-foreground/85">{tg.lastSyncAt ? fmtTime(tg.lastSyncAt, lang) : t("never")}</span>
                </div>
                {tg.status === "ERROR" && tg.lastError && (
                  <div className="px-3 py-2">
                    <p role="alert" className="text-[11.5px] leading-relaxed text-destructive break-words">
                      {friendlyTgError(friendlyConnError(tg.lastError, t) ?? "", lang)}
                    </p>
                  </div>
                )}
              </div>
            )}

            <div className="mt-4 flex flex-wrap items-center gap-2">
              {offlineBanner && (
                <Button size="sm" className="press h-8 gap-1.5 text-[12px] max-sm:h-11" disabled aria-describedby="connect-offline-hint-tg">
                  <Link2 className="h-3.5 w-3.5" aria-hidden /> {t("connect")}
                </Button>
              )}
              {!offlineBanner && (!tg || tg.status !== "CONNECTED") && (
                <Button size="sm" className="press h-8 gap-1.5 text-[12px] max-sm:h-11" disabled={busy} onClick={() => setTgDialogOpen(true)}>
                  <Link2 className="h-3.5 w-3.5" aria-hidden /> {tg?.status === "ERROR" ? t("reconnect") : t("connect")}
                </Button>
              )}
              {/* Verify the pipe at click time — live runtime state, watched count, last activity. */}
              {tg?.status === "CONNECTED" && (
                <Button
                  size="sm"
                  variant="outline"
                  className="press h-8 gap-1.5 text-[12px] max-sm:h-11"
                  disabled={checkingId === tg.id}
                  onClick={() => void checkConnection(tg)}
                >
                  {checkingId === tg.id ? <InlineSpinner className="h-3.5 w-3.5" /> : <Activity className="h-3.5 w-3.5" aria-hidden />}
                  {t("checkConnection")}
                </Button>
              )}
              {/* Live/broken states: Disconnect stops the link but keeps the record for relink. */}
              {(tg?.status === "CONNECTED" || tg?.status === "LINKING") && (
                <Button
                  size="sm"
                  variant="ghost"
                  className="press h-8 gap-1.5 text-[12px] max-sm:h-11 text-destructive hover:text-destructive"
                  disabled={busy}
                  onClick={() => setConfirmFor(tg)}
                >
                  <Unlink className="h-3.5 w-3.5" aria-hidden /> {t("disconnect")}
                </Button>
              )}
              {/* Dead rows get a quiet destructive out — removes the record for good. */}
              {(tg?.status === "DISCONNECTED" || tg?.status === "ERROR") && (
                <Button
                  size="sm"
                  variant="ghost"
                  className="press h-8 gap-1.5 text-[12px] max-sm:h-11 text-muted-foreground hover:text-destructive"
                  disabled={busy}
                  onClick={() => setRemoveFor(tg)}
                >
                  <Trash2 className="h-3.5 w-3.5" aria-hidden /> {REMOVE_CHANNEL[lang]}
                </Button>
              )}
            </div>
            {offlineBanner && (
              <p id="connect-offline-hint-tg" className="mt-2 text-[12px] leading-relaxed text-muted-foreground">
                {t("connectOfflineHint")}
              </p>
            )}
          </div>
        </section>
      </div>

      {/* How ingestion works — reference material, collapsed by default.
          Native <details> keeps it keyboard-operable and out of the way. */}
      <details className="group mt-6">
        <summary className="flex cursor-pointer select-none list-none items-center gap-2.5 rounded-md py-1 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/50 [&::-webkit-details-marker]:hidden">
          <span className={cn(eyebrowClass(lang), "transition-colors group-hover:text-foreground")}>
            {HOW_INGESTION[lang]}
          </span>
          <span className="hairline flex-1" aria-hidden />
          <ChevronDown
            className="h-3.5 w-3.5 shrink-0 text-muted-foreground transition-transform duration-200 group-open:rotate-180"
            aria-hidden
          />
        </summary>
        <ol className="mt-3 grid gap-3 md:grid-cols-3">
          {PIPELINE_STEPS.map((step, i) => (
            <li key={step.num} className="relative rounded-xl border border-border bg-card elev-1 p-4">
              <div className="flex items-center justify-between">
                <span aria-hidden className="tnum font-mono text-[11px] font-semibold text-muted-foreground">
                  {localDigits(lang, step.num)}
                </span>
                {i < PIPELINE_STEPS.length - 1 && (
                  <span aria-hidden className="hidden text-muted-foreground/40 md:block">
                    <ArrowRight className="h-3.5 w-3.5 rtl:-scale-x-100" />
                  </span>
                )}
              </div>
              <p className="mt-2 text-[13px] font-medium text-foreground">{step.title[lang]}</p>
              <p className="mt-1 text-[11.5px] leading-relaxed text-muted-foreground">{step.desc[lang]}</p>
            </li>
          ))}
        </ol>
      </details>

      {/* Watched sources — one card per connected channel */}
      {connections
        .filter((c) => c.status === "CONNECTED")
        .map((c) => (
          <div key={c.id} className="mt-6">
            <SourcesCard connection={c} t={t} lang={lang} />
          </div>
        ))}

      {/* Loading */}
      {loading && !data && <LoadingCards count={2} className="mt-6 grid gap-3 lg:grid-cols-2" />}

      {/* Disconnect confirmation */}
      <AlertDialog open={confirmFor !== null} onOpenChange={(v) => (!v ? setConfirmFor(null) : undefined)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>{t("disconnectConfirmTitle")}</AlertDialogTitle>
            <AlertDialogDescription>{t("disconnectConfirmBody")}</AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel className="max-sm:h-11" disabled={busy}>{t("cancel")}</AlertDialogCancel>
            <AlertDialogAction
              variant="destructive-solid"
              className="press max-sm:h-11"
              disabled={busy}
              onClick={(e) => {
                e.preventDefault();
                if (confirmFor) void disconnect(confirmFor);
              }}
            >
              {t("disconnect")}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      {/* Remove channel confirmation — the record is deleted, spelled out bilingually. */}
      <AlertDialog open={removeFor !== null} onOpenChange={(v) => (!v ? setRemoveFor(null) : undefined)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>{REMOVE_CONFIRM_TITLE[lang]}</AlertDialogTitle>
            <AlertDialogDescription>{REMOVE_CONFIRM_BODY[lang]}</AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel className="max-sm:h-11" disabled={busy}>{t("cancel")}</AlertDialogCancel>
            <AlertDialogAction
              variant="destructive-solid"
              className="press max-sm:h-11"
              disabled={busy}
              onClick={(e) => {
                e.preventDefault();
                if (removeFor) void removeChannel(removeFor);
              }}
            >
              {busy ? <InlineSpinner className="h-3.5 w-3.5" /> : <Trash2 className="h-3.5 w-3.5" aria-hidden />} {REMOVE_CHANNEL[lang]}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      {/* Link dialogs */}
      {waDialogFor && (
        <WaLinkDialog
          connectionId={waDialogFor}
          open
          t={t}
          onClose={() => setWaDialogFor(null)}
          onConnected={() => void load()}
        />
      )}
      <TgLinkDialog
        open={tgDialogOpen}
        t={t}
        onClose={() => {
          setTgDialogOpen(false);
          void load();
        }}
        onConnected={() => void load()}
      />
    </PageContainer>
  );
}
import { useResourceRefresh } from "@/lib/use-refresh-stream";
