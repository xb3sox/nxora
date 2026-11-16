"use client";

import * as React from "react";
import { useNexora } from "@/lib/store";
import { makeT } from "@/lib/i18n";
import { api, type Person, type CompanyRow, type IntroRow } from "@/lib/api-client";
import { VisibilityBadge, LoadingRows, ErrorState, EmptyState, SectionTitle, UserAvatar, KV, Segmented } from "../shared";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Switch } from "@/components/ui/switch";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription } from "@/components/ui/dialog";
import { Sheet, SheetContent, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { Badge } from "@/components/ui/badge";
import { useToast } from "@/hooks/use-toast";
import { Building2, Plus, Search, Network as NetworkIcon, UserPlus, ArrowRight, Users as UsersIcon } from "lucide-react";

interface PathResult {
  via: { id: string; name: string; title?: string | null; company?: { name: string } | null };
  via2?: { id: string; name: string; title?: string | null; company?: { name: string } | null };
  hops: number;
  strength: number;
  note?: string;
}

/** Bilingual labels for the relationship-kind enum (schema: colleague | client | …). */
const RELATIONSHIP_KINDS: Record<string, { en: string; ar: string }> = {
  colleague: { en: "Colleague", ar: "زميل عمل" },
  client: { en: "Client", ar: "عميل" },
  supplier: { en: "Supplier", ar: "مورّد" },
  investor: { en: "Investor", ar: "مستثمر" },
  friend: { en: "Friend", ar: "صديق" },
  partner: { en: "Partner", ar: "شريك" },
  other: { en: "Other", ar: "أخرى" },
};

/** Bilingual labels for the introduction-status enum (schema: REQUESTED | MADE | ACCEPTED | DECLINED). */
const INTRO_STATUS_LABELS: Record<string, { en: string; ar: string }> = {
  REQUESTED: { en: "Requested", ar: "مطلوب" },
  MADE: { en: "Made", ar: "تمّ" },
  ACCEPTED: { en: "Accepted", ar: "مقبول" },
  DECLINED: { en: "Declined", ar: "مرفوض" },
};

interface ContactDetail {
  relationships: Array<{ id: string; kind: string; strength: number; note?: string | null; from: { id: string; name: string } | null; to: { id: string; name: string } | null }>;
  paths: PathResult[];
}

export function NetworkView() {
  const { lang, user } = useNexora();
  const t = makeT(lang);
  const { toast } = useToast();
  const [tab, setTab] = React.useState<"people" | "companies">("people");
  const [contacts, setContacts] = React.useState<Person[] | null>(null);
  const [companies, setCompanies] = React.useState<CompanyRow[] | null>(null);
  const [intros, setIntros] = React.useState<IntroRow[]>([]);
  const [error, setError] = React.useState<string | null>(null);
  const [loading, setLoading] = React.useState(true);
  const [q, setQ] = React.useState("");
  const [selected, setSelected] = React.useState<Person | null>(null);
  const [detail, setDetail] = React.useState<ContactDetail | null>(null);
  const [detailLoading, setDetailLoading] = React.useState(false);
  const [dialogOpen, setDialogOpen] = React.useState(false);
  const [introMessage, setIntroMessage] = React.useState("");
  const [requesting, setRequesting] = React.useState(false);

  const load = React.useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [c, co, it] = await Promise.all([
        api<{ contacts: Person[] }>("/api/contacts"),
        api<{ companies: CompanyRow[] }>("/api/companies"),
        api<{ introductions: IntroRow[] }>("/api/introductions"),
      ]);
      setContacts(c.contacts);
      setCompanies(co.companies);
      setIntros(it.introductions);
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setLoading(false);
    }
  }, []);

  React.useEffect(() => {
    load();
    const onRefresh = () => load();
    window.addEventListener("nexora:refresh", onRefresh);
    return () => window.removeEventListener("nexora:refresh", onRefresh);
  }, [load]);

  const openDetail = async (p: Person) => {
    setSelected(p);
    setDetail(null);
    setDetailLoading(true);
    try {
      const [d, paths] = await Promise.all([
        api<ContactDetail>(`/api/contacts/${p.id}`),
        api<{ paths: PathResult[] }>(`/api/relationships/paths?targetContactId=${p.id}`),
      ]);
      setDetail({ ...d, paths: paths.paths });
    } catch {
      setDetail({ relationships: [], paths: [] });
    } finally {
      setDetailLoading(false);
    }
  };

  const setVisibility = async (p: Person, shared: boolean) => {
    try {
      await api(`/api/contacts/${p.id}`, { method: "PATCH", json: { visibility: shared ? "SHARED" : "PRIVATE" } });
      setContacts((prev) => prev?.map((c) => (c.id === p.id ? { ...c, visibility: shared ? "SHARED" : "PRIVATE" } : c)) ?? null);
      setSelected((s) => (s?.id === p.id ? { ...s, visibility: shared ? "SHARED" : "PRIVATE" } : s));
      toast({ title: shared ? t("shared") : t("private"), description: p.name });
    } catch (e) {
      toast({ title: t("errorTitle"), description: e instanceof Error ? e.message : String(e), variant: "destructive" });
    }
  };

  const requestIntro = async (p: Person, viaId: string) => {
    setRequesting(true);
    try {
      await api("/api/introductions", {
        method: "POST",
        json: { targetContactId: p.id, viaContactId: viaId, message: introMessage || undefined },
      });
      toast({ title: t("requestIntro"), description: `${p.name} — ${t("viaConnection")}` });
      setIntroMessage("");
      const it = await api<{ introductions: IntroRow[] }>("/api/introductions");
      setIntros(it.introductions);
    } catch (e) {
      toast({ title: t("errorTitle"), description: e instanceof Error ? e.message : String(e), variant: "destructive" });
    } finally {
      setRequesting(false);
    }
  };

  const visibleContacts = (contacts ?? []).filter((c) => {
    if (!q.trim()) return true;
    const hay = `${c.name} ${c.title ?? ""} ${c.company?.name ?? ""} ${c.city ?? ""}`.toLowerCase();
    return hay.includes(q.trim().toLowerCase());
  });

  return (
    <div className="p-4 md:p-6 max-w-[900px]">
      <SectionTitle
        title={t("network")}
        sub={t("networkSub")}
        action={
          <Button size="sm" className="h-8 gap-1.5 text-[12.5px]" onClick={() => setDialogOpen(true)}>
            <Plus className="h-3.5 w-3.5" /> {t("addContact")}
          </Button>
        }
      />

      <div className="mt-4 flex items-center gap-2 flex-wrap">
        <Segmented
          value={tab}
          onChange={setTab}
          options={[
            { value: "people", label: t("people"), icon: UsersIcon },
            { value: "companies", label: t("companies"), icon: Building2 },
          ]}
        />
        {tab === "people" && (
          <div className="relative flex-1 min-w-[160px]">
            <Search className="absolute start-2.5 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-muted-foreground" />
            <Input value={q} onChange={(e) => setQ(e.target.value)} placeholder={t("search")} className="h-9 ps-8 text-[13px]" />
          </div>
        )}
      </div>

      {error && <div className="mt-4"><ErrorState message={error} onRetry={load} retryLabel={t("retry")} /></div>}
      {loading && <div className="mt-4"><LoadingRows rows={5} /></div>}

      {tab === "people" && !loading && !error && (
        <>
          {visibleContacts.length === 0 ? (
            <div className="mt-4">
              <EmptyState icon={UsersIcon} title={t("emptyTitle")} sub={t("networkEmptySub")}
                action={<Button size="sm" variant="outline" onClick={() => setDialogOpen(true)}><Plus className="h-3.5 w-3.5" /> {t("addContact")}</Button>} />
            </div>
          ) : (
            <div className="mt-4 rounded-lg border border-border bg-card divide-y divide-border overflow-hidden">
              {visibleContacts.map((c) => {
                const mine = c.ownerId === user?.id;
                return (
                  <button key={c.id} onClick={() => openDetail(c)} className="w-full flex items-center gap-3 px-3.5 py-3 text-start hover:bg-muted/50 transition-colors">
                    <UserAvatar name={c.name} hue={mine ? (c.owner?.hue ?? 220) : 160} size={34} />
                    <div className="min-w-0 flex-1">
                      <p className="text-[13.5px] font-medium truncate">
                        {c.name}
                        {!mine && <span className="ms-2 text-[10.5px] text-muted-foreground font-normal">· {c.owner?.name}</span>}
                      </p>
                      <p className="text-[12px] text-muted-foreground truncate mt-0.5">
                        {c.title ?? "—"}{c.company ? ` · ${c.company.name}` : ""}{c.city ? ` · ${c.city}` : ""}
                      </p>
                    </div>
                    <VisibilityBadge visibility={c.visibility} label={t(c.visibility === "PRIVATE" ? "private" : "shared")} />
                  </button>
                );
              })}
            </div>
          )}

          {intros.length > 0 && (
            <div className="mt-5">
              <h3 className="text-[12px] font-semibold uppercase tracking-wide text-muted-foreground mb-2">{t("introRequests")}</h3>
              <div className="rounded-lg border border-border bg-card divide-y divide-border overflow-hidden">
                {intros.map((it) => (
                  <div key={it.id} className="flex items-center gap-3 px-3.5 py-2.5">
                    <ArrowRight className="h-3.5 w-3.5 text-primary" />
                    <p className="text-[12.5px] flex-1 min-w-0 truncate">
                      <span className="font-medium">{it.target?.name}</span> {t("viaLabel")} <span className="font-medium">{it.via?.name}</span>
                    </p>
                    <Badge variant="outline" className="text-[10.5px]">{INTRO_STATUS_LABELS[it.status]?.[lang] ?? it.status}</Badge>
                  </div>
                ))}
              </div>
            </div>
          )}
        </>
      )}

      {tab === "companies" && !loading && !error && (
        <div className="mt-4 grid sm:grid-cols-2 gap-3">
          {(companies ?? []).map((co) => (
            <div key={co.id} className="rounded-lg border border-border bg-card p-4">
              <div className="flex items-center gap-2.5">
                <div className="rounded-md bg-muted p-2"><Building2 className="h-4 w-4 text-muted-foreground" /></div>
                <div className="min-w-0">
                  <p className="text-[13.5px] font-medium truncate">{co.name}</p>
                  <p className="text-[12px] text-muted-foreground truncate">{co.industry ?? "—"} · {co.location ?? "—"}</p>
                </div>
              </div>
              {co.contacts.length > 0 && (
                <div className="mt-3 space-y-1">
                  {co.contacts.slice(0, 3).map((c) => (
                    <p key={c.id} className="text-[12px] text-muted-foreground truncate">· {c.name}</p>
                  ))}
                  {co.contacts.length > 3 && <p className="text-[11px] text-muted-foreground font-tnum">+{co.contacts.length - 3} {t("moreContacts")}</p>}
                </div>
              )}
              <div className="mt-2.5 flex items-center gap-1.5">
                <VisibilityBadge visibility={co.visibility} label={t(co.visibility === "PRIVATE" ? "private" : "shared")} />
                {co.owner && <span className="text-[11px] text-muted-foreground">· {co.owner.name}</span>}
              </div>
            </div>
          ))}
          {(companies ?? []).length === 0 && <EmptyState icon={Building2} title={t("emptyTitle")} sub={t("companiesEmptySub")} />}
        </div>
      )}

      {/* Contact detail */}
      <Sheet open={!!selected} onOpenChange={(open) => !open && setSelected(null)}>
        <SheetContent className="w-full sm:max-w-lg overflow-y-auto nexora-scroll p-0" side={lang === "ar" ? "left" : "right"}>
          {selected && (
            <div className="p-5 space-y-5">
              <SheetHeader className="p-0 space-y-2">
                <div className="flex items-center gap-3">
                  <UserAvatar name={selected.name} hue={selected.owner?.hue ?? 220} size={42} />
                  <div>
                    <SheetTitle className="text-[16px]">{selected.name}</SheetTitle>
                    <p className="text-[12.5px] text-muted-foreground">{selected.title ?? "—"}{selected.company ? ` · ${selected.company.name}` : ""}</p>
                  </div>
                </div>
              </SheetHeader>

              {selected.ownerId !== user?.id && selected.owner && (
                <p className="text-[12px] text-muted-foreground">{t("owner")}: {selected.owner.name}</p>
              )}

              <div className="grid grid-cols-2 gap-3">
                <KV label={t("email")}>{selected.email ?? "—"}</KV>
                <KV label={t("phone")}><span className="font-tnum">{selected.phone ?? "—"}</span></KV>
                <KV label={t("city")}>{selected.city ?? "—"}</KV>
                <KV label={t("tags")}>
                  <div className="flex flex-wrap gap-1">
                    {JSON.parse(selected.tags || "[]").map((tg: string) => (
                      <Badge key={tg} variant="outline" className="text-[10.5px]">{tg}</Badge>
                    ))}
                    {JSON.parse(selected.tags || "[]").length === 0 && "—"}
                  </div>
                </KV>
              </div>

              {selected.notes !== undefined && selected.ownerId === user?.id && (
                <KV label={t("notes")}>
                  <p className="text-[13px] text-foreground/90 leading-relaxed">{selected.notes ?? "—"}</p>
                </KV>
              )}

              {selected.ownerId === user?.id && (
                <div className="flex items-center justify-between rounded-lg border border-border p-3">
                  <div>
                    <p className="text-[13px] font-medium">{t("visibility")}</p>
                    <p className="text-[11.5px] text-muted-foreground">{selected.visibility === "SHARED" ? t("partnerSeesToo") : t("onlyYouSee")}</p>
                  </div>
                  <Switch checked={selected.visibility === "SHARED"} onCheckedChange={(v) => setVisibility(selected, v)} aria-label={t("visibility")} />
                </div>
              )}

              {/* Relationships */}
              <div>
                <p className="text-[11.5px] uppercase tracking-wide text-muted-foreground font-medium mb-2">{t("relationships")}</p>
                {detailLoading ? (
                  <LoadingRows rows={2} />
                ) : detail && detail.relationships.length > 0 ? (
                  <div className="space-y-1.5">
                    {detail.relationships.map((r) => {
                      const other = r.from?.id === selected.id ? r.to : r.from;
                      if (!other) return null;
                      return (
                        <div key={r.id} className="flex items-center gap-2.5 rounded-md border border-border px-2.5 py-2">
                          <UserAvatar name={other.name} size={22} />
                          <div className="flex-1 min-w-0">
                            <p className="text-[12.5px] font-medium truncate">{other.name}</p>
                            <p className="text-[11px] text-muted-foreground">{RELATIONSHIP_KINDS[r.kind]?.[lang] ?? r.kind}</p>
                          </div>
                          <div className="flex gap-0.5" aria-label={`${t("strengthLabel")} ${r.strength}/5`}>
                            {Array.from({ length: 5 }).map((_, i) => (
                              <span key={i} className={`h-1.5 w-1.5 rounded-full ${i < r.strength ? "bg-primary" : "bg-border"}`} />
                            ))}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                ) : (
                  <p className="text-[12.5px] text-muted-foreground">{t("noRelationships")}</p>
                )}
              </div>

              {/* Relationship paths */}
              {detail && detail.paths.length > 0 && (
                <div>
                  <p className="text-[11.5px] uppercase tracking-wide text-muted-foreground font-medium mb-2">{t("whoCanIntroduce")}</p>
                  <div className="space-y-1.5">
                    {detail.paths.map((p, idx) => (
                      <div key={idx} className="flex items-center gap-2.5 rounded-md border border-border px-2.5 py-2">
                        <NetworkIcon className="h-3.5 w-3.5 text-teal shrink-0" style={{ color: "var(--teal)" }} />
                        <div className="flex-1 min-w-0">
                          <p className="text-[12.5px] font-medium truncate">
                            {p.via.name}
                            {p.via2 && <span className="text-muted-foreground"> → {p.via2.name}</span>}
                          </p>
                          <p className="text-[11px] text-muted-foreground truncate">
                            {p.hops === 1 ? t("directConnection") : t("twoHops")}{p.note ? ` · ${p.note}` : ""}
                          </p>
                        </div>
                        <Button
                          variant="outline"
                          size="sm"
                          className="h-7 text-[11.5px] gap-1"
                          disabled={requesting}
                          onClick={() => requestIntro(selected, p.via.id)}
                        >
                          <UserPlus className="h-3 w-3" /> {t("requestIntro")}
                        </Button>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>
          )}
        </SheetContent>
      </Sheet>

      <NewContactDialog open={dialogOpen} onOpenChange={setDialogOpen} onCreated={load} />
    </div>
  );
}

function NewContactDialog({ open, onOpenChange, onCreated }: { open: boolean; onOpenChange: (v: boolean) => void; onCreated: () => void }) {
  const { lang, user } = useNexora();
  const t = makeT(lang);
  const { toast } = useToast();
  const [saving, setSaving] = React.useState(false);
  const [form, setForm] = React.useState({ name: "", title: "", email: "", phone: "", city: "", companyId: "", notes: "", tags: "", visibility: "PRIVATE", language: "EN" });
  const [companies, setCompanies] = React.useState<CompanyRow[]>([]);

  React.useEffect(() => {
    if (open) api<{ companies: CompanyRow[] }>("/api/companies").then((d) => setCompanies(d.companies)).catch(() => {});
  }, [open]);

  const set = (k: keyof typeof form) => (v: string) => setForm((f) => ({ ...f, [k]: v }));

  const submit = async () => {
    if (!form.name.trim()) {
      toast({ title: t("errorTitle"), description: t("nameRequired"), variant: "destructive" });
      return;
    }
    setSaving(true);
    try {
      await api("/api/contacts", {
        method: "POST",
        json: { ...form, tags: form.tags ? form.tags.split(",").map((s) => s.trim()).filter(Boolean) : [] },
      });
      toast({ title: t("newContact"), description: form.name });
      onOpenChange(false);
      setForm({ name: "", title: "", email: "", phone: "", city: "", companyId: "", notes: "", tags: "", visibility: "PRIVATE", language: "EN" });
      onCreated();
    } catch (e) {
      toast({ title: t("errorTitle"), description: e instanceof Error ? e.message : String(e), variant: "destructive" });
    } finally {
      setSaving(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-md max-h-[90vh] overflow-y-auto nexora-scroll">
        <DialogHeader>
          <DialogTitle className="text-[15px]">{t("addContact")}</DialogTitle>
          <DialogDescription className="text-[12.5px]">{t("nameOnlyHint")}</DialogDescription>
        </DialogHeader>
        <div className="space-y-3.5">
          <div className="space-y-1.5">
            <Label className="text-[12px]">{t("name")} *</Label>
            <Input value={form.name} onChange={(e) => set("name")(e.target.value)} className="h-9 text-[13px]" dir="auto" />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-1.5">
              <Label className="text-[12px]">{t("jobTitle")}</Label>
              <Input value={form.title} onChange={(e) => set("title")(e.target.value)} className="h-9 text-[13px]" dir="auto" />
            </div>
            <div className="space-y-1.5">
              <Label className="text-[12px]">{t("company")}</Label>
              <Select value={form.companyId || "none"} onValueChange={(v) => set("companyId")(v === "none" ? "" : v)}>
                <SelectTrigger className="h-9 text-[13px]"><SelectValue /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="none">—</SelectItem>
                  {companies.map((c) => <SelectItem key={c.id} value={c.id}>{c.name}</SelectItem>)}
                </SelectContent>
              </Select>
            </div>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-1.5">
              <Label className="text-[12px]">{t("email")}</Label>
              <Input type="email" value={form.email} onChange={(e) => set("email")(e.target.value)} className="h-9 text-[13px]" />
            </div>
            <div className="space-y-1.5">
              <Label className="text-[12px]">{t("phone")}</Label>
              <Input value={form.phone} onChange={(e) => set("phone")(e.target.value)} className="h-9 text-[13px] font-tnum" />
            </div>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-1.5">
              <Label className="text-[12px]">{t("city")}</Label>
              <Input value={form.city} onChange={(e) => set("city")(e.target.value)} className="h-9 text-[13px]" />
            </div>
            <div className="space-y-1.5">
              <Label className="text-[12px]">{t("visibility")}</Label>
              <Select value={form.visibility} onValueChange={set("visibility")}>
                <SelectTrigger className="h-9 text-[13px]"><SelectValue /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="PRIVATE">{t("private")}</SelectItem>
                  <SelectItem value="SHARED">{t("shared")}</SelectItem>
                </SelectContent>
              </Select>
            </div>
          </div>
          <div className="space-y-1.5">
            <Label className="text-[12px]">{t("tags")}</Label>
            <Input value={form.tags} onChange={(e) => set("tags")(e.target.value)} className="h-9 text-[13px]" placeholder="logistics, key-account" />
          </div>
          <div className="space-y-1.5">
            <Label className="text-[12px]">{t("notes")}</Label>
            <Textarea value={form.notes} onChange={(e) => set("notes")(e.target.value)} rows={2} className="text-[13px]" />
          </div>
          <div className="flex justify-end gap-2">
            <Button variant="ghost" size="sm" onClick={() => onOpenChange(false)}>{t("cancel")}</Button>
            <Button size="sm" onClick={submit} disabled={saving}>{saving ? t("loading") : t("create")}</Button>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}
