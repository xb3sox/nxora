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
import { makeT, type Lang } from "@/lib/i18n";
import { api } from "@/lib/api-client";
import { cn } from "@/lib/utils";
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
import { EmptyState, ErrorState, InlineSpinner, Segmented, StatTile, ViewHeader } from "../shared";
import {
  ArrowRight,
  Check,
  ChevronDown,
  Clock,
  Copy,
  Eye,
  EyeOff,
  MessageCircle,
  RefreshCcw,
  Search,
  Send,
  Smartphone,
  QrCode,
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

type T = ReturnType<typeof makeT>;

/** View-scoped bilingual summary for the collapsible ingestion explainer. */
const HOW_INGESTION: Record<Lang, string> = {
  en: "How ingestion works",
  ar: "كيف يعمل الالتقاط",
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

/* ============================ status pill ============================ */

function StatusPill({ status, t }: { status: LinkStatus; t: T }) {
  const label: Record<LinkStatus, string> = {
    DISCONNECTED: t("statusDisconnected"),
    LINKING: t("statusLinking"),
    CONNECTED: t("statusConnected"),
    ERROR: t("statusError"),
  };
  const style: Record<LinkStatus, string> = {
    DISCONNECTED: "bg-muted text-muted-foreground border-border",
    LINKING: "bg-amber-500/10 text-amber-700 dark:text-amber-400 border-amber-500/25",
    CONNECTED: "bg-emerald-600/10 text-emerald-700 dark:text-emerald-400 border-emerald-600/25",
    ERROR: "bg-destructive/10 text-destructive border-destructive/25",
  };
  return (
    <Badge variant="outline" className={`text-[11px] font-medium gap-1.5 ${style[status]}`}>
      <span
        className={`h-1.5 w-1.5 rounded-full ${
 status === "CONNECTED"
            ? "bg-emerald-600"
            : status === "LINKING"
              ? "bg-amber-500 motion-safe:animate-pulse"
              : status === "ERROR"
                ? "bg-destructive"
                : "bg-muted-foreground/50"
        }`}
        aria-hidden
      />
      {label[status]}
    </Badge>
  );
}

/* ============================ WhatsApp link dialog ============================ */

function WaLinkDialog({
  connectionId,
  open,
  t,
  lang,
  onClose,
  onConnected,
}: {
  connectionId: string;
  open: boolean;
  t: T;
  lang: Lang;
  onClose: () => void;
  onConnected: () => void;
}) {
  const { toast } = useToast();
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
    const sock = io("/?XTransformPort=3031", SOCKET_OPTS);
    sock.on("connect", () => {
      if (disposed) return;
      socketOk = true;
      sock.emit("subscribe", connectionId);
      stopPolling();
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
      toast({ title: t("errorTitle"), description: t("sourcesLoadFailed"), variant: "destructive" });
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
      <DialogContent className="sm:max-w-md" aria-describedby={undefined}>
        {connected ? (
          <div className="flex flex-col items-center py-6 text-center" role="status">
            <span className="flex h-14 w-14 animate-scale-in items-center justify-center rounded-full bg-emerald-600/12 ring-1 ring-emerald-600/30">
              <Check className="h-7 w-7 text-emerald-700 dark:text-emerald-400" aria-hidden />
            </span>
            <DialogHeader className="mt-4 items-center space-y-1.5">
              <DialogTitle className="text-[15px]">{t("waLinkedTitle")}</DialogTitle>
              <DialogDescription className="text-[12.5px] leading-relaxed max-w-xs">
                {t("waLinkedBody")}
              </DialogDescription>
            </DialogHeader>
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
              options={[
                { value: "qr" as const, label: t("waQrTab"), icon: QrCode },
                { value: "phone" as const, label: t("waPhoneTab"), icon: Smartphone },
              ]}
            />

            {(lastError || inlineError) && (
              <p role="alert" className="rounded-lg border border-destructive/25 bg-destructive/[0.05] px-3 py-2 text-[12px] text-destructive break-words">
                {inlineError ?? lastError}
              </p>
            )}

            {mode === "qr" ? (
              <div className="flex flex-col items-center gap-3">
                {/* QR plate with scanner viewfinder ticks — static glow only, never motion near a scannable code */}
                <div className="relative">
                  <span aria-hidden className="absolute inset-5 rounded-full bg-emerald-600/10 blur-2xl" />
                  <span aria-hidden className="absolute -left-2 -top-2 h-5 w-5 rounded-tl-lg border-l-2 border-t-2 border-emerald-600/60" />
                  <span aria-hidden className="absolute -right-2 -top-2 h-5 w-5 rounded-tr-lg border-r-2 border-t-2 border-emerald-600/60" />
                  <span aria-hidden className="absolute -bottom-2 -left-2 h-5 w-5 rounded-bl-lg border-b-2 border-l-2 border-emerald-600/60" />
                  <span aria-hidden className="absolute -bottom-2 -right-2 h-5 w-5 rounded-br-lg border-b-2 border-r-2 border-emerald-600/60" />
                  <div className="relative flex h-[260px] w-[260px] items-center justify-center overflow-hidden rounded-xl border border-border bg-white ring-1 ring-inset ring-foreground/5">
                    {qrLoading ? (
                      <Skeleton className="h-full w-full rounded-xl" />
                    ) : qr && !qrExpired ? (
                      <Image
                        src={qr.dataUrl}
                        alt={t("waQrTab")}
                        width={244}
                        height={244}
                        unoptimized
                        className="h-[244px] w-[244px]"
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
 ? "border-amber-500/30 bg-amber-500/[0.09] text-amber-700 dark:text-amber-400"
                        : "border-border bg-muted/50 text-muted-foreground"
                    }`}
                    aria-live="off"
                  >
                    <Clock className="h-3 w-3" aria-hidden />
                    {t("qrExpiresIn")} {secondsLeft}
                    {t("secondsShort")}
                  </p>
                )}
                <Button variant="outline" size="sm" className="h-8 gap-1.5 text-[12px]" onClick={() => void fetchQrRef.current()}>
                  <RefreshCcw className="h-3.5 w-3.5" aria-hidden /> {t("qrRefresh")}
                </Button>
                <p className="text-[12px] text-muted-foreground text-center leading-relaxed max-w-xs">{t("waQrHint")}</p>
              </div>
            ) : (
              <div className="flex flex-col gap-3">
                <div className="space-y-1.5">
                  <Label htmlFor="wa-phone" className="text-[12px]">{t("waPhoneLabel")}</Label>
                  <div className="flex gap-2">
                    <Input
                      id="wa-phone"
                      dir="ltr"
                      inputMode="tel"
                      placeholder={t("waPhonePlaceholder")}
                      value={phone}
                      onChange={(e) => setPhone(e.target.value)}
                      className="font-tnum text-start"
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
                    <p className="text-[11.5px] uppercase tracking-wide text-emerald-700 dark:text-emerald-400 font-medium">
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
                      <span className="tnum relative z-10 flex h-[19px] w-[19px] shrink-0 items-center justify-center rounded-full border border-border bg-card text-[10px] font-semibold text-muted-foreground">
                        {i + 1}
                      </span>
                      <span className="pt-0.5 text-[12.5px] leading-relaxed text-muted-foreground">{s}</span>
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
  const [token, setToken] = React.useState("");
  const [showToken, setShowToken] = React.useState(false);
  const [phase, setPhase] = React.useState<"input" | "watching" | "linked">("input");
  const [inlineError, setInlineError] = React.useState<string | null>(null);
  const [accountName, setAccountName] = React.useState<string | null>(null);
  const [watchId, setWatchId] = React.useState<string | null>(null);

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
      setInlineError(message);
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

    sock = io("/?XTransformPort=3031", SOCKET_OPTS);
    sock.on("connect", () => sock?.emit("subscribe", watchId));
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
  }, [open, watchId, phase, t]);

  const submit = async () => {
    setInlineError(null);
    setPhase("watching");
    try {
      const d = await api<{ connection: { id: string } }>("/api/connections", {
        method: "POST",
        json: { provider: "TELEGRAM_BOT", token: token.trim() },
      });
      setWatchId(d.connection.id);
    } catch (e) {
      setInlineError(e instanceof Error ? e.message : String(e));
      setPhase("input");
    }
  };

  const steps = [t("tgStep1"), t("tgStep2"), t("tgStep3")];

  return (
    <Dialog open={open} onOpenChange={(v) => (!v ? onClose() : undefined)}>
      <DialogContent className="sm:max-w-md" aria-describedby={undefined}>
        {phase === "linked" ? (
          <div className="flex flex-col items-center py-6 text-center" role="status">
            <span className="flex h-14 w-14 animate-scale-in items-center justify-center rounded-full bg-emerald-600/12 ring-1 ring-emerald-600/30">
              <Check className="h-7 w-7 text-emerald-700 dark:text-emerald-400" aria-hidden />
            </span>
            <DialogHeader className="mt-4 items-center space-y-1.5">
              <DialogTitle className="text-[15px]">{t("tgLinkedTitle")}</DialogTitle>
              <DialogDescription className="text-[12.5px] leading-relaxed max-w-xs">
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
                  <span className="tnum relative z-10 flex h-[19px] w-[19px] shrink-0 items-center justify-center rounded-full border border-border bg-card text-[10px] font-semibold text-muted-foreground">
                    {i + 1}
                  </span>
                  <span className="pt-0.5 text-[12.5px] leading-relaxed text-muted-foreground">{s}</span>
                </li>
              ))}
            </ol>

            <div className="space-y-1.5">
              <Label htmlFor="tg-token" className="text-[12px]">{t("tgTokenLabel")}</Label>
              <div className="flex gap-2">
                <div className="relative flex-1">
                  <Input
                    id="tg-token"
                    type={showToken ? "text" : "password"}
                    dir="ltr"
                    autoComplete="off"
                    placeholder={t("tgTokenPlaceholder")}
                    value={token}
                    onChange={(e) => setToken(e.target.value)}
                    className="pe-10 font-mono text-[12px]"
                    onKeyDown={(e) => {
                      if (e.key === "Enter" && token.trim().length > 20 && phase !== "watching") void submit();
                    }}
                  />
                  <button
                    type="button"
                    onClick={() => setShowToken((v) => !v)}
                    className="absolute end-2 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground"
                    aria-label={showToken ? t("hide") : t("reveal")}
                  >
                    {showToken ? <EyeOff className="h-4 w-4" aria-hidden /> : <Eye className="h-4 w-4" aria-hidden />}
                  </button>
                </div>
                <Button className="gap-1.5 shrink-0" disabled={token.trim().length <= 20 || phase === "watching"} onClick={() => void submit()}>
                  {phase === "watching" ? <InlineSpinner className="h-4 w-4" /> : <Send className="h-4 w-4" aria-hidden />}
                  {t("linkBot")}
                </Button>
              </div>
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

  const load = React.useCallback(
    async (withSync: boolean) => {
      if (withSync) setSyncing(true);
      else setLoading(true);
      setError(null);
      try {
        const d = await api<{ sources: SourceRow[] }>(
          `/api/connections/${connection.id}/sources${withSync ? "?sync=1" : ""}`
        );
        setSources(d.sources);
      } catch (e) {
        setError(e instanceof Error ? e.message : String(e));
      } finally {
        setSyncing(false);
        setLoading(false);
      }
    },
    [connection.id]
  );

  React.useEffect(() => {
    // Initial load reads the stored list only — a network sync happens when the
    // user presses "Sync chats", not on every visit.
    void load(false);
  }, [load]);

  // Live message-activity bumps straight from the connector service.
  React.useEffect(() => {
    const sock = io("/?XTransformPort=3031", SOCKET_OPTS);
    sock.on("connect", () => sock.emit("subscribe", connection.id));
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
    <section className="rounded-xl border border-border bg-card" aria-label={t("watchedTitle")}>
      <div className="flex flex-wrap items-center justify-between gap-3 p-4">
        <div className="min-w-0">
          <h3 className="flex items-center gap-2 text-[14px] font-semibold">
            {connection.provider === "WHATSAPP" ? (
              <MessageCircle className="h-4 w-4 text-emerald-700 dark:text-emerald-400" aria-hidden />
            ) : (
              <Send className="h-4 w-4 text-primary" aria-hidden />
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
          <Button variant="outline" size="sm" className="press h-8 gap-1.5 text-[12px]" disabled={syncing} onClick={() => void load(true)}>
            {syncing ? <InlineSpinner className="h-3.5 w-3.5" /> : <RefreshCcw className="h-3.5 w-3.5" aria-hidden />}
            {syncing ? t("syncing") : t("syncChats")}
          </Button>
        </div>
      </div>

      <Separator />

      <div className="p-4">
        {loading ? (
          <div className="space-y-2" role="status">
            {Array.from({ length: 4 }).map((_, i) => (
              <Skeleton key={i} className="h-12 w-full rounded-lg" style={{ opacity: 1 - i * 0.15 }} />
            ))}
          </div>
        ) : error ? (
          <ErrorState title={t("errorTitle")} message={error} onRetry={() => void load(false)} retryLabel={t("retry")} />
        ) : (sources ?? []).length === 0 ? (
          <EmptyState
            icon={connection.provider === "WHATSAPP" ? MessageCircle : Send}
            title={t("emptyTitle")}
            sub={connection.provider === "WHATSAPP" ? t("watchedEmptyWa") : t("watchedEmptyTg")}
            action={
              <Button variant="outline" size="sm" className="press h-8 gap-1.5 text-[12px]" onClick={() => void load(true)}>
                <RefreshCcw className="h-3.5 w-3.5" aria-hidden /> {t("syncChats")}
              </Button>
            }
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
                className="h-9 ps-8 text-[12.5px]"
              />
            </div>
            {filtered.length === 0 ? (
              <p className="py-6 text-center text-[12.5px] text-muted-foreground">{t("watchedEmptyFiltered")}</p>
            ) : (
              <div className="nexora-scroll max-h-96 overflow-y-auto -mx-1 px-1">
                <ul className="divide-y divide-border">
                  {filtered.map((s) => (
                    <li key={s.id} className="flex items-center gap-3 rounded-lg px-2 py-2.5 transition-colors hover:bg-muted/40">
                      {/* watch-state dot — teal while the source feeds the pipeline */}
                      <span
                        aria-hidden
                        className={cn("size-1.5 shrink-0 rounded-full", s.enabled ? "bg-emerald-600" : "bg-muted-foreground/35")}
                      />
                      <div className={`min-w-0 flex-1 ${s.enabled ? "" : "opacity-50"}`}>
                        <div className="flex items-center gap-2">
                          <p className="truncate text-[13px] font-medium">{s.name}</p>
                          <Badge
                            variant="outline"
                            className={`shrink-0 text-[10px] font-normal ${
 connection.provider === "WHATSAPP"
                                ? "border-emerald-600/25 bg-emerald-600/10 text-emerald-700 dark:text-emerald-400"
                                : "border-sky-600/25 bg-sky-600/10 text-sky-700 dark:text-sky-400"
                            }`}
                          >
                            {s.type === "GROUP" ? t("typeGroup") : t("typeDm")}
                          </Badge>
                        </div>
                        {/* last-message time only — the ingestion mode lives in the Select */}
                        <p className="mt-0.5 truncate text-[11.5px] text-muted-foreground">
                          {t("lastMessage")}: {fmtTime(s.lastMessageAt, lang)}
                        </p>
                      </div>
                      <Select
                        value={s.mode}
                        onValueChange={(v) => void patch(s.id, { mode: v as SourceMode })}
                        disabled={!s.enabled}
                      >
                        <SelectTrigger size="sm" className="w-[132px] shrink-0 text-[12px]" aria-label={t("watchedTitle")}>
                          <SelectValue />
                        </SelectTrigger>
                        <SelectContent>
                          <SelectItem value="ALL" className="text-[12.5px]">{t("modeAll")}</SelectItem>
                          <SelectItem value="MENTIONS" className="text-[12.5px]">{t("modeMentions")}</SelectItem>
                          <SelectItem value="SUMMARY" className="text-[12.5px]">{t("modeSummary")}</SelectItem>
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
  const [busy, setBusy] = React.useState(false);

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
    void load();
  }, [load]);

  const dialogBusy = waDialogFor !== null || tgDialogOpen || confirmFor !== null;
  React.useEffect(() => {
    if (dialogBusy) return;
    const timer = setInterval(() => void load(), 20000);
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

  const connections = data?.connections ?? [];
  const wa = connections.find((c) => c.provider === "WHATSAPP") ?? null;
  const tg = connections.find((c) => c.provider === "TELEGRAM_BOT") ?? null;
  const stats = data?.stats ?? null;
  const connectedCount = connections.filter((c) => c.status === "CONNECTED").length;

  const offlineBanner = !online && !loading;

  return (
    <div className="mx-auto w-full max-w-[1600px] p-4 md:p-6">
      <ViewHeader
        title={t("channelsSection")}
        sub={t("channelsSub")}
        action={
          <Button variant="outline" size="sm" className="press h-8 shrink-0 gap-1.5 text-[12px]" onClick={() => void load()}>
            <RefreshCcw className="h-3.5 w-3.5" aria-hidden /> {t("refresh")}
          </Button>
        }
      />

      {serviceOffline && error && (
        <div className="mt-4">
          <ErrorState title={t("serviceOfflineTitle")} message={t("serviceOfflineMsg")} onRetry={() => void load()} retryLabel={t("retry")} />
        </div>
      )}
      {!serviceOffline && error && (
        <div className="mt-4">
          <ErrorState message={error} onRetry={() => void load()} retryLabel={t("retry")} />
        </div>
      )}

      {/* Health tiles */}
      <div className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <StatTile
          label={t("statChannels")}
          value={stats ? stats.connections : "—"}
          hint={stats ? `${connectedCount} ${t("connectedShort")}` : undefined}
          icon={Send}
          tone="positive"
          loading={loading || (!data && !error)}
        />
        <StatTile
          label={t("statWatched")}
          value={stats ? stats.watchedSources : "—"}
          icon={Search}
          tone="neutral"
          loading={loading || (!data && !error)}
        />
        <StatTile
          label={t("statIngested24h")}
          value={stats ? stats.ingested24h : "—"}
          icon={MessageCircle}
          tone="attention"
          loading={loading || (!data && !error)}
        />
        <StatTile
          label={t("statPipeline")}
          value={stats ? stats.pipeline.pending : "—"}
          hint={stats ? (stats.pipeline.working ? t("processing") : t("pipelineIdle")) : undefined}
          icon={RefreshCcw}
          tone="positive"
          loading={loading || (!data && !error)}
          onClick={stats ? () => setView("inbox") : undefined}
        />
      </div>

      {/* Channels */}
      <div className="mt-7 mb-3 flex items-center gap-2.5">
        <h3 className="text-[11px] font-semibold uppercase tracking-[0.14em] text-muted-foreground">{t("channelsSection")}</h3>
        <div className="hairline flex-1" aria-hidden />
      </div>
      <div className="grid gap-4 lg:grid-cols-2">
        {/* WhatsApp */}
        <section
          className={cn(
            "relative overflow-hidden rounded-xl border border-border bg-card",
            wa?.status === "CONNECTED" && "ring-1 ring-emerald-600/25"
          )}
          aria-label={t("whatsapp")}
        >
          {/* provider accent — a whisper of channel color along the top edge */}
          <span
            aria-hidden
            className={cn(
              "absolute inset-x-0 top-0 h-[2px] bg-gradient-to-r from-emerald-600/55 via-emerald-600/20 to-transparent transition-opacity duration-300",
              wa?.status === "CONNECTED" ? "opacity-100" : "opacity-40"
            )}
          />
          <div className="p-4">
            <div className="flex items-start gap-3">
              <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-emerald-600/10 text-emerald-700 dark:text-emerald-400 ring-1 ring-inset ring-emerald-600/25">
                <MessageCircle className="h-5 w-5" aria-hidden />
              </span>
              <div className="min-w-0 flex-1">
                <div className="flex flex-wrap items-center gap-2">
                  <h4 className="text-[14px] font-semibold">{t("whatsapp")}</h4>
                  {wa && <StatusPill status={wa.status} t={t} />}
                </div>
                <p className="mt-1 text-[12.5px] leading-relaxed text-muted-foreground">{t("chWhatsappDesc")}</p>
              </div>
            </div>

            {wa && (
              <div className="mt-3 overflow-hidden rounded-lg border border-border/70 divide-y divide-border/60">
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
                      {wa.lastError}
                    </p>
                  </div>
                )}
              </div>
            )}

            <div className="mt-4 flex items-center gap-2">
              {offlineBanner && (
                <TooltipProvider delayDuration={200}>
                  <Tooltip>
                    <TooltipTrigger asChild>
                      <span tabIndex={0}>
                        <Button size="sm" className="press h-8 gap-1.5 text-[12px]" disabled>
                          <Unlink className="h-3.5 w-3.5" aria-hidden /> {t("connect")}
                        </Button>
                      </span>
                    </TooltipTrigger>
                    <TooltipContent>{t("serviceOfflineTitle")}</TooltipContent>
                  </Tooltip>
                </TooltipProvider>
              )}
              {!offlineBanner && (!wa || wa.status === "DISCONNECTED" || wa.status === "ERROR") && (
                <Button size="sm" className="press h-8 gap-1.5 text-[12px]" disabled={busy} onClick={() => void connectWhatsApp()}>
                  {busy ? <InlineSpinner className="h-3.5 w-3.5" /> : <MessageCircle className="h-3.5 w-3.5" aria-hidden />}
                  {wa?.status === "ERROR" ? t("reconnect") : t("connect")}
                </Button>
              )}
              {!offlineBanner && wa?.status === "LINKING" && (
                <Button size="sm" variant="outline" className="press h-8 gap-1.5 text-[12px]" onClick={() => setWaDialogFor(wa.id)}>
                  <QrCode className="h-3.5 w-3.5" aria-hidden /> {t("continueLabel")}
                </Button>
              )}
              {(wa?.status === "CONNECTED" || wa?.status === "LINKING" || wa?.status === "ERROR") && (
                <Button
                  size="sm"
                  variant="ghost"
                  className="press h-8 gap-1.5 text-[12px] text-destructive hover:text-destructive"
                  disabled={busy}
                  onClick={() => setConfirmFor(wa)}
                >
                  <Unlink className="h-3.5 w-3.5" aria-hidden /> {t("disconnect")}
                </Button>
              )}
            </div>
          </div>
        </section>

        {/* Telegram */}
        <section
          className={cn(
            "relative overflow-hidden rounded-xl border border-border bg-card",
            tg?.status === "CONNECTED" && "ring-1 ring-primary/25"
          )}
          aria-label={t("telegram")}
        >
          {/* provider accent — a whisper of channel color along the top edge */}
          <span
            aria-hidden
            className={cn(
              "absolute inset-x-0 top-0 h-[2px] bg-gradient-to-r from-primary/55 via-primary/20 to-transparent transition-opacity duration-300",
              tg?.status === "CONNECTED" ? "opacity-100" : "opacity-40"
            )}
          />
          <div className="p-4">
            <div className="flex items-start gap-3">
              <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-sky-600/10 text-sky-700 dark:text-sky-400 ring-1 ring-inset ring-sky-600/25">
                <Send className="h-5 w-5" aria-hidden />
              </span>
              <div className="min-w-0 flex-1">
                <div className="flex flex-wrap items-center gap-2">
                  <h4 className="text-[14px] font-semibold">{t("telegram")}</h4>
                  {tg && <StatusPill status={tg.status} t={t} />}
                </div>
                <p className="mt-1 text-[12.5px] leading-relaxed text-muted-foreground">{t("chTelegramDesc")}</p>
              </div>
            </div>

            {tg && (
              <div className="mt-3 overflow-hidden rounded-lg border border-border/70 divide-y divide-border/60">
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
                      {tg.lastError}
                    </p>
                  </div>
                )}
              </div>
            )}

            <div className="mt-4 flex items-center gap-2">
              {offlineBanner && (
                <TooltipProvider delayDuration={200}>
                  <Tooltip>
                    <TooltipTrigger asChild>
                      <span tabIndex={0}>
                        <Button size="sm" className="press h-8 gap-1.5 text-[12px]" disabled>
                          <Unlink className="h-3.5 w-3.5" aria-hidden /> {t("connect")}
                        </Button>
                      </span>
                    </TooltipTrigger>
                    <TooltipContent>{t("serviceOfflineTitle")}</TooltipContent>
                  </Tooltip>
                </TooltipProvider>
              )}
              {!offlineBanner && (!tg || tg.status !== "CONNECTED") && (
                <Button size="sm" className="press h-8 gap-1.5 text-[12px]" disabled={busy} onClick={() => setTgDialogOpen(true)}>
                  <Send className="h-3.5 w-3.5" aria-hidden /> {tg?.status === "ERROR" ? t("reconnect") : t("connect")}
                </Button>
              )}
              {(tg?.status === "CONNECTED" || tg?.status === "LINKING" || tg?.status === "ERROR") && (
                <Button
                  size="sm"
                  variant="ghost"
                  className="press h-8 gap-1.5 text-[12px] text-destructive hover:text-destructive"
                  disabled={busy}
                  onClick={() => setConfirmFor(tg)}
                >
                  <Unlink className="h-3.5 w-3.5" aria-hidden /> {t("disconnect")}
                </Button>
              )}
            </div>
          </div>
        </section>
      </div>

      {/* How ingestion works — reference material, collapsed by default.
          Native <details> keeps it keyboard-operable and out of the way. */}
      <details className="group mt-7">
        <summary className="flex cursor-pointer select-none list-none items-center gap-2.5 rounded-md py-1 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/60 [&::-webkit-details-marker]:hidden">
          <span className="text-[11px] font-semibold uppercase tracking-[0.14em] text-muted-foreground transition-colors group-hover:text-foreground">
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
            <li key={step.num} className="relative rounded-xl border border-border bg-card p-4">
              <div className="flex items-center justify-between">
                <span aria-hidden className="tnum font-mono text-[11px] font-semibold text-muted-foreground/70">
                  {step.num}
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
          <div key={c.id} className="mt-4">
            <SourcesCard connection={c} t={t} lang={lang} />
          </div>
        ))}

      {/* Loading */}
      {loading && !data && (
        <div className="mt-6 space-y-3" role="status">
          <Skeleton className="h-36 w-full rounded-xl" />
          <Skeleton className="h-36 w-full rounded-xl" />
        </div>
      )}

      {/* Disconnect confirmation */}
      <AlertDialog open={confirmFor !== null} onOpenChange={(v) => (!v ? setConfirmFor(null) : undefined)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>{t("disconnectConfirmTitle")}</AlertDialogTitle>
            <AlertDialogDescription>{t("disconnectConfirmBody")}</AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>{t("cancel")}</AlertDialogCancel>
            <AlertDialogAction
              className="bg-destructive text-white hover:bg-destructive/90"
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

      {/* Link dialogs */}
      {waDialogFor && (
        <WaLinkDialog
          connectionId={waDialogFor}
          open
          t={t}
          lang={lang}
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
    </div>
  );
}
