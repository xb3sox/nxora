"use client";

import * as React from "react";
import { useNexora } from "@/lib/store";
import { makeT, langMeta } from "@/lib/i18n";
import { api } from "@/lib/api-client";
import { SectionTitle, UserAvatar, LoadingRows } from "../shared";
import { Button } from "@/components/ui/button";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { useTheme } from "next-themes";
import { useToast } from "@/hooks/use-toast";
import { User, Moon, Languages, ScrollText, Database } from "lucide-react";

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

export function SettingsView() {
  const { lang, setLang, user, partners, setSession } = useNexora();
  const t = makeT(lang);
  const { theme, setTheme } = useTheme();
  const { toast } = useToast();
  const [entries, setEntries] = React.useState<AuditEntry[] | null>(null);
  const [loading, setLoading] = React.useState(true);

  React.useEffect(() => {
    api<{ entries: AuditEntry[] }>("/api/audit")
      .then((d) => setEntries(d.entries))
      .catch(() => setEntries([]))
      .finally(() => setLoading(false));
  }, []);

  return (
    <div className="p-4 md:p-6 max-w-[800px] space-y-6">
      {/* Profile & session */}
      <section className="rounded-lg border border-border bg-card p-4">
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
      <section className="rounded-lg border border-border bg-card p-4">
        <SectionTitle title={t("appearance")} />
        <div className="mt-4 grid sm:grid-cols-2 gap-4">
          <div className="flex items-center gap-3">
            <Moon className="h-4 w-4 text-muted-foreground" />
            <div className="flex-1">
              <p className="text-[13px] font-medium">Theme</p>
              <p className="text-[11.5px] text-muted-foreground">Midnight Navy surfaces in dark mode</p>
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
              <p className="text-[11.5px] text-muted-foreground">English LTR · العربية RTL</p>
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

      {/* Data policies */}
      <section className="rounded-lg border border-border bg-card p-4">
        <SectionTitle title={t("dataPolicies")} />
        <div className="mt-3 flex gap-2.5 rounded-md bg-muted/60 border border-border px-3 py-2.5">
          <Database className="h-4 w-4 text-muted-foreground shrink-0 mt-0.5" />
          <p className="text-[12.5px] text-muted-foreground leading-relaxed">{t("retentionNote")}</p>
        </div>
        <ul className="mt-3 space-y-1.5 text-[12.5px] text-muted-foreground list-disc ps-5">
          <li>PRIVATE records are visible only to their owner — enforced at the API, search, AI and export layers.</li>
          <li>Ledger entries are append-only; financial history is never overwritten.</li>
          <li>AI-extracted information is stored as UNVERIFIED evidence until a human confirms it.</li>
          <li>All consequential actions (sharing, verification, ledger writes) are recorded in the audit trail.</li>
        </ul>
      </section>

      {/* Audit trail */}
      <section className="rounded-lg border border-border bg-card p-4">
        <SectionTitle title={t("auditTrail")} sub="Last 50 consequential actions" />
        <div className="mt-4 max-h-72 overflow-y-auto nexora-scroll rounded-md border border-border divide-y divide-border">
          {loading && <div className="p-3"><LoadingRows rows={4} /></div>}
          {entries?.length === 0 && !loading && (
            <p className="text-[12.5px] text-muted-foreground text-center py-6">No audit entries yet.</p>
          )}
          {entries?.slice(0, 50).map((e) => (
            <div key={e.id} className="flex items-center gap-2.5 px-3 py-2">
              <ScrollText className="h-3.5 w-3.5 text-muted-foreground shrink-0" />
              <UserAvatar name={e.user.name} hue={e.user.hue} size={18} />
              <span className="text-[12.5px] font-medium">{e.user.name.split(" ")[0]}</span>
              <span className="text-[12.5px] text-muted-foreground font-mono">{e.action}</span>
              <span className="text-[11px] text-muted-foreground/70 truncate flex-1">{e.entity}</span>
              <span className="text-[11px] text-muted-foreground font-tnum shrink-0">
                {new Date(e.createdAt).toLocaleString(lang === "ar" ? "ar-SA" : "en-US", { dateStyle: "short", timeStyle: "short" })}
              </span>
            </div>
          ))}
        </div>
      </section>
    </div>
  );
}
