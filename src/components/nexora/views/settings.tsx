"use client";

import * as React from "react";
import { AnimatePresence, motion } from "framer-motion";
import { useNexora } from "@/lib/store";
import { makeT, langMeta, type Lang } from "@/lib/i18n";
import { api } from "@/lib/api-client";
import { cn } from "@/lib/utils";
import { SPRINGS, useMotionSafe } from "@/lib/motion";
import { UserAvatar, LoadingRows, InlineSpinner, Segmented, ViewHeader, SectionTitle, EmptyState } from "../shared";
import { Stagger, StaggerItem } from "../motion-primitives";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle, AlertDialogTrigger } from "@/components/ui/alert-dialog";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { useTheme } from "next-themes";
import { useToast } from "@/hooks/use-toast";
import { Moon, Sun, Monitor, Languages, ScrollText, Database, PenLine, Webhook, Mic, FileText, MessageSquare, Mail, Copy, RefreshCcw, Eye, EyeOff, CheckCircle2, CircleAlert, Check, ShieldCheck, Lock, Bot, ArrowRight } from "lucide-react";

interface AuditEntry {
  id: string;
  userId: string;
  action: string;
  entity: string;
  entityId?: string | null;
  /** The server redacts sensitive meta before it leaves — treat as opaque. */
  meta?: unknown;
  createdAt: string;
  user: { id: string; name: string; hue: number };
}

/* ---------------- local bilingual strings (view-scoped) ---------------- */

const L = {
  eyebrowWorkspace: { en: "Workspace", ar: "مساحة العمل" },
  settingsSub: {
    en: "Session, preferences, integrations and governance.",
    ar: "الجلسة والتفضيلات والتكاملات والحوكمة.",
  },
  themeSystem: { en: "System", ar: "النظام" },
  copyEmail: { en: "Copy email", ar: "نسخ البريد الإلكتروني" },
  copiedCheck: { en: "Copied", ar: "تم النسخ" },
  title: { en: "Title", ar: "المسمى" },
  liveChannelsHint: {
    en: "Live WhatsApp and Telegram channels are linked and managed in Channels.",
    ar: "قنوات واتساب وتيليجرام المباشرة تُربط وتُدار من صفحة «القنوات».",
  },
  goToChannels: { en: "Go to Channels", ar: "الانتقال إلى القنوات" },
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
  "ai.query": { en: "Asked Nexora AI", ar: "سأل المساعد الذكي" },
  "integrations.token.provisioned": { en: "Issued integration token", ar: "أصدر رمز التكامل" },
  "integrations.token.rotated": { en: "Rotated integration token", ar: "جدّد رمز التكامل" },
};

/** Governance voice for audit verbs: emerald for writes-in, amber for changes, red for removals. */
function auditActionTone(action: string): string {
  // Actions are "entity.verb" — classify on the trailing verb (suffix match),
  // with a prefix fallback for any legacy "VERB entity" rows.
  if (/\.(DELETE|REMOVE|WIPE|DISCONNECT)$/i.test(action) || /^(DELETE|REMOVE|WIPE)/i.test(action)) {
    return "border-destructive/25 bg-destructive/10 text-destructive";
  }
  if (/\.(CREATE|ADD|POST|APPEND|LINK|PROVISIONED)$/i.test(action) || /^(CREATE|ADD|POST|APPEND|LINK)/i.test(action)) {
    return "border-emerald-600/25 bg-emerald-600/10 text-emerald-700 dark:text-emerald-400";
  }
  if (
    /\.(UPDATE|PATCH|SET|ROTATE|SWITCH|SHARE|UNSHARE|VERIFY|EXTRACT|STATUS|REQUEST|ACCEPTED|DISMISSED)$/i.test(action) ||
    /^(UPDATE|PATCH|SET|ROTATE|SWITCH)/i.test(action)
  ) {
    return "border-amber-500/30 bg-amber-500/[0.09] text-amber-700 dark:text-amber-400";
  }
  return "border-border bg-muted text-muted-foreground";
}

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
        "press grid size-7 shrink-0 place-items-center rounded-md border border-border bg-background/60 text-muted-foreground transition-colors hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/60",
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

/* ================= Integrations (zero-manual-work ingestion) ================= */
function IntegrationsSection() {
  const { lang, setView } = useNexora();
  const t = makeT(lang);
  const { toast } = useToast();
  const [token, setToken] = React.useState<string | null>(null);
  const [tokenError, setTokenError] = React.useState(false);
  const [revealed, setRevealed] = React.useState(false);
  const [loading, setLoading] = React.useState(true);
  const [rotating, setRotating] = React.useState(false);

  React.useEffect(() => {
    api<{ token: string }>("/api/integrations/token")
      .then((d) => setToken(d.token))
      .catch(() => {
        setToken(null);
        setTokenError(true);
      })
      .finally(() => setLoading(false));
  }, []);

  const baseUrl = typeof window !== "undefined" ? window.location.origin : "";
  const webhookUrl = token ? `${baseUrl}/api/integrations/webhook?token=${token}` : "";

  const copy = async (text: string, label: string) => {
    try {
      await navigator.clipboard.writeText(text);
      toast({ title: t("copied"), description: label });
    } catch {
      toast({ title: t("errorTitle"), description: t("clipboardUnavailable"), variant: "destructive" });
    }
  };

  const rotate = async () => {
    setRotating(true);
    try {
      const d = await api<{ token: string }>("/api/integrations/token", { method: "POST" });
      setToken(d.token);
      setRevealed(false);
      toast({ title: t("rotate"), description: t("rotateConfirmBody") });
    } catch (e) {
      toast({ title: t("errorTitle"), description: e instanceof Error ? e.message : String(e), variant: "destructive" });
    } finally {
      setRotating(false);
    }
  };

  const channels: Array<{ icon: React.ComponentType<{ className?: string }>; name: string; desc: string; active: boolean; hint?: string; channelsCta?: boolean }> = [
    { icon: PenLine, name: t("chManual"), desc: t("chManualDesc"), active: true },
    { icon: Webhook, name: t("chWebhook"), desc: t("chWebhookDesc"), active: !!token, hint: token ? undefined : t("setupRequired") },
    { icon: Mic, name: t("chVoice"), desc: t("chVoiceDesc"), active: true },
    { icon: FileText, name: t("chDocument"), desc: t("chDocumentDesc"), active: true },
    { icon: MessageSquare, name: t("chWhatsappDirect"), desc: t("chWhatsappDirectDesc"), active: false, channelsCta: true },
    { icon: Mail, name: t("chEmailDirect"), desc: t("chEmailDirectDesc"), active: false, channelsCta: true },
  ];

  return (
    <section aria-label={t("integrations")} className="mt-7 border-b border-border/70 pb-7">
      <SectionTitle title={t("integrations")} sub={t("integrationsSub")} />

      {/* Channel status grid */}
      <div className="mt-4 grid sm:grid-cols-2 gap-2.5">
        {channels.map((ch) => {
          const Icon = ch.icon;
          return (
            <div key={ch.name} className={cn("min-w-0 flex items-start gap-2.5 rounded-lg border bg-background/40 p-3 transition-colors hover:border-foreground/15", ch.active ? "border-emerald-600/20" : "border-border")}>
              <div className="rounded-md bg-muted p-1.5 shrink-0">
                <Icon className="h-4 w-4 text-muted-foreground" aria-hidden />
              </div>
              <div className="min-w-0 flex-1">
                <div className="flex items-center gap-2">
                  <p className="truncate text-[13px] font-medium">{ch.name}</p>
                  <Badge
                    variant="outline"
                    className={`ms-auto shrink-0 gap-1 text-[10px] ${ch.active ? "border-emerald-600/25 bg-emerald-600/10 text-emerald-700 dark:text-emerald-400" : "border-border bg-muted text-muted-foreground"}`}
                  >
                    {ch.active ? <CheckCircle2 className="h-3 w-3" aria-hidden /> : <CircleAlert className="h-3 w-3" aria-hidden />}
                    {ch.active ? t("channelActive") : t("channelSetupRequired")}
                  </Badge>
                </div>
                <p className="mt-1 text-[11.5px] leading-relaxed text-muted-foreground">{ch.desc}</p>
                {ch.channelsCta && (
                  <Button
                    variant="ghost"
                    size="sm"
                    className="press -ms-2 mt-1 h-7 gap-1 px-2 text-[11px] text-muted-foreground hover:text-foreground"
                    onClick={() => setView("channels")}
                  >
                    {lt(L.goToChannels, lang)}
                    <ArrowRight className="h-3 w-3 rtl:-scale-x-100" aria-hidden />
                  </Button>
                )}
              </div>
            </div>
          );
        })}
      </div>

      {/* Live channel links — the Channels view owns linking, so point there by name */}
      <div className="mt-3 flex items-center justify-between gap-3 rounded-lg border border-dashed border-border bg-muted/30 px-3 py-2.5">
        <p className="min-w-0 text-[11.5px] leading-relaxed text-muted-foreground">{lt(L.liveChannelsHint, lang)}</p>
        <Button
          variant="outline"
          size="sm"
          className="press h-7 shrink-0 gap-1.5 text-[11.5px]"
          onClick={() => setView("channels")}
        >
          {t("channelsSection")}
          <ArrowRight className="h-3 w-3 rtl:-scale-x-100" aria-hidden />
        </Button>
      </div>

      {/* Webhook endpoint + token — the one technical anchor panel */}
      <div className=" mt-4 rounded-xl border border-border bg-card p-4">
        <div className="flex items-center gap-2">
          <Webhook className="h-4 w-4 text-primary" aria-hidden />
          <p className="text-[13px] font-medium">{t("webhookUrl")}</p>
          <Badge variant="outline" className="font-mono text-[10px]">POST</Badge>
        </div>
        {loading ? (
          <div className="mt-3"><LoadingRows rows={1} /></div>
        ) : token ? (
          <>
            <div className="mt-3 flex items-center gap-2">
              <code className="min-w-0 flex-1 truncate rounded-md border border-border bg-muted/70 px-2.5 py-1.5 font-mono text-[11.5px]" dir="ltr">
                POST /api/integrations/webhook?token=••••••••••••
              </code>
              <Tooltip>
                <TooltipTrigger asChild>
                  <Button variant="outline" size="icon" className="press h-8 w-8 shrink-0" onClick={() => copy(webhookUrl, t("webhookUrl"))} aria-label={t("copy")}>
                    <Copy className="h-3.5 w-3.5" />
                  </Button>
                </TooltipTrigger>
                <TooltipContent>{t("copy")}</TooltipContent>
              </Tooltip>
            </div>
            <div className="mt-2.5 flex items-center gap-2">
              <p className="shrink-0 text-[12px] text-muted-foreground">{t("webhookTokenLabel")}:</p>
              <code className="min-w-0 flex-1 truncate rounded-md border border-border bg-muted/70 px-2.5 py-1.5 font-mono text-[11.5px]" dir="ltr">
                {revealed ? token : `${token.slice(0, 8)}${"•".repeat(20)}`}
              </code>
              <Button variant="ghost" size="icon" className="press h-8 w-8 shrink-0" onClick={() => setRevealed((r) => !r)} aria-label={revealed ? t("hide") : t("reveal")}>
                {revealed ? <EyeOff className="h-3.5 w-3.5" /> : <Eye className="h-3.5 w-3.5" />}
              </Button>
              <AlertDialog>
                <AlertDialogTrigger asChild>
                  <Button variant="outline" size="sm" className="press h-8 shrink-0 gap-1.5 text-[12px]" disabled={rotating}>
                    {rotating ? <InlineSpinner className="h-3.5 w-3.5" /> : <RefreshCcw className="h-3.5 w-3.5" />}
                    {t("rotate")}
                  </Button>
                </AlertDialogTrigger>
                <AlertDialogContent>
                  <AlertDialogHeader>
                    <AlertDialogTitle className="tracking-tight text-[15px]">{t("rotateConfirmTitle")}</AlertDialogTitle>
                    <AlertDialogDescription className="text-[12.5px]">{t("rotateConfirmBody")}</AlertDialogDescription>
                  </AlertDialogHeader>
                  <AlertDialogFooter>
                    <AlertDialogCancel className="text-[12.5px]">{t("cancel")}</AlertDialogCancel>
                    <AlertDialogAction onClick={rotate} className="text-[12.5px]">{t("rotate")}</AlertDialogAction>
                  </AlertDialogFooter>
                </AlertDialogContent>
              </AlertDialog>
            </div>

            {/* One-line automation hint — the URL and token above are the whole contract */}
            <p className="mt-3 text-[11px] leading-relaxed text-muted-foreground">
              {t("automationNote")}
            </p>
          </>
        ) : (
          <p className="mt-3 text-[12.5px] text-muted-foreground">{tokenError ? t("tokenFetchFailed") : t("setupRequired")}</p>
        )}
      </div>
    </section>
  );
}

export function SettingsView() {
  const { lang, setLang, user } = useNexora();
  const t = makeT(lang);
  const { theme, setTheme } = useTheme();
  const [entries, setEntries] = React.useState<AuditEntry[] | null>(null);
  const [auditError, setAuditError] = React.useState(false);
  const [loading, setLoading] = React.useState(true);

  React.useEffect(() => {
    api<{ entries: AuditEntry[] }>("/api/audit")
      .then((d) => setEntries(d.entries))
      .catch(() => {
        setEntries([]);
        setAuditError(true);
      })
      .finally(() => setLoading(false));
  }, []);

  return (
    <Stagger as="div" className="mx-auto w-full max-w-[1600px] p-4 md:p-6" step={0.05}>
      {/* Editorial page header */}
      <StaggerItem as="div">
        <ViewHeader
          eyebrow={lt(L.eyebrowWorkspace, lang)}
          title={t("settings")}
          sub={lt(L.settingsSub, lang)}
        />
      </StaggerItem>

      {/* Profile & session — hairline document section (section rhythm hangs on inner sections) */}
      <StaggerItem as="div">
        <section aria-label={t("session")} className="mt-7 border-b border-border/70 pb-7">
          <SectionTitle title={t("session")} />
          <div className="mt-4 flex items-center gap-3.5">
            {user && (
              <span className="rounded-full ring-2 ring-card">
                <UserAvatar name={user.name} hue={user.hue} size={44} />
              </span>
            )}
            <div className="min-w-0 flex-1">
              <p className="tracking-tight truncate text-[14.5px] font-semibold">{user?.name}</p>
              <p className="mt-0.5 flex items-center gap-1.5 truncate text-[12px] text-muted-foreground">
                <span className="truncate">{user?.email}</span>
                {user?.email && <CopyMorphButton value={user.email} label={lt(L.copyEmail, lang)} />}
              </p>
              {user?.title && (
                <p className="mt-0.5 truncate text-[11.5px] text-muted-foreground">
                  {lt(L.title, lang)}: {user.title}
                </p>
              )}
            </div>
          </div>
        </section>
      </StaggerItem>

      {/* Appearance & language — segmented controls with layoutId pill */}
      <StaggerItem as="div">
        <section aria-label={t("appearance")} className="mt-7 border-b border-border/70 pb-7">
          <SectionTitle title={t("appearance")} />
          <div className="mt-4 grid gap-4 sm:grid-cols-2">
            <div className="flex items-center gap-3">
              <span className="grid size-8 shrink-0 place-items-center rounded-lg bg-muted" aria-hidden>
                <Moon className="h-4 w-4 text-muted-foreground" />
              </span>
              <div className="min-w-0 flex-1">
                <p className="text-[13px] font-medium">{t("theme")}</p>
                <p className="text-[11.5px] text-muted-foreground">{t("themeDarkHint")}</p>
              </div>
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
            </div>
            <div className="flex items-center gap-3">
              <span className="grid size-8 shrink-0 place-items-center rounded-lg bg-muted" aria-hidden>
                <Languages className="h-4 w-4 text-muted-foreground" />
              </span>
              <div className="min-w-0 flex-1">
                <p className="text-[13px] font-medium">{t("language")}</p>
                <p className="text-[11.5px] text-muted-foreground">{t("languageDirectionNote")}</p>
              </div>
              <Segmented
                value={lang}
                onChange={(v) => setLang(v as Lang)}
                ariaLabel={t("language")}
                options={[
                  { value: "en", label: langMeta.en.label },
                  { value: "ar", label: langMeta.ar.label },
                ]}
              />
            </div>
          </div>
        </section>
      </StaggerItem>

      {/* Integrations — feed the pipeline from anywhere */}
      <StaggerItem as="div">
        <IntegrationsSection />
      </StaggerItem>

      {/* Data policies */}
      <StaggerItem as="div">
        <section aria-label={t("dataPolicies")} className="mt-7 border-b border-border/70 pb-7">
          <SectionTitle title={t("dataPolicies")} />
          <div className="mt-4 flex gap-2.5 rounded-md border border-border bg-muted/60 px-3 py-2.5">
            <Database className="mt-0.5 h-4 w-4 shrink-0 text-muted-foreground" aria-hidden />
            <p className="text-[12.5px] leading-relaxed text-muted-foreground">{t("retentionNote")}</p>
          </div>
          {/* Policy ledger — icon rows on hairlines instead of a disc list */}
          <ul className="mt-3 divide-y divide-border/60">
            {[t("policyPrivateRecords"), t("policyLedgerAppendOnly"), t("policyAiUnverified"), t("policyAuditTrail")].map((policy, i) => {
              const Icon = [ShieldCheck, Lock, Bot, ScrollText][i];
              return (
                <li key={i} className="flex items-start gap-2.5 py-2.5 first:pt-1 last:pb-0">
                  <Icon className="mt-0.5 h-3.5 w-3.5 shrink-0 text-muted-foreground/80" aria-hidden />
                  <span className="text-[12.5px] leading-relaxed text-muted-foreground">{policy}</span>
                </li>
              );
            })}
          </ul>
        </section>
      </StaggerItem>

      {/* Audit trail */}
      <StaggerItem as="div">
        <section aria-label={t("auditTrail")} className="mt-7">
          <SectionTitle title={t("auditTrail")} sub={t("auditSub")} />
          <div className="nexora-scroll mt-4 max-h-72 overflow-y-auto rounded-md border border-border">
            {loading && <div className="p-3"><LoadingRows rows={4} /></div>}
            {entries?.length === 0 && !loading && !auditError && (
              <EmptyState compact icon={ScrollText} title={t("noAuditEntries")} />
            )}
            {auditError && !loading && (
              <p role="alert" className="py-6 text-center text-[12.5px] text-destructive">{t("auditFetchFailed")}</p>
            )}
            <ul className="divide-y divide-border/70">
              {entries?.slice(0, 50).map((e) => (
                <li key={e.id} className="flex items-center gap-2.5 px-3 py-2.5 transition-colors hover:bg-muted/40">
                  <ScrollText className="h-3.5 w-3.5 shrink-0 text-muted-foreground" aria-hidden />
                  <UserAvatar name={e.user.name} hue={e.user.hue} size={18} />
                  <span className="text-[12.5px] font-medium">{e.user.name.split(" ")[0]}</span>
                  <Badge variant="outline" className={cn("shrink-0 text-[10.5px]", auditActionTone(e.action))}>
                    {AUDIT_ACTION_LABELS[e.action]?.[lang] ?? e.action}
                  </Badge>
                  {/* governance log voice — entities read as machine refs, never prose */}
                  <span className="min-w-0 flex-1 truncate font-mono text-[10.5px] text-muted-foreground/70" dir="ltr">
                    {e.entity}
                  </span>
                  <time dateTime={e.createdAt} className="tnum shrink-0 text-[11px] text-muted-foreground">
                    {new Date(e.createdAt).toLocaleString(lang === "ar" ? "ar-SA" : "en-US", { calendar: "gregory", dateStyle: "short", timeStyle: "short" })}
                  </time>
                </li>
              ))}
            </ul>
          </div>
        </section>
      </StaggerItem>
    </Stagger>
  );
}
