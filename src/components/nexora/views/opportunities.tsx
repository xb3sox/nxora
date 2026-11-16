"use client";

import * as React from "react";
import { useNexora } from "@/lib/store";
import { makeT } from "@/lib/i18n";
import { api, type Opportunity, type EvidenceRow, type TaskRow, type Person } from "@/lib/api-client";
import { StatusBadge, PriorityBadge, VisibilityBadge, OriginBadge, LoadingRows, ErrorState, EmptyState, SectionTitle, Money, KV, UserAvatar, InlineSpinner, statusLabels, priorityLabels } from "../shared";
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
import { Plus, Search, Target, ShieldCheck } from "lucide-react";

const CATEGORIES = ["BUYER", "SELLER", "INVESTOR", "PARTNERSHIP", "INTERMEDIARY", "OTHER"] as const;
const STATUSES = ["OPEN", "MATCHED", "NEGOTIATION", "WON", "LOST", "ARCHIVED"] as const;
const PRIORITIES = ["LOW", "MEDIUM", "HIGH", "URGENT"] as const;

export function OpportunitiesView() {
  const { lang, user } = useNexora();
  const t = makeT(lang);
  const { toast } = useToast();
  const [opps, setOpps] = React.useState<Opportunity[] | null>(null);
  const [error, setError] = React.useState<string | null>(null);
  const [loading, setLoading] = React.useState(true);
  const [q, setQ] = React.useState("");
  const [statusF, setStatusF] = React.useState("ALL");
  const [catF, setCatF] = React.useState("ALL");
  const [selected, setSelected] = React.useState<Opportunity | null>(null);
  const [detail, setDetail] = React.useState<{ evidence: EvidenceRow[]; tasks: TaskRow[] } | null>(null);
  const [dialogOpen, setDialogOpen] = React.useState(false);

  const load = React.useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const d = await api<{ opportunities: Opportunity[] }>("/api/opportunities");
      setOpps(d.opportunities);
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

  const openDetail = async (o: Opportunity) => {
    setSelected(o);
    setDetail(null);
    try {
      const d = await api<{ evidence: EvidenceRow[]; tasks: TaskRow[] }>(`/api/opportunities/${o.id}`);
      setDetail({ evidence: d.evidence, tasks: d.tasks });
    } catch {
      /* detail loads best-effort */
    }
  };

  const share = async (o: Opportunity, shared: boolean) => {
    try {
      await api(`/api/opportunities/${o.id}/share`, { method: "POST", json: { visibility: shared ? "SHARED" : "PRIVATE" } });
      setOpps((prev) => prev?.map((x) => (x.id === o.id ? { ...x, visibility: shared ? "SHARED" : "PRIVATE" } : x)) ?? null);
      setSelected((s) => (s?.id === o.id ? { ...s, visibility: shared ? "SHARED" : "PRIVATE" } : s));
      toast({ title: shared ? t("shared") : t("private"), description: shared ? `${o.title} → ${t("partnerShort")}` : o.title });
    } catch (e) {
      toast({ title: t("errorTitle"), description: e instanceof Error ? e.message : String(e), variant: "destructive" });
    }
  };

  const visible = (opps ?? []).filter((o) => {
    if (statusF !== "ALL" && o.status !== statusF) return false;
    if (catF !== "ALL" && o.category !== catF) return false;
    if (q.trim()) {
      const hay = `${o.title} ${o.description ?? ""} ${o.location ?? ""}`.toLowerCase();
      if (!hay.includes(q.trim().toLowerCase())) return false;
    }
    return true;
  });

  return (
    <div className="p-4 md:p-6 max-w-[900px]">
      <SectionTitle
        title={t("opportunities")}
        sub={t("opportunitiesSub")}
        action={
          <Button size="sm" className="h-8 gap-1.5 text-[12.5px]" onClick={() => setDialogOpen(true)}>
            <Plus className="h-3.5 w-3.5" aria-hidden /> {t("newOpportunity")}
          </Button>
        }
      />

      <div className="mt-4 flex flex-wrap gap-2 items-center">
        <div className="relative flex-1 min-w-[180px]">
          <Search className="absolute start-2.5 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-muted-foreground" aria-hidden />
          <Input value={q} onChange={(e) => setQ(e.target.value)} placeholder={t("search")} aria-label={t("search")} className="h-9 ps-8 text-[13px]" />
        </div>
        <Select value={statusF} onValueChange={setStatusF}>
          <SelectTrigger className="h-9 w-[130px] text-[12.5px]" aria-label={t("status")}><SelectValue /></SelectTrigger>
          <SelectContent>
            <SelectItem value="ALL">{t("allStatuses")}</SelectItem>
            {STATUSES.map((s) => <SelectItem key={s} value={s}>{statusLabels[s]?.[lang] ?? s}</SelectItem>)}
          </SelectContent>
        </Select>
        <Select value={catF} onValueChange={setCatF}>
          <SelectTrigger className="h-9 w-[140px] text-[12.5px]" aria-label={t("category")}><SelectValue /></SelectTrigger>
          <SelectContent>
            <SelectItem value="ALL">{t("allCategories")}</SelectItem>
            {CATEGORIES.map((c) => <SelectItem key={c} value={c}>{t(c.toLowerCase() as never)}</SelectItem>)}
          </SelectContent>
        </Select>
      </div>

      <div className="mt-4">
        {error && <ErrorState message={error} onRetry={load} retryLabel={t("retry")} />}
        {loading && <LoadingRows rows={4} />}
        {!loading && !error && visible.length === 0 && (
          <EmptyState
            icon={Target}
            title={t("emptyTitle")}
            sub={t("emptyOpportunities")}
            action={<Button size="sm" variant="outline" onClick={() => setDialogOpen(true)}><Plus className="h-3.5 w-3.5" aria-hidden /> {t("newOpportunity")}</Button>}
          />
        )}
        {!loading && !error && visible.length > 0 && (
          <div className="rounded-xl border border-border bg-card divide-y divide-border overflow-hidden max-h-[560px] overflow-y-auto nexora-scroll">
            {visible.map((o) => (
              <button
                key={o.id}
                onClick={() => openDetail(o)}
                className="w-full text-start px-3.5 py-3 hover:bg-muted/50 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring/60"
              >
                <div className="flex items-center gap-2">
                  <Target className="h-4 w-4 text-primary shrink-0" aria-hidden />
                  <p className="text-[13.5px] font-medium flex-1 min-w-0 truncate">{o.title}</p>
                  {o.budgetCents != null && (
                    <span className="text-[12.5px] font-medium font-tnum hidden sm:block"><Money cents={o.budgetCents} currency={o.currency} /></span>
                  )}
                </div>
                <div className="flex items-center gap-2 mt-1.5 ps-6 flex-wrap">
                  <Badge variant="outline" className="text-[10.5px] text-muted-foreground">{t(o.category.toLowerCase() as never)}</Badge>
                  {o.location && <span className="text-[11.5px] text-muted-foreground">{o.location}</span>}
                  {o.contact && <span className="text-[11.5px] text-muted-foreground">· {o.contact.name}</span>}
                  <span className="ms-auto flex items-center gap-1.5">
                    <VisibilityBadge visibility={o.visibility} label={t(o.visibility === "PRIVATE" ? "private" : "shared")} />
                    <PriorityBadge priority={o.priority} />
                    <StatusBadge status={o.status} />
                  </span>
                </div>
              </button>
            ))}
          </div>
        )}
      </div>

      {/* Detail sheet */}
      <Sheet open={!!selected} onOpenChange={(open) => !open && setSelected(null)}>
        <SheetContent className="w-full sm:max-w-lg overflow-y-auto nexora-scroll p-0" side={lang === "ar" ? "left" : "right"}>
          {selected && (
            <div className="p-5 space-y-5">
              <SheetHeader className="p-0 space-y-1.5">
                <SheetTitle className="text-[15.5px] leading-snug">{selected.title}</SheetTitle>
                <div className="flex items-center gap-1.5 flex-wrap">
                  <Badge variant="outline" className="text-[10.5px] text-muted-foreground">{t(selected.category.toLowerCase() as never)}</Badge>
                  <PriorityBadge priority={selected.priority} />
                  <StatusBadge status={selected.status} />
                </div>
              </SheetHeader>

              {selected.owner && (
                <div className="flex items-center gap-2">
                  <UserAvatar name={selected.owner.name} hue={selected.owner.hue} size={24} />
                  <span className="text-[12px] text-muted-foreground">{t("owner")}: {selected.owner.name}</span>
                </div>
              )}

              <div className="grid grid-cols-2 gap-3">
                {selected.budgetCents != null && (
                  <KV label={t("budget")}><span className="font-tnum font-medium"><Money cents={selected.budgetCents} currency={selected.currency} /></span></KV>
                )}
                <KV label={t("location")}>{selected.location ?? "—"}</KV>
                <KV label={t("timeline")}>{selected.timeline ?? "—"}</KV>
                <KV label={t("source")}>{selected.source ?? "—"}</KV>
              </div>

              {selected.description && <KV label={t("description")}><p className="text-[13px] leading-relaxed text-foreground/90">{selected.description}</p></KV>}
              {selected.requirements && <KV label={t("requirements")}><p className="text-[13px] text-foreground/90">{selected.requirements}</p></KV>}
              {selected.offer && <KV label={t("offer")}><p className="text-[13px] text-foreground/90">{selected.offer}</p></KV>}

              {selected.ownerId === user?.id && (
                <div className="flex items-center justify-between rounded-lg border border-border p-3">
                  <div>
                    <p className="text-[13px] font-medium">{t("shareWithPartner")}</p>
                    <p className="text-[11.5px] text-muted-foreground">{selected.visibility === "SHARED" ? t("partnerSeesToo") : t("onlyYouSee")}</p>
                  </div>
                  <Switch
                    checked={selected.visibility === "SHARED"}
                    onCheckedChange={(v) => share(selected, v)}
                    aria-label={t("shareWithPartner")}
                  />
                </div>
              )}

              {!detail && (
                <p className="flex items-center gap-2 text-[12.5px] text-muted-foreground" role="status">
                  <InlineSpinner className="h-3.5 w-3.5" /> {t("loading")}
                </p>
              )}

              {detail && detail.evidence.length > 0 && (
                <div>
                  <p className="text-[11.5px] uppercase tracking-wide text-muted-foreground font-medium mb-2">{t("evidenceNotes")}</p>
                  <div className="space-y-2">
                    {detail.evidence.map((ev) => (
                      <div key={ev.id} className="rounded-lg border border-border p-2.5">
                        <div className="flex items-center gap-1.5 mb-1 flex-wrap">
                          <OriginBadge origin={ev.origin} label={ev.origin === "AI_EXTRACTED" ? t("aiExtracted") : t("userProvided")} />
                          <StatusBadge status={ev.status} />
                          {ev.confidence != null && <span className="text-[10.5px] text-muted-foreground font-tnum">{t("confidenceShort")} {ev.confidence}%</span>}
                        </div>
                        <p className="text-[12.5px] text-foreground/90 line-clamp-3">{ev.content.slice(0, 200)}</p>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {detail && detail.tasks.length > 0 && (
                <div>
                  <p className="text-[11.5px] uppercase tracking-wide text-muted-foreground font-medium mb-2">{t("followUps")}</p>
                  <div className="space-y-1.5">
                    {detail.tasks.map((tk) => (
                      <div key={tk.id} className="flex items-center gap-2 text-[12.5px] rounded-lg border border-border px-2.5 py-2">
                        <ShieldCheck className="h-3.5 w-3.5 text-muted-foreground shrink-0" aria-hidden />
                        <span className="flex-1 min-w-0 truncate">{tk.title}</span>
                        <StatusBadge status={tk.status} />
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>
          )}
        </SheetContent>
      </Sheet>

      <NewOpportunityDialog open={dialogOpen} onOpenChange={setDialogOpen} onCreated={() => { load(); }} />
    </div>
  );
}

function NewOpportunityDialog({ open, onOpenChange, onCreated }: { open: boolean; onOpenChange: (v: boolean) => void; onCreated: () => void }) {
  const { lang, user } = useNexora();
  const t = makeT(lang);
  const { toast } = useToast();
  const [saving, setSaving] = React.useState(false);
  const [form, setForm] = React.useState({
    title: "", category: "BUYER", description: "", requirements: "", offer: "",
    budget: "", currency: "SAR", location: "", timeline: "", priority: "MEDIUM",
    visibility: "PRIVATE", contactId: "",
  });
  const [contacts, setContacts] = React.useState<Person[]>([]);

  React.useEffect(() => {
    if (open) {
      api<{ contacts: Person[] }>("/api/contacts").then((d) => setContacts(d.contacts)).catch(() => {});
    }
  }, [open]);

  const set = (k: keyof typeof form) => (v: string) => setForm((f) => ({ ...f, [k]: v }));

  const submit = async () => {
    if (!form.title.trim()) {
      toast({ title: t("errorTitle"), description: t("titleRequired"), variant: "destructive" });
      return;
    }
    setSaving(true);
    try {
      await api("/api/opportunities", {
        method: "POST",
        json: { ...form, budget: form.budget || null, contactId: form.contactId || null },
      });
      toast({ title: t("newOpportunity"), description: form.title });
      onOpenChange(false);
      setForm((f) => ({ ...f, title: "", description: "", requirements: "", offer: "", budget: "" }));
      onCreated();
    } catch (e) {
      toast({ title: t("errorTitle"), description: e instanceof Error ? e.message : String(e), variant: "destructive" });
    } finally {
      setSaving(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-lg max-h-[90vh] overflow-y-auto nexora-scroll">
        <DialogHeader>
          <DialogTitle className="text-[15px]">{t("newOpportunity")}</DialogTitle>
          <DialogDescription className="text-[12.5px]">{t("captureNote")}</DialogDescription>
        </DialogHeader>
        <div className="space-y-3.5">
          <div className="space-y-1.5">
            <Label className="text-[12px]">{t("name")} *</Label>
            <Input value={form.title} onChange={(e) => set("title")(e.target.value)} className="h-9 text-[13px]" placeholder={t("oppTitlePlaceholder")} />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-1.5">
              <Label className="text-[12px]">{t("category")}</Label>
              <Select value={form.category} onValueChange={set("category")}>
                <SelectTrigger className="h-9 text-[13px]"><SelectValue /></SelectTrigger>
                <SelectContent>{CATEGORIES.map((c) => <SelectItem key={c} value={c}>{t(c.toLowerCase() as never)}</SelectItem>)}</SelectContent>
              </Select>
            </div>
            <div className="space-y-1.5">
              <Label className="text-[12px]">{t("priority")}</Label>
              <Select value={form.priority} onValueChange={set("priority")}>
                <SelectTrigger className="h-9 text-[13px]"><SelectValue /></SelectTrigger>
                <SelectContent>{PRIORITIES.map((p) => <SelectItem key={p} value={p}>{priorityLabels[p]?.[lang] ?? p}</SelectItem>)}</SelectContent>
              </Select>
            </div>
          </div>
          <div className="space-y-1.5">
            <Label className="text-[12px]">{t("description")}</Label>
            <Textarea value={form.description} onChange={(e) => set("description")(e.target.value)} rows={2} className="text-[13px]" />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-1.5">
              <Label className="text-[12px]">{t("requirements")}</Label>
              <Textarea value={form.requirements} onChange={(e) => set("requirements")(e.target.value)} rows={2} className="text-[13px]" placeholder={t("requirementsPlaceholder")} />
            </div>
            <div className="space-y-1.5">
              <Label className="text-[12px]">{t("offer")}</Label>
              <Textarea value={form.offer} onChange={(e) => set("offer")(e.target.value)} rows={2} className="text-[13px]" placeholder={t("offerPlaceholder")} />
            </div>
          </div>
          <div className="grid grid-cols-3 gap-3">
            <div className="space-y-1.5">
              <Label className="text-[12px]">{t("budget")}</Label>
              <Input type="number" min="0" value={form.budget} onChange={(e) => set("budget")(e.target.value)} className="h-9 text-[13px] font-tnum" aria-label={t("budget")} placeholder="0" />
            </div>
            <div className="space-y-1.5">
              <Label className="text-[12px]">{t("currency")}</Label>
              <Select value={form.currency} onValueChange={set("currency")}>
                <SelectTrigger className="h-9 text-[13px]"><SelectValue /></SelectTrigger>
                <SelectContent>{["SAR", "USD", "EUR", "AED", "KWD", "GBP"].map((c) => <SelectItem key={c} value={c}>{c}</SelectItem>)}</SelectContent>
              </Select>
            </div>
            <div className="space-y-1.5">
              <Label className="text-[12px]">{t("location")}</Label>
              <Input value={form.location} onChange={(e) => set("location")(e.target.value)} className="h-9 text-[13px]" aria-label={t("location")} placeholder="Riyadh" />
            </div>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-1.5">
              <Label className="text-[12px]">{t("timeline")}</Label>
              <Input value={form.timeline} onChange={(e) => set("timeline")(e.target.value)} className="h-9 text-[13px]" placeholder={t("timelinePlaceholder")} />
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
            <Label className="text-[12px]">{t("relatedPerson")}</Label>
            <Select value={form.contactId || "none"} onValueChange={(v) => set("contactId")(v === "none" ? "" : v)}>
              <SelectTrigger className="h-9 text-[13px]"><SelectValue /></SelectTrigger>
              <SelectContent>
                <SelectItem value="none">—</SelectItem>
                {contacts.map((c) => <SelectItem key={c.id} value={c.id}>{c.name}</SelectItem>)}
              </SelectContent>
            </Select>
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
