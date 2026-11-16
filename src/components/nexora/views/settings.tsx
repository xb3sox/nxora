"use client";

import * as React from "react";
import { useNexora } from "@/lib/store";
import { makeT, langMeta } from "@/lib/i18n";
import { api } from "@/lib/api-client";
import { SectionTitle, UserAvatar, LoadingRows, InlineSpinner } from "../shared";
import { Button } from "@/components/ui/button";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Badge } from "@/components/ui/badge";
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle, AlertDialogTrigger } from "@/components/ui/alert-dialog";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { useTheme } from "next-themes";
import { useToast } from "@/hooks/use-toast";
import { User, Moon, Languages, ScrollText, Database, PenLine, Webhook, Mic, FileText, MessageSquare, Mail, Copy, RefreshCcw, Eye, EyeOff, CheckCircle2, CircleAlert } from "lucide-react";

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
    <section className="rounded-xl border border-border bg-card p-4" aria-label={t("integrations")}>
      <SectionTitle title={t("integrations")} sub={t("integrationsSub")} />

      {/* Channel status grid */}
      <div className="mt-4 grid sm:grid-cols-2 gap-2.5">
        {channels.map((ch) => {
          const Icon = ch.icon;
          return (
            <div key={ch.name} className="min-w-0 flex items-start gap-2.5 rounded-lg border border-border bg-background/40 p-3">
              <div className="rounded-md bg-muted p-1.5 shrink-0">
                <Icon className="h-4 w-4 text-muted-foreground" aria-hidden />
              </div>
              <div className="min-w-0 flex-1">
                <div className="flex items-center gap-2">
                  <p className="text-[13px] font-medium truncate">{ch.name}</p>
                  <Badge
                    variant="outline"
                    className={`ms-auto shrink-0 text-[10px] gap-1 ${ch.active ? "bg-[#36B7A0]/10 text-[#1d7a6b] border-[#36B7A0]/25 dark:text-[#5fd0bd]" : "bg-muted text-muted-foreground border-border"}`}
                  >
                    {ch.active ? <CheckCircle2 className="h-3 w-3" aria-hidden /> : <CircleAlert className="h-3 w-3" aria-hidden />}
                    {ch.active ? t("channelActive") : t("channelSetupRequired")}
                  </Badge>
                </div>
                <p className="text-[11.5px] text-muted-foreground mt-1 leading-relaxed">{ch.desc}</p>
              </div>
            </div>
          );
        })}
      </div>

      {/* Webhook endpoint + token */}
      <div className="mt-4 rounded-lg border border-border bg-background/40 p-3.5">
        <div className="flex items-center gap-2">
          <Webhook className="h-4 w-4 text-primary" aria-hidden />
          <p className="text-[13px] font-medium">{t("webhookUrl")}</p>
          <Badge variant="outline" className="text-[10px] font-mono">POST</Badge>
        </div>
        {loading ? (
          <div className="mt-3"><LoadingRows rows={1} /></div>
        ) : token ? (
          <>
            <div className="mt-3 flex items-center gap-2">
              <code className="flex-1 min-w-0 truncate rounded-md bg-muted/70 border border-border px-2.5 py-1.5 text-[11.5px] font-mono" dir="ltr">
                POST /api/integrations/webhook?token=••••••••••••
              </code>
              <Tooltip>
                <TooltipTrigger asChild>
                  <Button variant="outline" size="icon" className="h-8 w-8 shrink-0" onClick={() => copy(webhookUrl, t("webhookUrl"))} aria-label={t("copy")}>
                    <Copy className="h-3.5 w-3.5" />
                  </Button>
                </TooltipTrigger>
                <TooltipContent>{t("copy")}</TooltipContent>
              </Tooltip>
            </div>
            <div className="mt-2.5 flex items-center gap-2">
              <p className="text-[12px] text-muted-foreground shrink-0">{t("webhookTokenLabel")}:</p>
              <code className="flex-1 min-w-0 truncate rounded-md bg-muted/70 border border-border px-2.5 py-1.5 text-[11.5px] font-mono" dir="ltr">
                {revealed ? token : `${token.slice(0, 8)}${"•".repeat(20)}`}
              </code>
              <Button variant="ghost" size="icon" className="h-8 w-8 shrink-0" onClick={() => setRevealed((r) => !r)} aria-label={revealed ? t("hide") : t("reveal")}>
                {revealed ? <EyeOff className="h-3.5 w-3.5" /> : <Eye className="h-3.5 w-3.5" />}
              </Button>
              <AlertDialog>
                <AlertDialogTrigger asChild>
                  <Button variant="outline" size="sm" className="h-8 gap-1.5 text-[12px] shrink-0" disabled={rotating}>
                    {rotating ? <InlineSpinner className="h-3.5 w-3.5" /> : <RefreshCcw className="h-3.5 w-3.5" />}
                    {t("rotate")}
                  </Button>
                </AlertDialogTrigger>
                <AlertDialogContent>
                  <AlertDialogHeader>
                    <AlertDialogTitle className="text-[15px]">{t("rotateConfirmTitle")}</AlertDialogTitle>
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
              <div className="flex items-center justify-between gap-2 mb-1.5">
                <p className="text-[11.5px] uppercase tracking-wide text-muted-foreground font-medium">{t("webhookRecipeTitle")}</p>
                <Button variant="ghost" size="sm" className="h-7 gap-1 text-[11.5px]" onClick={() => copy(recipe, "curl")}>
                  <Copy className="h-3 w-3" /> {t("copy")}
                </Button>
              </div>
              <pre className="rounded-md bg-muted/70 border border-border p-3 text-[11px] font-mono leading-relaxed overflow-x-auto nexora-scroll" dir="ltr">{recipe}</pre>
              <p className="text-[11px] text-muted-foreground mt-2 leading-relaxed">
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
    <div className="p-4 md:p-6 max-w-[900px] space-y-6">
      {/* Profile & session */}
      <section className="rounded-xl border border-border bg-card p-4">
        <SectionTitle title={t("session")} />
        <div className="mt-4 flex items-center gap-3">
          {user && <UserAvatar name={user.name} hue={user.hue} size={40} />}
          <div className="flex-1 min-w-0">
            <p className="text-[14px] font-medium">{user?.name}</p>
            <p className="text-[12px] text-muted-foreground">{user?.email} · {user?.title}</p>
          </div>
        </div>
        <div className="mt-4 flex items-center gap-2 flex-wrap">
          <User className="h-3.5 w-3.5 text-muted-foreground" />
          <span className="text-[12px] text-muted-foreground">{t("switchPartner")}:</span>
          {partners.map((p) => (
            <Button
              key={p.id}
              variant={p.id === user?.id ? "secondary" : "outline"}
              size="sm"
              className="h-7 text-[12px]"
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

      {/* Appearance & language */}
      <section className="rounded-xl border border-border bg-card p-4">
        <SectionTitle title={t("appearance")} />
        <div className="mt-4 grid sm:grid-cols-2 gap-4">
          <div className="flex items-center gap-3">
            <Moon className="h-4 w-4 text-muted-foreground" />
            <div className="flex-1">
              <p className="text-[13px] font-medium">{t("theme")}</p>
              <p className="text-[11.5px] text-muted-foreground">{t("themeDarkHint")}</p>
            </div>
            <Select value={theme} onValueChange={(v) => setTheme(v)}>
              <SelectTrigger className="h-8 w-[100px] text-[12px]"><SelectValue /></SelectTrigger>
              <SelectContent>
                <SelectItem value="light">{t("themeLight")}</SelectItem>
                <SelectItem value="dark">{t("themeDark")}</SelectItem>
              </SelectContent>
            </Select>
          </div>
          <div className="flex items-center gap-3">
            <Languages className="h-4 w-4 text-muted-foreground" />
            <div className="flex-1">
              <p className="text-[13px] font-medium">{t("language")}</p>
              <p className="text-[11.5px] text-muted-foreground">{t("languageDirectionNote")}</p>
            </div>
            <Select value={lang} onValueChange={(v) => setLang(v as "en" | "ar")}>
              <SelectTrigger className="h-8 w-[100px] text-[12px]"><SelectValue /></SelectTrigger>
              <SelectContent>
                <SelectItem value="en">{langMeta.en.label}</SelectItem>
                <SelectItem value="ar">{langMeta.ar.label}</SelectItem>
              </SelectContent>
            </Select>
          </div>
        </div>
      </section>

      {/* Integrations — feed the pipeline from anywhere */}
      <IntegrationsSection />

      {/* Data policies */}
      <section className="rounded-xl border border-border bg-card p-4">
        <SectionTitle title={t("dataPolicies")} />
        <div className="mt-3 flex gap-2.5 rounded-md bg-muted/60 border border-border px-3 py-2.5">
          <Database className="h-4 w-4 text-muted-foreground shrink-0 mt-0.5" />
          <p className="text-[12.5px] text-muted-foreground leading-relaxed">{t("retentionNote")}</p>
        </div>
        <ul className="mt-3 space-y-1.5 text-[12.5px] text-muted-foreground list-disc ps-5">
          <li>{t("policyPrivateRecords")}</li>
          <li>{t("policyLedgerAppendOnly")}</li>
          <li>{t("policyAiUnverified")}</li>
          <li>{t("policyAuditTrail")}</li>
        </ul>
      </section>

      {/* Audit trail */}
      <section className="rounded-xl border border-border bg-card p-4">
        <SectionTitle title={t("auditTrail")} sub={t("auditSub")} />
        <div className="mt-4 max-h-72 overflow-y-auto nexora-scroll rounded-md border border-border divide-y divide-border">
          {loading && <div className="p-3"><LoadingRows rows={4} /></div>}
          {entries?.length === 0 && !loading && !auditError && (
            <p className="text-[12.5px] text-muted-foreground text-center py-6">{t("noAuditEntries")}</p>
          )}
          {auditError && !loading && (
            <p role="alert" className="text-[12.5px] text-destructive text-center py-6">{t("auditFetchFailed")}</p>
          )}
          {entries?.slice(0, 50).map((e) => (
            <div key={e.id} className="flex items-center gap-2.5 px-3 py-2">
              <ScrollText className="h-3.5 w-3.5 text-muted-foreground shrink-0" />
              <UserAvatar name={e.user.name} hue={e.user.hue} size={18} />
              <span className="text-[12.5px] font-medium">{e.user.name.split(" ")[0]}</span>
              <span className="text-[12.5px] text-muted-foreground font-mono">{e.action}</span>
              <span className="text-[11px] text-muted-foreground/70 truncate flex-1">{e.entity}</span>
              <span className="text-[11px] text-muted-foreground font-tnum shrink-0">
                {new Date(e.createdAt).toLocaleString(lang === "ar" ? "ar-SA" : "en-US", { calendar: "gregory", dateStyle: "short", timeStyle: "short" })}
              </span>
            </div>
          ))}
        </div>
      </section>
    </div>
  );
}
