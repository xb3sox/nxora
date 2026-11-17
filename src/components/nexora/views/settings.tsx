"use client";

import * as React from "react";
import { AnimatePresence, motion } from "framer-motion";
import { useNexora } from "@/lib/store";
import { makeT, langMeta, type Lang } from "@/lib/i18n";
import { api } from "@/lib/api-client";
import { cn } from "@/lib/utils";
import { SPRINGS, useMotionSafe } from "@/lib/motion";
import { UserAvatar, LoadingRows, InlineSpinner, Segmented } from "../shared";
import { Stagger, StaggerItem } from "../motion-primitives";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle, AlertDialogTrigger } from "@/components/ui/alert-dialog";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { useTheme } from "next-themes";
import { useToast } from "@/hooks/use-toast";
import { User, Moon, Sun, Monitor, Languages, ScrollText, Database, PenLine, Webhook, Mic, FileText, MessageSquare, Mail, Copy, RefreshCcw, Eye, EyeOff, CheckCircle2, CircleAlert, Check, ShieldCheck, Lock, Bot } from "lucide-react";

interface AuditEntry {
  id: string;
  userId: string;
  action: string;
  entity: string;
  entityId?: string | null;
  meta: string;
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
  eyebrowProfile: { en: "Profile", ar: "الملف الشخصي" },
  eyebrowPreferences: { en: "Preferences", ar: "التفضيلات" },
  eyebrowIntegrations: { en: "Integrations", ar: "التكاملات" },
  eyebrowData: { en: "Data & governance", ar: "البيانات والحوكمة" },
  eyebrowAudit: { en: "Governance", ar: "الحوكمة" },
  themeSystem: { en: "System", ar: "النظام" },
  copyEmail: { en: "Copy email", ar: "نسخ البريد الإلكتروني" },
  copiedCheck: { en: "Copied", ar: "تم النسخ" },
  title: { en: "Title", ar: "المسمى" },
} as const;

function lt(map: (typeof L)[keyof typeof L], lang: Lang): string {
  return map[lang];
}

/** Governance voice for audit verbs: teal for writes-in, amber for changes, red for removals. */
function auditActionTone(action: string): string {
  if (/^(DELETE|REMOVE|WIPE)/.test(action)) return "border-destructive/25 bg-destructive/10 text-destructive";
  if (/^(CREATE|ADD|POST|APPEND|LINK)/.test(action)) return "border-emerald-600/25 bg-emerald-600/10 text-emerald-700 dark:text-emerald-400";
  if (/^(UPDATE|PATCH|SET|ROTATE|SWITCH)/.test(action)) return "border-amber-500/30 bg-amber-500/[0.09] text-amber-700 dark:text-amber-400";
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

/* ---------------- section head — numbered settings document typography ---------------- */

function SectionHead({ eyebrow, title, sub, index }: { eyebrow: string; title: string; sub?: string; index?: string }) {
  return (
    <div>
      <p className="flex items-center gap-2 text-[10.5px] font-semibold uppercase tracking-[0.16em] text-muted-foreground">
        {index && <span aria-hidden className="tnum font-mono text-[9.5px] font-medium text-muted-foreground/60">{index}</span>}
        {eyebrow}
      </p>
      <h2 className="tracking-tight mt-1.5 text-[17px] font-semibold leading-snug">{title}</h2>
      {sub && <p className="mt-1 max-w-xl text-[12.5px] leading-relaxed text-muted-foreground">{sub}</p>}
    </div>
  );
}

/* ================= Integrations (zero-manual-work ingestion) ================= */
function IntegrationsSection() {
  const { lang } = useNexora();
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

  const recipe = token
    ? `curl -X POST ${webhookUrl} \\\n  -H "Content-Type: application/json" \\\n  -d '{
    "channel": "WHATSAPP",
    "senderName": "Fahad Al-Ghamdi",
    "content": "We can move 3 containers from Jeddah next week — rate SAR 4,200 / container",
    "originalRef": "wa:msg:001"
  }'`
    : "";

  const channels: Array<{ icon: React.ComponentType<{ className?: string }>; name: string; desc: string; active: boolean; hint?: string }> = [
    { icon: PenLine, name: t("chManual"), desc: t("chManualDesc"), active: true },
    { icon: Webhook, name: t("chWebhook"), desc: t("chWebhookDesc"), active: !!token, hint: token ? undefined : t("setupRequired") },
    { icon: Mic, name: t("chVoice"), desc: t("chVoiceDesc"), active: true },
    { icon: FileText, name: t("chDocument"), desc: t("chDocumentDesc"), active: true },
    { icon: MessageSquare, name: t("chWhatsappDirect"), desc: t("chWhatsappDirectDesc"), active: false },
    { icon: Mail, name: t("chEmailDirect"), desc: t("chEmailDirectDesc"), active: false },
  ];

  return (
    <section aria-label={t("integrations")} className="mt-7 border-b border-border/70 pb-7">
      <SectionHead index="03" eyebrow={lt(L.eyebrowIntegrations, lang)} title={t("integrations")} sub={t("integrationsSub")} />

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
              </div>
            </div>
          );
        })}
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

            {/* Recipe */}
            <div className="mt-3">
              <div className="mb-1.5 flex items-center justify-between gap-2">
                <p className="font-medium uppercase tracking-wide text-[11.5px] text-muted-foreground">{t("webhookRecipeTitle")}</p>
                <Button variant="ghost" size="sm" className="press h-7 gap-1 text-[11.5px]" onClick={() => copy(recipe, "curl")}>
                  <Copy className="h-3 w-3" /> {t("copy")}
                </Button>
              </div>
              <pre className="nexora-scroll overflow-x-auto rounded-md border border-border bg-muted/70 p-3 font-mono text-[11px] leading-relaxed" dir="ltr">{recipe}</pre>
              <p className="mt-2 text-[11px] leading-relaxed text-muted-foreground">
                {t("automationNote")}
              </p>
            </div>
          </>
        ) : (
          <p className="mt-3 text-[12.5px] text-muted-foreground">{tokenError ? t("tokenFetchFailed") : t("setupRequired")}</p>
        )}
      </div>
    </section>
  );
}

export function SettingsView() {
  const { lang, setLang, user, partners, setSession } = useNexora();
  const t = makeT(lang);
  const { theme, setTheme } = useTheme();
  const { toast } = useToast();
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
        <header className="border-b border-border/70 pb-4">
          <p className="text-[10.5px] font-semibold uppercase tracking-[0.18em] text-emerald-700 dark:text-emerald-400">{lt(L.eyebrowWorkspace, lang)}</p>
          <h1 className=" tracking-tight mt-1.5 text-[28px] font-semibold leading-[1.05]">{t("settings")}</h1>
          <p className="mt-1.5 max-w-xl text-[12.5px] leading-relaxed text-muted-foreground">{lt(L.settingsSub, lang)}</p>
        </header>
      </StaggerItem>

      {/* Profile & session — hairline document section (section rhythm hangs on inner sections) */}
      <StaggerItem as="div">
        <section aria-label={t("session")} className="mt-7 border-b border-border/70 pb-7">
          <SectionHead index="01" eyebrow={lt(L.eyebrowProfile, lang)} title={t("session")} />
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
          <div className="mt-4 flex items-center gap-2 flex-wrap">
            <User className="h-3.5 w-3.5 text-muted-foreground" aria-hidden />
            <span className="text-[12px] text-muted-foreground">{t("switchPartner")}:</span>
            {partners.map((p) => (
              <Button
                key={p.id}
                variant={p.id === user?.id ? "secondary" : "outline"}
                size="sm"
                className="press h-7 text-[12px]"
                disabled={p.id === user?.id}
                onClick={async () => {
                  const d = await api<{ user: never }>("/api/session", { method: "POST", json: { userId: p.id } });
                  setSession(d.user, partners);
                  toast({ title: t("switchPartner"), description: p.name });
                  window.dispatchEvent(new Event("nexora:refresh"));
                }}
              >
                <UserAvatar name={p.name} hue={p.hue} size={16} /> {p.name}
              </Button>
            ))}
          </div>
        </section>
      </StaggerItem>

      {/* Appearance & language — segmented controls with layoutId pill */}
      <StaggerItem as="div">
        <section aria-label={t("appearance")} className="mt-7 border-b border-border/70 pb-7">
          <SectionHead index="02" eyebrow={lt(L.eyebrowPreferences, lang)} title={t("appearance")} />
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
          <SectionHead index="04" eyebrow={lt(L.eyebrowData, lang)} title={t("dataPolicies")} />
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
          <SectionHead index="05" eyebrow={lt(L.eyebrowAudit, lang)} title={t("auditTrail")} sub={t("auditSub")} />
          <div className="nexora-scroll mt-4 max-h-72 overflow-y-auto rounded-md border border-border">
            {loading && <div className="p-3"><LoadingRows rows={4} /></div>}
            {entries?.length === 0 && !loading && !auditError && (
              <p className="py-6 text-center text-[12.5px] text-muted-foreground">{t("noAuditEntries")}</p>
            )}
            {auditError && !loading && (
              <p role="alert" className="py-6 text-center text-[12.5px] text-destructive">{t("auditFetchFailed")}</p>
            )}
            <ul className="divide-y divide-border/70">
              {entries?.slice(0, 50).map((e) => (
                <li key={e.id} className="flex items-center gap-2.5 px-3 py-2 transition-colors hover:bg-muted/40">
                  <ScrollText className="h-3.5 w-3.5 shrink-0 text-muted-foreground" aria-hidden />
                  <UserAvatar name={e.user.name} hue={e.user.hue} size={18} />
                  <span className="text-[12.5px] font-medium">{e.user.name.split(" ")[0]}</span>
                  <Badge variant="outline" className={cn("shrink-0 font-mono text-[10px]", auditActionTone(e.action))}>{e.action}</Badge>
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
