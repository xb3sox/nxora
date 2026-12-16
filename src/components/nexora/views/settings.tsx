"use client";

import * as React from "react";
import { AnimatePresence, motion } from "framer-motion";
import { useNexora, type UserPrefs } from "@/lib/store";
import { makeT, biText, localDigits, type Lang } from "@/lib/i18n";
import { api } from "@/lib/api-client";
import { cn } from "@/lib/utils";
import { SPRINGS, springTransition, useMotionSafe } from "@/lib/motion";
import { UserAvatar, StatusBadge, LoadingRows, InlineSpinner, Segmented, ViewHeader, SectionTitle, EmptyState, ErrorState, PageContainer, actionTone, relativeTime, LoadMore } from "../shared";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Switch } from "@/components/ui/switch";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle, AlertDialogTrigger } from "@/components/ui/alert-dialog";
import { useTheme } from "next-themes";
import { useToast } from "@/hooks/use-toast";
import { Moon, Sun, Monitor, Languages, ScrollText, ChevronDown, PenLine, Webhook, Mic, FileText, MessageCircle, Send, Copy, RefreshCcw, Eye, EyeOff, CheckCircle2, CircleAlert, Check, ShieldCheck, Lock, Bot, Users, UserCircle, Bell, LogOut } from "lucide-react";

interface AuditEntry {
  id: string;
  userId: string;
  action: string;
  entity: string;
  entityId?: string | null;
  /** The server redacts sensitive meta before it leaves — treat as opaque. */
  meta?: unknown;
  createdAt: string;
  user: { id: string; name: string; nameAr?: string | null; hue: number };
}

/* ---------------- local bilingual strings (view-scoped) ---------------- */

const L = {
  automationGuide: { en: "Automation setup guide", ar: "دليل إعداد الأتمتة" },
  themeSystem: { en: "System", ar: "النظام" },
  copyEmail: { en: "Copy email", ar: "نسخ البريد الإلكتروني" },
  copiedCheck: { en: "Copied", ar: "تم النسخ" },
  title: { en: "Title", ar: "المسمى" },
  /* --- Security / active sessions (D20) --- */
  securitySub: {
    en: "Active sign-ins. Revoke anything that isn't you.",
    ar: "الجلسات النشطة. أنهِ أي جلسة ليست لك.",
  },
  thisDevice: { en: "This device", ar: "هذا الجهاز" },
  localIp: { en: "local", ar: "محلي" },
  signedInAt: { en: "Signed in", ar: "تسجيل الدخول" },
  lastActive: { en: "Last active", ar: "النشاط الأخير" },
  justNow: { en: "just now", ar: "الآن" },
  revoke: { en: "Revoke", ar: "إنهاء" },
  revokeAll: { en: "Revoke others", ar: "إنهاء الأخرى" },
  revokeAllTitle: { en: "Revoke other sessions?", ar: "إنهاء الجلسات الأخرى؟" },
  revokeAllBody: {
    en: "Every other signed-in device will need the access code to sign in again.",
    ar: "سيتعين على كل جهاز آخر إدخال رمز الدخول لتسجيل الدخول مجددًا.",
  },
  revokedToast: { en: "Session revoked", ar: "تم إنهاء الجلسة" },
  revokedCountToast: { en: "Sessions revoked", ar: "تم إنهاء الجلسات" },
  revokeFailed: { en: "Couldn't revoke the session", ar: "تعذّر إنهاء الجلسة" },
  sessionsLoadFailed: { en: "Couldn't load sessions", ar: "تعذّر تحميل الجلسات" },
} as const;

function lt(map: (typeof L)[keyof typeof L], lang: Lang): string {
  return map[lang];
}

/** Human, bilingual labels for every audit action the API emits — raw enums never reach the UI when we know the verb. */
const AUDIT_ACTION_LABELS: Record<string, Record<Lang, string>> = {
  "opportunity.create": { en: "Created opportunity", ar: "أنشأ فرصة" },
  "opportunity.update": { en: "Updated opportunity", ar: "حدّث فرصة" },
  "opportunity.delete": { en: "Deleted opportunity", ar: "حذف فرصة" },
  "opportunity.share": { en: "Shared opportunity", ar: "شارك فرصة" },
  "opportunity.unshare": { en: "Made opportunity private", ar: "جعل الفرصة خاصة" },
  "match.accepted": { en: "Accepted match", ar: "قبل مطابقة" },
  "match.dismissed": { en: "Dismissed match", ar: "استبعد مطابقة" },
  "evidence.create": { en: "Added evidence", ar: "أضاف دليلًا" },
  "evidence.verify": { en: "Verified evidence", ar: "وثّق دليلًا" },
  "evidence.delete": { en: "Deleted evidence", ar: "حذف دليلًا" },
  "inbox.capture": { en: "Captured item", ar: "التقط عنصرًا" },
  "inbox.extract": { en: "Extracted evidence", ar: "استخرج دليلًا" },
  "inbox.status": { en: "Updated capture", ar: "حدّث التقاطًا" },
  "inbox.delete": { en: "Deleted capture", ar: "حذف التقاطًا" },
  "session.signin": { en: "Signed in", ar: "سجّل الدخول" },
  "task.create": { en: "Created task", ar: "أنشأ مهمة" },
  "task.update": { en: "Updated task", ar: "حدّث مهمة" },
  "task.delete": { en: "Deleted task", ar: "حذف مهمة" },
  "deal.create": { en: "Created deal", ar: "أنشأ صفقة" },
  "deal.update": { en: "Updated deal", ar: "حدّث صفقة" },
  "deal.delete": { en: "Deleted deal", ar: "حذف صفقة" },
  "ledger.append": { en: "Added ledger entry", ar: "أضاف قيدًا إلى السجل" },
  "agreement.set": { en: "Set commission split", ar: "حدّد تقسيم العمولة" },
  "contact.create": { en: "Created contact", ar: "أنشأ جهة اتصال" },
  "contact.update": { en: "Updated contact", ar: "حدّث جهة اتصال" },
  "contact.delete": { en: "Deleted contact", ar: "حذف جهة اتصال" },
  "company.create": { en: "Created company", ar: "أنشأ شركة" },
  "introduction.request": { en: "Requested introduction", ar: "طلب تعريفًا" },
  "introduction.update": { en: "Updated introduction", ar: "حدّث طلب تعريف" },
  "connections.link": { en: "Linked channel", ar: "ربط قناة" },
  "connections.disconnect": { en: "Disconnected channel", ar: "فصل قناة" },
  "connections.remove": { en: "Removed channel", ar: "أزال قناة" },
  "ai.query": { en: "Asked Nexora AI", ar: "سأل المساعد الذكي" },
  "integrations.token.provisioned": { en: "Issued integration token", ar: "أصدر رمز التكامل" },
  "integrations.token.rotated": { en: "Rotated integration token", ar: "جدّد رمز التكامل" },
  "session.signout": { en: "Signed out", ar: "سجّل الخروج" },
  "session.revoke": { en: "Revoked session", ar: "أنهى جلسة" },
};

/* ---------------- copy-to-clipboard with check-icon morph (1.2s revert) ---------------- */

function CopyMorphButton({ value, label, className }: { value: string; label: string; className?: string }) {
  const { lang } = useNexora();
  const safe = useMotionSafe();
  const [copied, setCopied] = React.useState(false);
  const timer = React.useRef<ReturnType<typeof setTimeout> | null>(null);

  React.useEffect(() => {
    return () => {
      if (timer.current) clearTimeout(timer.current);
    };
  }, []);

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(value);
      setCopied(true);
      if (timer.current) clearTimeout(timer.current);
      timer.current = setTimeout(() => setCopied(false), 1200);
    } catch {
      /* clipboard unavailable — inline affordance stays quiet */
    }
  };

  const icon = copied ? <Check className="h-3.5 w-3.5 text-emerald-700 dark:text-emerald-400" aria-hidden /> : <Copy className="h-3.5 w-3.5" aria-hidden />;

  return (
    <button
      type="button"
      onClick={copy}
      aria-label={copied ? lt(L.copiedCheck, lang) : label}
      title={copied ? lt(L.copiedCheck, lang) : label}
      className={cn(
        "press grid size-9 shrink-0 place-items-center rounded-md border border-border bg-card elev-1 text-muted-foreground transition-colors hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/50 sm:size-7",
        className
      )}
    >
      {safe ? (
        <AnimatePresence mode="wait" initial={false}>
          <motion.span
            key={copied ? "check" : "copy"}
            initial={{ scale: 0.5, opacity: 0 }}
            animate={{ scale: 1, opacity: 1 }}
            exit={{ scale: 0.5, opacity: 0 }}
            transition={{ type: "spring", stiffness: SPRINGS.snappy.stiffness, damping: SPRINGS.snappy.damping }}
            className="grid place-items-center"
          >
            {icon}
          </motion.span>
        </AnimatePresence>
      ) : (
        icon
      )}
    </button>
  );
}

/* ================= Preferences (D19 — auto-save, zero buttons) ================= */

type PrefStatus = "idle" | "saving" | "saved";

/** Quiet save state in the section header — a fixed-width slot so the layout
 *  never shifts between idle/saving/saved. */
function SaveIndicator({ status, t }: { status: PrefStatus; t: ReturnType<typeof makeT> }) {
  const safe = useMotionSafe();
  return (
    <span role="status" aria-live="polite" className="flex w-[64px] shrink-0 items-center justify-end gap-1.5 text-[11.5px] font-medium text-muted-foreground">
      {status === "saving" && (
        <>
          <InlineSpinner className="h-3 w-3" />
          <span>{t("prefSaving")}</span>
        </>
      )}
      {status === "saved" &&
        (safe ? (
          <motion.span
            initial={{ opacity: 0, scale: 0.8 }}
            animate={{ opacity: 1, scale: 1 }}
            transition={springTransition(SPRINGS.snappy)}
            className="flex items-center gap-1.5"
          >
            <Check className="h-3.5 w-3.5 text-emerald-700 dark:text-emerald-400" aria-hidden />
            <span>{t("prefSaved")}</span>
          </motion.span>
        ) : (
          <span className="flex items-center gap-1.5">
            <Check className="h-3.5 w-3.5 text-emerald-700 dark:text-emerald-400" aria-hidden />
            <span>{t("prefSaved")}</span>
          </span>
        ))}
    </span>
  );
}

function PrefRow({
  icon: Icon,
  title,
  desc,
  control,
}: {
  icon?: React.ComponentType<{ className?: string }>;
  title: string;
  desc: string;
  control: React.ReactNode;
}) {
  return (
    <div className="flex flex-wrap items-center gap-3">
      {Icon && (
        <span className="grid size-8 shrink-0 place-items-center rounded-lg bg-muted" aria-hidden>
          <Icon className="h-4 w-4 text-muted-foreground" />
        </span>
      )}
      <div className="min-w-0 flex-1">
        <p className="text-[13px] font-medium">{title}</p>
        <p className="text-[11.5px] leading-relaxed text-muted-foreground">{desc}</p>
      </div>
      {/* Below sm the control wraps under its label — never squeezed beside it */}
      <div className="flex w-full shrink-0 items-center sm:w-auto">{control}</div>
    </div>
  );
}

/** Server-synced automation preferences. Every control saves itself —
 *  optimistic update → PATCH → "Saved" morph, rollback + destructive toast on
 *  failure. There is no Save button anywhere. Sections render in the standard
 *  view card (D24) — the same frame every other view uses. */
function PreferencesSection({ className }: { className?: string }) {
  const { lang, prefs, setPrefs } = useNexora();
  const t = makeT(lang);
  const { toast } = useToast();
  const [status, setStatus] = React.useState<PrefStatus>("idle");
  const fadeTimer = React.useRef<ReturnType<typeof setTimeout> | null>(null);
  // prefs === null means "still loading" OR "the shell's load failed" — the
  // skeleton cannot tell them apart, so this section retries on its own.
  const [prefsFailed, setPrefsFailed] = React.useState(false);
  const missing = prefs === null;

  /** Fetch only — every setState lands in a promise continuation (react-hooks
   *  v7 set-state-in-effect), so this is safe to call from an effect body. */
  const fetchPrefs = React.useCallback(() => {
    api<{ prefs: UserPrefs }>("/api/preferences")
      .then((d) => setPrefs(d.prefs))
      .catch(() => setPrefsFailed(true));
  }, [setPrefs]);

  const retryPrefs = React.useCallback(() => {
    setPrefsFailed(false);
    fetchPrefs();
  }, [fetchPrefs]);

  React.useEffect(() => {
    if (missing) fetchPrefs();
  }, [missing, fetchPrefs]);

  React.useEffect(() => {
    return () => {
      if (fadeTimer.current) clearTimeout(fadeTimer.current);
    };
  }, []);

  const save = async (patch: Partial<UserPrefs>) => {
    if (!prefs) return;
    const prev = prefs;
    setPrefs({ ...prev, ...patch }); // optimistic — the control responds instantly
    setStatus("saving");
    try {
      const d = await api<{ prefs: UserPrefs }>("/api/preferences", { method: "PATCH", json: patch });
      setPrefs(d.prefs);
      setStatus("saved");
      if (fadeTimer.current) clearTimeout(fadeTimer.current);
      fadeTimer.current = setTimeout(() => setStatus("idle"), 1800);
    } catch {
      setPrefs(prev); // rollback — the UI never claims a save that failed
      setStatus("idle");
      toast({ title: t("errorTitle"), description: t("prefSaveFailed"), variant: "destructive" });
    }
  };

  return (
    <section aria-label={t("prefsSection")} className={className ?? "rounded-xl border border-border bg-card elev-1 p-4"}>
      <SectionTitle title={t("prefsSection")} sub={t("prefsSub")} action={<SaveIndicator status={status} t={t} />} />
      {prefs === null ? (
        prefsFailed ? (
          <div className="mt-4">
            <ErrorState message={t("prefLoadFailed")} onRetry={retryPrefs} retryLabel={t("retry")} title={t("errorTitle")} />
          </div>
        ) : (
          <div className="mt-4">
            <LoadingRows rows={3} />
          </div>
        )
      ) : (
        <div className="mt-4 grid gap-4 lg:grid-cols-2">
            <PrefRow
              icon={RefreshCcw}
              title={t("prefAutoSync")}
              desc={t("prefAutoSyncDesc")}
              control={
                <Switch
                  checked={prefs.autoSyncSources}
                  onCheckedChange={(v) => void save({ autoSyncSources: v })}
                  aria-label={t("prefAutoSync")}
                />
              }
            />
            <PrefRow
              icon={MessageCircle}
              title={t("prefWatchMode")}
              desc={t("prefWatchModeDesc")}
              control={
                <Select
                  value={prefs.defaultWatchMode}
                  onValueChange={(v) => void save({ defaultWatchMode: v as UserPrefs["defaultWatchMode"] })}
                >
                  <SelectTrigger size="sm" className="w-[150px] shrink-0 text-[12px]" aria-label={t("prefWatchMode")}>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="ALL">{t("modeAll")}</SelectItem>
                    <SelectItem value="MENTIONS">{t("modeMentions")}</SelectItem>
                    <SelectItem value="SUMMARY">{t("modeSummary")}</SelectItem>
                  </SelectContent>
                </Select>
              }
            />
            <PrefRow
              icon={Users}
              title={t("prefAutoContacts")}
              desc={t("prefAutoContactsDesc")}
              control={
                <Switch
                  checked={prefs.autoCreateContacts}
                  onCheckedChange={(v) => void save({ autoCreateContacts: v })}
                  aria-label={t("prefAutoContacts")}
                />
              }
            />
            <PrefRow
              icon={PenLine}
              title={t("prefDefaultChannel")}
              desc={t("prefDefaultChannelDesc")}
              control={
                <Select
                  value={prefs.defaultCaptureChannel}
                  onValueChange={(v) => void save({ defaultCaptureChannel: v })}
                >
                  <SelectTrigger size="sm" className="w-[150px] shrink-0 text-[12px]" aria-label={t("prefDefaultChannel")}>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="MANUAL">{t("manual")}</SelectItem>
                    <SelectItem value="WHATSAPP">{t("whatsapp")}</SelectItem>
                    <SelectItem value="TELEGRAM">{t("telegram")}</SelectItem>
                    <SelectItem value="VOICE">{t("voice")}</SelectItem>
                    <SelectItem value="DOCUMENT">{t("document")}</SelectItem>
                    <SelectItem value="EMAIL">{t("emailChannel")}</SelectItem>
                  </SelectContent>
                </Select>
              }
            />
            {/* Notifications — one quiet sub-group, same auto-save contract */}
            <div className="grid gap-4 rounded-lg border border-border bg-muted/40 p-3.5 lg:col-span-2 lg:grid-cols-2">
              <p className="flex items-center gap-1.5 text-[12px] font-semibold text-muted-foreground lg:col-span-2">
                <Bell className="h-3.5 w-3.5" aria-hidden />
                {t("prefsNotifications")}
              </p>
              <PrefRow
                title={t("prefNotifyCaptures")}
                desc={t("prefNotifyCapturesDesc")}
                control={
                  <Switch
                    checked={prefs.notifyNewCaptures}
                    onCheckedChange={(v) => void save({ notifyNewCaptures: v })}
                    aria-label={t("prefNotifyCaptures")}
                  />
                }
              />
              <PrefRow
                title={t("prefNotifyOverdue")}
                desc={t("prefNotifyOverdueDesc")}
                control={
                  <Switch
                    checked={prefs.notifyOverdueTasks}
                    onCheckedChange={(v) => void save({ notifyOverdueTasks: v })}
                    aria-label={t("prefNotifyOverdue")}
                  />
                }
              />
            </div>
        </div>
      )}
    </section>
  );
}

/* ================= Security — active sessions (D20, revocable) ================= */

interface SessionRow {
  id: string;
  ip: string | null;
  createdAt: string;
  lastSeenAt: string | null;
  expiresAt: string;
  current: boolean;
}

/** Active sign-ins with instant revoke — optimistic removal, rollback +
 *  destructive toast on failure (same contract as the D19 auto-save rows). */
function SecuritySection({ className }: { className?: string }) {
  const { lang } = useNexora();
  const t = makeT(lang);
  const { toast } = useToast();
  const [sessions, setSessions] = React.useState<SessionRow[] | null>(null);
  const [error, setError] = React.useState(false);
  const [busyId, setBusyId] = React.useState<string | null>(null);
  const [revokingAll, setRevokingAll] = React.useState(false);

  /** Fetch only — every setState lands in a promise continuation, so this is
   *  safe to call from an effect body (react-hooks v7 set-state-in-effect). */
  const fetchSessions = React.useCallback(() => {
    api<{ sessions: SessionRow[] }>("/api/sessions")
      .then((d) =>
        setSessions(
          [...d.sessions].sort((a, b) =>
            Number(b.current) - Number(a.current) ||
            new Date(b.lastSeenAt ?? b.createdAt).getTime() - new Date(a.lastSeenAt ?? a.createdAt).getTime()
          )
        )
      )
      .catch(() => {
        setSessions([]);
        setError(true);
      });
  }, []);

  const load = React.useCallback(() => {
    setError(false);
    fetchSessions();
  }, [fetchSessions]);

  React.useEffect(() => {
    // Mount-only fetch — `error` starts false, so the reset in `load` would
    // be a no-op here; calling the fetch directly keeps setState out of the
    // effect body (react-hooks v7 set-state-in-effect).
    fetchSessions();
  }, [fetchSessions]);

  const fail = () =>
    toast({ title: t("errorTitle"), description: lt(L.revokeFailed, lang), variant: "destructive" });

  const revoke = async (id: string) => {
    const prev = sessions ?? [];
    setSessions(prev.filter((s) => s.id !== id)); // optimistic — row vanishes instantly
    setBusyId(id);
    try {
      await api(`/api/sessions?id=${encodeURIComponent(id)}`, { method: "DELETE" });
      toast({ title: lt(L.revokedToast, lang) });
    } catch {
      setSessions(prev); // rollback — never claim a revoke that failed
      fail();
    } finally {
      setBusyId(null);
    }
  };

  const revokeOthers = async () => {
    const prev = sessions ?? [];
    const keep = prev.filter((s) => s.current);
    setSessions(keep); // optimistic
    setRevokingAll(true);
    try {
      const d = await api<{ revoked: number }>("/api/sessions?others=true", { method: "DELETE" });
      toast({ title: lt(L.revokedCountToast, lang), description: localDigits(lang, d.revoked) });
    } catch {
      setSessions(prev);
      fail();
    } finally {
      setRevokingAll(false);
    }
  };

  const others = (sessions ?? []).filter((s) => !s.current).length;
  const ipLabel = (ip: string | null) => (!ip || ip === "local" ? lt(L.localIp, lang) : ip);

  return (
    <section aria-label={t("security")} className={className ?? "rounded-xl border border-border bg-card elev-1 p-4"}>
      <SectionTitle
        title={t("security")}
        sub={lt(L.securitySub, lang)}
        action={
          others > 0 ? (
            <AlertDialog>
              <AlertDialogTrigger asChild>
                <Button variant="outline" size="sm" className="press h-8 shrink-0 gap-1.5 text-[12px]" disabled={revokingAll}>
                  {revokingAll ? <InlineSpinner className="h-3.5 w-3.5" /> : <LogOut className="h-3.5 w-3.5" aria-hidden />}
                  {lt(L.revokeAll, lang)}
                </Button>
              </AlertDialogTrigger>
              <AlertDialogContent>
                <AlertDialogHeader>
                  <AlertDialogTitle className="tracking-tight text-[15px]">{lt(L.revokeAllTitle, lang)}</AlertDialogTitle>
                  <AlertDialogDescription className="text-[13px]">{lt(L.revokeAllBody, lang)}</AlertDialogDescription>
                </AlertDialogHeader>
                <AlertDialogFooter>
                  <AlertDialogCancel className="press max-sm:h-11 text-[13px]" disabled={revokingAll}>{t("cancel")}</AlertDialogCancel>
                  <AlertDialogAction
                    variant="destructive-solid"
                    className="press max-sm:h-11 text-[13px]"
                    disabled={revokingAll}
                    onClick={(e) => { e.preventDefault(); void revokeOthers(); }}
                  >
                    {revokingAll ? <InlineSpinner className="h-3.5 w-3.5" /> : null} {lt(L.revokeAll, lang)}
                  </AlertDialogAction>
                </AlertDialogFooter>
              </AlertDialogContent>
            </AlertDialog>
          ) : undefined
        }
      />
      <div className="nexora-scroll mt-4 max-h-64 overflow-y-auto rounded-xl border border-border bg-muted/40">
        {sessions === null && (
          <div className="p-3"><LoadingRows rows={2} /></div>
        )}
        {error && sessions !== null && (
          <div className="p-3">
            <ErrorState message={lt(L.sessionsLoadFailed, lang)} onRetry={load} retryLabel={t("retry")} title={t("errorTitle")} />
          </div>
        )}
        {!error && sessions !== null && (
          <ul className="divide-y divide-border">
            {sessions.map((s) => (
              <li key={s.id} className="flex items-center gap-2.5 px-3 py-2.5 transition-colors hover:bg-accent/50">
                <span className="grid size-7 shrink-0 place-items-center rounded-md bg-muted" aria-hidden>
                  <Monitor className="h-3.5 w-3.5 text-muted-foreground" />
                </span>
                <div className="min-w-0 flex-1">
                  <p className="flex min-w-0 items-center gap-2">
                    {s.current && <Check className="h-3 w-3 shrink-0 text-emerald-600 dark:text-emerald-400" aria-hidden />}
                    <span dir="auto" className="truncate text-[13px] font-medium">
                      {s.current ? lt(L.thisDevice, lang) : ipLabel(s.ip)}
                    </span>
                  </p>
                  <p className="mt-0.5 truncate text-[11px] text-muted-foreground">
                    {lt(L.signedInAt, lang)} {relativeTime(s.createdAt, lang)}
                    <span className="mx-1.5" aria-hidden>·</span>
                    {lt(L.lastActive, lang)}{" "}
                    {s.lastSeenAt ? relativeTime(s.lastSeenAt, lang) : lt(L.justNow, lang)}
                  </p>
                </div>
                {!s.current && (
                  <Button
                    variant="ghost"
                    size="sm"
                    className="press h-9 shrink-0 px-3 text-[12px] text-destructive hover:bg-destructive/10 hover:text-destructive sm:h-7 sm:px-2.5 sm:text-[11.5px]"
                    disabled={busyId === s.id}
                    onClick={() => void revoke(s.id)}
                  >
                    {busyId === s.id ? <InlineSpinner className="h-3.5 w-3.5" /> : lt(L.revoke, lang)}
                  </Button>
                )}
              </li>
            ))}
          </ul>
        )}
      </div>
    </section>
  );
}

/* ================= Integrations (zero-manual-work ingestion) ================= */

/** Live channel link state for the honest status grid — CONNECTED/LINKING
 *  straight from the database via /api/connections, never a hard-coded badge. */
type TileState = "active" | "linking" | "setup";

function IntegrationsSection({ className }: { className?: string }) {
  const { lang, setView } = useNexora();
  const t = makeT(lang);
  const { toast } = useToast();
  const [token, setToken] = React.useState<string | null>(null);
  const [tokenError, setTokenError] = React.useState(false);
  const [revealed, setRevealed] = React.useState(false);
  const [loading, setLoading] = React.useState(true);
  const [rotating, setRotating] = React.useState(false);
  const [rotateOpen, setRotateOpen] = React.useState(false);
  const [channelState, setChannelState] = React.useState<Record<string, string> | null>(null);
  const [connectorOnline, setConnectorOnline] = React.useState<boolean | null>(null);

  /** Fetch only — every setState lands in a promise continuation, so this is
   *  safe to call from an effect body (react-hooks v7 set-state-in-effect). */
  const fetchToken = React.useCallback(() => {
    api<{ token: string }>("/api/integrations/token")
      .then((d) => {
        setToken(d.token);
        setTokenError(false);
      })
      .catch(() => {
        setToken(null);
        setTokenError(true);
      })
      .finally(() => setLoading(false));
  }, []);

  const retryToken = React.useCallback(() => {
    setLoading(true);
    setTokenError(false);
    fetchToken();
  }, [fetchToken]);

  React.useEffect(() => {
    fetchToken();
  }, [fetchToken]);

  React.useEffect(() => {
    api<{ connections: Array<{ provider: string; status: string }>; serviceOnline?: boolean }>("/api/connections")
      .then((d) => {
        const byProvider: Record<string, string> = {};
        for (const c of d.connections) byProvider[c.provider] = c.status;
        setChannelState(byProvider);
        setConnectorOnline(d.serviceOnline ?? null);
      })
      .catch(() => {
        setChannelState({});
        setConnectorOnline(false);
      });
  }, []);

  const baseUrl = typeof window !== "undefined" ? window.location.origin : "";

  const rotate = async () => {
    setRotating(true);
    try {
      const d = await api<{ token: string }>("/api/integrations/token", { method: "POST" });
      setToken(d.token);
      setRevealed(false);
      setRotateOpen(false);
      toast({ title: t("rotateDone"), description: t("rotateDoneBody") });
    } catch (e) {
      toast({ title: t("errorTitle"), description: e instanceof Error ? e.message : String(e), variant: "destructive" });
    } finally {
      setRotating(false);
    }
  };

  const liveTile = (status: string | undefined): TileState =>
    status === "CONNECTED" ? "active" : status === "LINKING" ? "linking" : "setup";
  // WhatsApp/Telegram show the very same StatusBadge text as the Channels view.
  const channelStatus = (status: string | undefined) => status ?? "DISCONNECTED";

  const tiles: Array<{
    icon: React.ComponentType<{ className?: string }>;
    name: string;
    desc: string;
    state: TileState;
    channelsCta?: boolean;
    /** Raw connection status — rendered with the shared StatusBadge (same text as Channels). */
    status?: string;
  }> = [
    { icon: PenLine, name: t("chManual"), desc: t("chManualDesc"), state: "active" },
    { icon: Mic, name: t("chVoice"), desc: t("chVoiceDesc"), state: "active" },
    { icon: FileText, name: t("chDocument"), desc: t("chDocumentDesc"), state: "active" },
    { icon: Webhook, name: t("chWebhook"), desc: t("chWebhookDesc"), state: token ? "active" : "setup" },
    { icon: MessageCircle, name: t("whatsapp"), desc: t("chWhatsappDesc"), state: liveTile(channelState?.WHATSAPP), channelsCta: true, status: channelStatus(channelState?.WHATSAPP) },
    { icon: Send, name: t("telegram"), desc: t("chTelegramDesc"), state: liveTile(channelState?.TELEGRAM_BOT), channelsCta: true, status: channelStatus(channelState?.TELEGRAM_BOT) },
  ];

  return (
    <section aria-label={t("integrations")} className={className ?? "rounded-xl border border-border bg-card elev-1 p-4"}>
      <SectionTitle title={t("integrations")} sub={t("integrationsSub")} />

      {/* Honest channel status grid — every badge reflects real state */}
      <div className="mt-4 grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
        {tiles.map((ch) => {
          const Icon = ch.icon;
          return (
            <div key={ch.name} className="min-w-0 flex items-start gap-2.5 rounded-xl border border-border bg-card elev-1 p-4">
              <div className="rounded-md bg-muted p-1.5 shrink-0">
                <Icon className="h-4 w-4 text-muted-foreground" aria-hidden />
              </div>
              <div className="min-w-0 flex-1">
                <div className="flex items-center gap-2">
                  <p className="truncate text-[13px] font-medium">{ch.name}</p>
                  {ch.status ? (
                    <StatusBadge status={ch.status} className="ms-auto shrink-0" />
                  ) : (
                    <Badge
                      variant="outline"
                      className={cn(
                        "ms-auto shrink-0 gap-1 text-[11px]",
                        ch.state === "active"
                          ? "border-emerald-600/25 bg-emerald-600/10 text-emerald-700 dark:text-emerald-400"
                          : ch.state === "linking"
                            ? "border-amber-600/25 bg-amber-600/10 text-amber-700 dark:text-amber-400"
                            : "border-border bg-muted text-muted-foreground"
                      )}
                    >
                      {ch.state === "active" ? (
                        <CheckCircle2 className="h-3 w-3" aria-hidden />
                      ) : ch.state === "linking" ? (
                        <InlineSpinner className="h-3 w-3" />
                      ) : (
                        <CircleAlert className="h-3 w-3" aria-hidden />
                      )}
                      {ch.state === "active" ? t("channelActive") : ch.state === "linking" ? t("statusLinking") : t("channelSetupRequired")}
                    </Badge>
                  )}
                </div>
                <p className="mt-1 text-[11.5px] leading-relaxed text-muted-foreground">{ch.desc}</p>
                {ch.channelsCta && (
                  <>
                    {connectorOnline === false && (
                      <p className="mt-1 text-[11.5px] leading-relaxed text-amber-700 dark:text-amber-400">{t("serviceOfflineChip")}</p>
                    )}
                    <Button
                      variant="ghost"
                      size="sm"
                      className="press -ms-2 mt-1 h-9 gap-1 px-2.5 text-[12px] text-muted-foreground hover:text-foreground sm:h-7 sm:px-2 sm:text-[11px]"
                      onClick={() => setView("channels")}
                    >
                      {t("manageInChannels")}
                    </Button>
                  </>
                )}
              </div>
            </div>
          );
        })}
      </div>

      {/* Webhook endpoint + Bearer auth — the one technical anchor panel.
          Muted inset (same recipe as the Command Center commission box). */}
      <div className="mt-4 rounded-xl border border-border bg-muted/40 p-4">
        <div className="flex items-center gap-2">
          <Webhook className="h-4 w-4 text-primary" aria-hidden />
          <p className="text-[13px] font-medium">{t("webhookUrl")}</p>
          <Badge variant="outline" className="font-mono text-[11px]">POST</Badge>
        </div>
        {loading ? (
          <div className="mt-3"><LoadingRows rows={1} /></div>
        ) : token ? (
          <>
            <div className="mt-3 flex items-center gap-2">
              <code className="min-w-0 flex-1 truncate rounded-md border border-border bg-muted/70 px-2.5 py-1.5 font-mono text-[11.5px]" dir="ltr">
                POST /api/integrations/webhook
              </code>
              <CopyMorphButton value={`${baseUrl}/api/integrations/webhook`} label={t("copyEndpoint")} className="h-8 w-8 max-sm:h-11 max-sm:w-11" />
            </div>
            <div className="mt-2.5 flex items-center gap-2">
              <code className="min-w-0 flex-1 truncate rounded-md border border-border bg-muted/70 px-2.5 py-1.5 font-mono text-[11.5px]" dir="ltr">
                Authorization: Bearer {revealed ? token : "•".repeat(24)}
              </code>
              <CopyMorphButton value={`Bearer ${token}`} label={t("copyHeader")} className="h-8 w-8 max-sm:h-11 max-sm:w-11" />
              <Button variant="ghost" size="icon" className="press h-8 w-8 shrink-0 max-sm:h-11 max-sm:w-11" onClick={() => setRevealed((r) => !r)} aria-label={revealed ? t("hide") : t("reveal")}>
                {revealed ? <EyeOff className="h-3.5 w-3.5" /> : <Eye className="h-3.5 w-3.5" />}
              </Button>
              {/* Controlled: stays open while the request runs or after a failure, closes on success. */}
              <AlertDialog open={rotateOpen} onOpenChange={(v) => { if (!rotating) setRotateOpen(v); }}>
                <AlertDialogTrigger asChild>
                  <Button variant="outline" size="sm" className="press h-8 shrink-0 gap-1.5 text-[12px] max-sm:h-11" disabled={rotating}>
                    {rotating ? <InlineSpinner className="h-3.5 w-3.5" /> : <RefreshCcw className="h-3.5 w-3.5" />}
                    {t("rotate")}
                  </Button>
                </AlertDialogTrigger>
                <AlertDialogContent>
                  <AlertDialogHeader>
                    <AlertDialogTitle className="tracking-tight text-[15px]">{t("rotateConfirmTitle")}</AlertDialogTitle>
                    <AlertDialogDescription className="text-[13px]">{t("rotateConfirmBody")}</AlertDialogDescription>
                  </AlertDialogHeader>
                  <AlertDialogFooter>
                    <AlertDialogCancel className="press max-sm:h-11 text-[13px]" disabled={rotating}>{t("cancel")}</AlertDialogCancel>
                    <AlertDialogAction
                      variant="destructive-solid"
                      className="press max-sm:h-11 text-[13px]"
                      disabled={rotating}
                      onClick={(e) => { e.preventDefault(); void rotate(); }}
                    >
                      {rotating ? <InlineSpinner className="h-3.5 w-3.5" /> : null} {t("rotate")}
                    </AlertDialogAction>
                  </AlertDialogFooter>
                </AlertDialogContent>
              </AlertDialog>
            </div>

            {/* Bearer-first guidance — reference material, collapsed by default
                (progressive disclosure: the header above is the whole contract). */}
            <details className="group mt-2">
              <summary className="flex cursor-pointer select-none list-none items-center gap-1.5 rounded-md py-1 text-[11px] font-medium text-muted-foreground transition-colors hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/50 [&::-webkit-details-marker]:hidden">
                {lt(L.automationGuide, lang)}
                <ChevronDown className="h-3 w-3 shrink-0 transition-transform duration-200 group-open:rotate-180" aria-hidden />
              </summary>
              <p className="mt-1.5 text-[11px] leading-relaxed text-muted-foreground">
                {t("automationNote")}
              </p>
            </details>
          </>
        ) : tokenError ? (
          <div className="mt-3">
            <ErrorState message={t("tokenFetchFailed")} onRetry={retryToken} retryLabel={t("retry")} title={t("errorTitle")} />
          </div>
        ) : (
          <p className="mt-3 text-[13px] text-muted-foreground">{t("setupRequired")}</p>
        )}
      </div>
    </section>
  );
}

/** The five anchor tabs — the established settings pattern (GitHub/Vercel):
 *  same sections, short scannable panels instead of one 7-viewport scroll. */
type SettingsTab = "account" | "appearance" | "automation" | "integrations" | "data";

/* ---------------- Haraj collector status (D71) — read-only ---------------- */

interface HarajStatus {
  enabled: boolean;
  lastRunAt: string | null;
  lastRunCreated: number | null;
  lastStoppedAt: string | null;
}

/** Full date and time for a status row — Gregorian in both languages, as everywhere else. */
function statusDateTime(iso: string, lang: Lang): string {
  return new Intl.DateTimeFormat(lang === "ar" ? "ar-SA" : "en", { dateStyle: "medium", timeStyle: "short", calendar: "gregory" }).format(new Date(iso));
}

/** Is the Haraj collector on, when did it last run, what did it store, did it
 *  stop on an error. Nothing can be changed here: the collector is configured
 *  on the server (RUNBOOK 6.8), and the card says so. */
function HarajStatusSection() {
  const { lang } = useNexora();
  const t = makeT(lang);
  const [status, setStatus] = React.useState<HarajStatus | null>(null);
  const [failed, setFailed] = React.useState(false);

  React.useEffect(() => {
    api<HarajStatus>("/api/listings/status").then(setStatus).catch(() => setFailed(true));
  }, []);

  const when = (iso: string) => (
    <span title={statusDateTime(iso, lang)}>
      {relativeTime(iso, lang)} <span className="text-muted-foreground">· {statusDateTime(iso, lang)}</span>
    </span>
  );

  return (
    <section data-testid="haraj-status" aria-label={t("harajStatusTitle")} className="rounded-xl border border-border bg-card elev-1 p-4">
      <SectionTitle
        title={t("harajStatusTitle")}
        sub={t("harajStatusSub")}
        action={status ? (
          <Badge
            data-testid="haraj-status-state"
            variant="outline"
            className={cn("gap-1.5 text-[11.5px]", status.enabled
              ? "border-emerald-600/25 bg-emerald-600/10 text-emerald-700 dark:text-emerald-400"
              : "text-muted-foreground")}
          >
            <span aria-hidden className={cn("size-1.5 rounded-full", status.enabled ? "bg-emerald-600" : "bg-muted-foreground/60")} />
            {status.enabled ? t("harajStatusOn") : t("harajStatusOff")}
          </Badge>
        ) : undefined}
      />
      {!status && !failed && <div className="mt-4"><LoadingRows rows={2} /></div>}
      {failed && <p role="alert" className="mt-4 text-[13px] text-muted-foreground">{t("harajStatusFailed")}</p>}
      {status && (
        <>
          <dl className="mt-4 divide-y divide-border text-[13px]">
            <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-0.5 py-2.5 first:pt-1">
              <dt className="text-muted-foreground">{t("harajStatusLastRun")}</dt>
              <dd data-testid="haraj-status-last-run" className="tnum font-medium">{status.lastRunAt ? when(status.lastRunAt) : t("harajStatusNoRun")}</dd>
            </div>
            {status.lastRunAt && status.lastRunCreated !== null && (
              <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-0.5 py-2.5">
                <dt className="text-muted-foreground">{t("harajStatusCreated")}</dt>
                <dd data-testid="haraj-status-created" className="tnum font-medium">{localDigits(lang, status.lastRunCreated)}</dd>
              </div>
            )}
            {status.lastStoppedAt && (
              <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-0.5 py-2.5 last:pb-0">
                <dt className="flex items-center gap-1.5 text-amber-700 dark:text-amber-400">
                  <CircleAlert className="size-3.5 shrink-0" aria-hidden /> {t("harajStatusStopped")}
                </dt>
                <dd data-testid="haraj-status-stopped" className="tnum font-medium">{when(status.lastStoppedAt)}</dd>
              </div>
            )}
          </dl>
          {(!status.enabled || !status.lastRunAt) && (
            <p data-testid="haraj-status-hint" className="mt-3 rounded-lg border border-dashed border-border bg-muted/40 px-3 py-2 text-[12px] leading-relaxed text-muted-foreground">
              {t("harajStatusServerHint")}
            </p>
          )}
        </>
      )}
    </section>
  );
}

export function SettingsView() {
  const { lang, setLang, user } = useNexora();
  const t = makeT(lang);
  const { toast } = useToast();
  const { theme, setTheme } = useTheme();
  const [tab, setTab] = React.useState<SettingsTab>("account");
  const [entries, setEntries] = React.useState<AuditEntry[] | null>(null);
  const [auditError, setAuditError] = React.useState(false);
  const [loading, setLoading] = React.useState(true);
  /** Cursor pagination (register #9) — the whole trail is walkable now. */
  const [nextCursor, setNextCursor] = React.useState<string | null>(null);
  const [auditTotal, setAuditTotal] = React.useState<number | null>(null);
  const [loadingMore, setLoadingMore] = React.useState(false);

  /** Fetch only — every setState lands in a promise continuation, so this is
   *  safe to call from an effect body (react-hooks v7 set-state-in-effect). */
  const fetchAudit = React.useCallback(() => {
    api<{ entries: AuditEntry[]; nextCursor: string | null; total: number }>("/api/audit")
      .then((d) => {
        setEntries(d.entries);
        setNextCursor(d.nextCursor);
        setAuditTotal(d.total);
      })
      .catch(() => {
        setEntries([]);
        setAuditError(true);
      })
      .finally(() => setLoading(false));
  }, []);

  const loadAudit = React.useCallback(() => {
    setLoading(true);
    setAuditError(false);
    fetchAudit();
  }, [fetchAudit]);

  /** Append the next window of the trail (keyset cursor). */
  const loadMoreAudit = React.useCallback(() => {
    if (!nextCursor || loadingMore) return;
    setLoadingMore(true);
    api<{ entries: AuditEntry[]; nextCursor: string | null }>(`/api/audit?cursor=${encodeURIComponent(nextCursor)}`)
      .then((d) => {
        setEntries((prev) => [...(prev ?? []), ...d.entries]);
        setNextCursor(d.nextCursor);
      })
      .catch(() => toast({ title: t("errorTitle"), description: t("auditLoadMoreFailed"), variant: "destructive" }))
      .finally(() => setLoadingMore(false));
  }, [nextCursor, loadingMore, toast, t]);

  React.useEffect(() => {
    // Mount-only fetch — `loading` starts true and `auditError` starts false,
    // so the resets in `loadAudit` would be no-ops here; calling the fetch
    // directly keeps setState out of the effect body (react-hooks v7
    // set-state-in-effect).
    fetchAudit();
  }, [fetchAudit]);

  return (
    <PageContainer>
      {/* Editorial page header — the H1 + anchor tabs orient the view;
          the full-width frame is exactly the one every other view uses (D24). */}
      <ViewHeader title={t("settings")} />

      {/* Anchor tabs — deliberately NOT sticky: panels are short, a sticky
          bar is chrome for nothing. The tabs wrap onto a second row on narrow
          screens so all five stay visible (#58) — no hidden horizontal scroll. */}
      <Segmented
        className="mt-4 flex-wrap overflow-visible"
        value={tab}
        onChange={setTab}
        ariaLabel={t("settingsTabsAria")}
        options={[
          { value: "account", label: t("tabAccount"), icon: UserCircle },
          { value: "appearance", label: t("appearance"), icon: Sun },
          { value: "automation", label: t("tabAutomation"), icon: Bot },
          { value: "integrations", label: t("integrations"), icon: Webhook },
          { value: "data", label: t("tabData"), icon: ScrollText },
        ]}
      />

      {/* Panel rhythm: the keyed wrapper owns the tab→content gap; sections
          render in the standard view card so Settings shares the exact frame,
          gutters and rhythm of every other page. */}
      {tab === "account" && (
      <div key={tab} className="mt-5 animate-fade-in space-y-4">

      {/* Profile — the identity row */}
      <section aria-label={t("profile")} className="rounded-xl border border-border bg-card elev-1 p-4">
        <SectionTitle title={t("profile")} />
        <div className="mt-4 flex items-center gap-3">
          {user && (
            <span className="rounded-full ring-2 ring-card">
              <UserAvatar name={biText(lang, user.name, user.nameAr) ?? user.name} hue={user.hue} size={44} />
            </span>
          )}
          <div className="min-w-0 flex-1">
            <p dir="auto" className="tracking-tight truncate text-[14.5px] font-semibold">{biText(lang, user?.name, user?.nameAr) ?? ""}</p>
            <p className="mt-0.5 flex items-center gap-1.5 truncate text-[12px] text-muted-foreground">
              <span className="truncate">{user?.email}</span>
              {user?.email && <CopyMorphButton value={user.email} label={lt(L.copyEmail, lang)} />}
            </p>
            {user?.title && (
              <p dir="auto" className="mt-0.5 truncate text-[11.5px] text-muted-foreground">
                {lt(L.title, lang)}: {biText(lang, user.title, user.titleAr) ?? ""}
              </p>
            )}
          </div>
        </div>
      </section>

      {/* Security — active sessions, instant revoke (D20) */}
      <SecuritySection />

      </div>
      )}

      {tab === "appearance" && (
      <div key={tab} className="mt-5 animate-fade-in grid gap-4 lg:grid-cols-2">

      {/* Theme & language — one control card each, the shared PrefRow recipe */}
      <section aria-label={t("theme")} className="rounded-xl border border-border bg-card elev-1 p-4">
        <PrefRow
          icon={Moon}
          title={t("theme")}
          desc={t("themeDarkHint")}
          control={
            <Segmented
              value={(theme ?? "system") as "light" | "dark" | "system"}
              onChange={(v) => setTheme(v)}
              ariaLabel={t("theme")}
              options={[
                { value: "light", label: t("themeLight"), icon: Sun },
                { value: "dark", label: t("themeDark"), icon: Moon },
                { value: "system", label: lt(L.themeSystem, lang), icon: Monitor },
              ]}
            />
          }
        />
      </section>
      <section aria-label={t("language")} className="rounded-xl border border-border bg-card elev-1 p-4">
        <PrefRow
          icon={Languages}
          title={t("language")}
          desc={t("languageDirectionNote")}
          control={
            <Segmented
              value={lang}
              onChange={(v) => setLang(v as Lang)}
              ariaLabel={t("language")}
              options={[
                { value: "en", label: lang === "en" ? "English" : "الإنجليزية" },
                { value: "ar", label: lang === "en" ? "Arabic" : "العربية" },
              ]}
            />
          }
        />
      </section>

      </div>
      )}

      {tab === "automation" && (
      <div key={tab} className="mt-5 animate-fade-in">

      {/* Preferences — automation defaults, auto-saved on every change (D19) */}
      <PreferencesSection />

      </div>
      )}

      {tab === "integrations" && (
      <div key={tab} className="mt-5 animate-fade-in space-y-4">

      {/* Haraj collector status (D71) — read-only */}
      <HarajStatusSection />

      {/* Integrations — feed the pipeline from anywhere */}
      <IntegrationsSection />

      </div>
      )}

      {tab === "data" && (
      <div key={tab} className="mt-5 animate-fade-in space-y-4">

      {/* Data policies — the four policy rows carry everything; the old
          retention banner restated them and is retired (say it once). */}
      <section aria-label={t("dataPolicies")} className="rounded-xl border border-border bg-card elev-1 p-4">
        <SectionTitle title={t("dataPolicies")} />
        {/* Policy ledger — icon rows on hairlines instead of a disc list */}
        <ul className="mt-4 divide-y divide-border">
          {[t("policyPrivateRecords"), t("policyLedgerAppendOnly"), t("policyAiUnverified"), t("policyAuditTrail")].map((policy, i) => {
            const Icon = [ShieldCheck, Lock, Bot, ScrollText][i];
            return (
              <li key={i} className="flex items-start gap-2.5 py-2.5 first:pt-1 last:pb-0">
                <Icon className="mt-0.5 h-3.5 w-3.5 shrink-0 text-muted-foreground" aria-hidden />
                <span className="text-[13px] leading-relaxed text-muted-foreground">{policy}</span>
              </li>
            );
          })}
        </ul>
      </section>

      {/* Audit trail */}
      <section aria-label={t("auditTrail")} className="rounded-xl border border-border bg-card elev-1 p-4">
        <SectionTitle title={t("auditTrail")} sub={t("auditSub")} />
        <div className="nexora-scroll mt-4 max-h-72 overflow-y-auto rounded-xl border border-border bg-muted/40">
          {loading && <div className="p-3"><LoadingRows rows={4} /></div>}
          {entries?.length === 0 && !loading && !auditError && (
            <EmptyState
              compact
              icon={ScrollText}
              title={t("emptyAudit")}
              primary={{ label: t("refreshList"), icon: RefreshCcw, onClick: () => void loadAudit() }}
            />
          )}
          {auditError && !loading && (
            <ErrorState message={t("auditFetchFailed")} onRetry={loadAudit} retryLabel={t("retry")} title={t("errorTitle")} />
          )}
          <ul className="divide-y divide-border">
            {entries?.map((e) => (
              <li key={e.id} className="flex items-center gap-2.5 px-3 py-2.5 transition-colors hover:bg-accent/50">
                <ScrollText className="h-3.5 w-3.5 shrink-0 text-muted-foreground" aria-hidden />
                <UserAvatar name={biText(lang, e.user.name, e.user.nameAr) ?? e.user.name} hue={e.user.hue} size={18} />
                <span dir="auto" className="text-[13px] font-medium">{(biText(lang, e.user.name, e.user.nameAr) ?? e.user.name).split(" ")[0]}</span>
                <Badge variant="outline" className={cn("shrink-0 text-[11px] font-medium", actionTone(e.action))}>
                  {AUDIT_ACTION_LABELS[e.action]?.[lang] ?? e.action}
                </Badge>
                {/* governance log voice — entities read as machine refs, never prose */}
                <span className="min-w-0 flex-1 truncate font-mono text-[11px] text-muted-foreground" dir="ltr">
                  {e.entity}
                </span>
                <time
                  dateTime={e.createdAt}
                  title={new Date(e.createdAt).toLocaleString(lang === "ar" ? "ar-SA" : "en-US", { calendar: "gregory", dateStyle: "medium", timeStyle: "short" })}
                  className="tnum shrink-0 text-[11px] text-muted-foreground"
                >
                  {relativeTime(e.createdAt, lang)}
                </time>
              </li>
            ))}
          </ul>
          {/* Cursor pagination (register #9) — before this the endpoint
              hard-capped at 50 and older history was unreachable. */}
          {!loading && !auditError && nextCursor && (
            <LoadMore
              onClick={loadMoreAudit}
              loading={loadingMore}
              label={t("loadMore")}
              loaded={entries?.length}
              total={auditTotal ?? undefined}
            />
          )}
        </div>
      </section>

      </div>
      )}

      {/* Version — moved here from the app footer (premium-audit chrome diet):
          product chrome stays out of the working surface; a quiet LTR line in
          Settings is where a version belongs. */}
      <p dir="ltr" className="mt-6 text-center text-[11px] text-muted-foreground">
        NEXORA <span className="tnum">v1.0</span>
      </p>
    </PageContainer>
  );
}
