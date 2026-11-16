"use client";

import * as React from "react";
import { useNexora } from "@/lib/store";
import { makeT } from "@/lib/i18n";
import { api, type DealRow, type LedgerRow } from "@/lib/api-client";
import { StatusBadge, LoadingRows, ErrorState, EmptyState, SectionTitle, Money, UserAvatar } from "../shared";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription } from "@/components/ui/dialog";
import { Sheet, SheetContent, SheetHeader, SheetTitle, SheetDescription } from "@/components/ui/sheet";
import { Badge } from "@/components/ui/badge";
import { useToast } from "@/hooks/use-toast";
import { Lock, Plus, Handshake } from "lucide-react";

const ENTRY_TYPES = ["EXPECTED", "EARNED", "PAYMENT", "ADJUSTMENT", "NOTE"] as const;

/** Bilingual labels for the ledger entry-type enum (EXPECTED | EARNED | PAYMENT | ADJUSTMENT | NOTE | AGREEMENT). */
const LEDGER_LABELS: Record<string, { en: string; ar: string }> = {
  EXPECTED: { en: "Expected", ar: "متوقعة" },
  EARNED: { en: "Earned", ar: "مكتسبة" },
  PAYMENT: { en: "Payment", ar: "دفعة" },
  ADJUSTMENT: { en: "Adjustment", ar: "تسوية" },
  NOTE: { en: "Note", ar: "ملاحظة" },
  AGREEMENT: { en: "Agreement", ar: "اتفاق" },
};

export function DealRoomView() {
  const { lang, user } = useNexora();
  const t = makeT(lang);
  const { toast } = useToast();
  const [deals, setDeals] = React.useState<DealRow[] | null>(null);
  const [error, setError] = React.useState<string | null>(null);
  const [loading, setLoading] = React.useState(true);
  const [selected, setSelected] = React.useState<DealRow | null>(null);
  const [commission, setCommission] = React.useState<{ collectedCents: number; earnedPoolCents: number; outstandingCents: number; perUser: Array<{ userId: string; percent: number; basis: string; entitledCents: number; user: { name: string; hue: number } }> } | null>(null);
  const [dialogOpen, setDialogOpen] = React.useState(false);
  const [entryOpen, setEntryOpen] = React.useState(false);
  const [splitOpen, setSplitOpen] = React.useState(false);

  const load = React.useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const d = await api<{ deals: DealRow[] }>("/api/deals");
      setDeals(d.deals);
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

  const openDeal = async (deal: DealRow) => {
    setSelected(deal);
    try {
      const d = await api<{ deal: DealRow; commission: NonNullable<typeof commission> }>(`/api/deals/${deal.id}`);
      setSelected(d.deal);
      setCommission(d.commission);
    } catch {
      setCommission(null);
    }
  };

  return (
    <div className="p-4 md:p-6 max-w-[900px]">
      <SectionTitle
        title={t("dealRoom")}
        sub={t("immutableNote")}
        action={
          <Button size="sm" className="h-8 gap-1.5 text-[12.5px]" onClick={() => setDialogOpen(true)}>
            <Plus className="h-3.5 w-3.5" aria-hidden /> {t("newDeal")}
          </Button>
        }
      />

      <div className="mt-4">
        {error && <ErrorState message={error} onRetry={load} retryLabel={t("retry")} />}
        {loading && <LoadingRows rows={3} />}
        {!loading && !error && (deals ?? []).length === 0 && (
          <EmptyState
            icon={Handshake}
            title={t("emptyTitle")}
            sub={t("dealsEmpty")}
            action={<Button size="sm" variant="outline" onClick={() => setDialogOpen(true)}><Plus className="h-3.5 w-3.5" aria-hidden /> {t("newDeal")}</Button>}
          />
        )}
        {!loading && !error && (deals ?? []).length > 0 && (
          <div className="rounded-xl border border-border bg-card divide-y divide-border overflow-hidden max-h-[560px] overflow-y-auto nexora-scroll">
            {(deals ?? []).map((d) => (
              <button
                key={d.id}
                onClick={() => openDeal(d)}
                className="w-full text-start px-3.5 py-3 hover:bg-muted/50 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring/60"
              >
                <div className="flex items-center gap-2">
                  <Handshake className="h-4 w-4 text-primary shrink-0" aria-hidden />
                  <p className="text-[13.5px] font-medium flex-1 min-w-0 truncate">{d.title}</p>
                  <span className="text-[12.5px] font-medium font-tnum"><Money cents={d.valueCents} currency={d.currency} /></span>
                </div>
                <div className="flex items-center gap-2 mt-1.5 ps-6 flex-wrap">
                  {d.counterparty && <span className="text-[11.5px] text-muted-foreground truncate">{t("counterparty")}: {d.counterparty}</span>}
                  <span className="ms-auto flex items-center gap-1">
                    {d.participants.map((p) => (
                      <UserAvatar key={p.userId} name={p.user.name} hue={p.user.hue} size={20} />
                    ))}
                    <StatusBadge status={d.status} />
                  </span>
                </div>
              </button>
            ))}
          </div>
        )}
      </div>

      {/* Deal detail */}
      <Sheet open={!!selected} onOpenChange={(open) => !open && setSelected(null)}>
        <SheetContent className="w-full sm:max-w-xl overflow-y-auto nexora-scroll p-0" side={lang === "ar" ? "left" : "right"}>
          {selected && (
            <div className="p-5 space-y-5">
              <SheetHeader className="p-0 space-y-1">
                <SheetTitle className="text-[15.5px] leading-snug">{selected.title}</SheetTitle>
                <SheetDescription className="text-[12px]">
                  {selected.counterparty ?? "—"} · <Money cents={selected.valueCents} currency={selected.currency} />
                </SheetDescription>
              </SheetHeader>

              <div className="flex items-center gap-2">
                <StatusBadge status={selected.status} />
                {selected.owner && <span className="text-[12px] text-muted-foreground">{t("owner")}: {selected.owner.name}</span>}
              </div>

              {/* Commission summary */}
              {commission && (
                <div className="rounded-xl border border-border overflow-hidden">
                  <div className="grid grid-cols-3 divide-x divide-border rtl:divide-x-reverse border-b border-border">
                    <div className="p-3">
                      <p className="text-[11px] text-muted-foreground font-medium">{t("collected")}</p>
                      <p className="text-[14.5px] font-semibold font-tnum mt-0.5"><Money cents={commission.collectedCents} currency={selected.currency} /></p>
                    </div>
                    <div className="p-3">
                      <p className="text-[11px] text-muted-foreground font-medium">{t("earned")}</p>
                      <p className="text-[14.5px] font-semibold font-tnum mt-0.5"><Money cents={commission.earnedPoolCents} currency={selected.currency} /></p>
                    </div>
                    <div className="p-3">
                      <p className="text-[11px] text-muted-foreground font-medium">{t("outstanding")}</p>
                      <p className="text-[14.5px] font-semibold font-tnum mt-0.5 text-[#9a6212] dark:text-[#f0b45f]"><Money cents={commission.outstandingCents} currency={selected.currency} /></p>
                    </div>
                  </div>
                  {commission.perUser.length > 0 && (
                    <div className="p-3 space-y-1.5">
                      {commission.perUser.map((pu) => (
                        <div key={pu.userId} className="flex items-center gap-2 text-[12.5px]">
                          <UserAvatar name={pu.user.name} hue={pu.user.hue} size={20} />
                          <span className="flex-1 min-w-0 truncate">{pu.user.name} <span className="text-muted-foreground font-tnum">· {pu.percent}%</span></span>
                          <span className="font-tnum font-medium"><Money cents={pu.entitledCents} currency={selected.currency} /></span>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              )}

              <div className="flex gap-2 flex-wrap">
                <Button size="sm" className="h-8 text-[12px] gap-1.5" onClick={() => setEntryOpen(true)}>
                  <Plus className="h-3.5 w-3.5" aria-hidden /> {t("appendEntry")}
                </Button>
                {selected.ownerId === user?.id && (
                  <Button variant="outline" size="sm" className="h-8 text-[12px]" onClick={() => setSplitOpen(true)}>
                    {t("commissionAgreements")}
                  </Button>
                )}
              </div>

              {/* Ledger */}
              <div>
                <p className="text-[11.5px] uppercase tracking-wide text-muted-foreground font-medium mb-2 flex items-center gap-1.5">
                  <Lock className="h-3 w-3" aria-hidden /> {t("ledger")}
                </p>
                <div className="rounded-xl border border-border divide-y divide-border overflow-hidden">
                  {(selected.ledger ?? []).map((e) => (
                    <div key={e.id} className="flex items-start gap-2.5 px-3 py-2.5">
                      <Badge variant="outline" className="text-[10px] shrink-0 mt-0.5">{LEDGER_LABELS[e.type]?.[lang] ?? e.type}</Badge>
                      <div className="flex-1 min-w-0">
                        <p className="text-[12.5px] break-words">{e.note ?? LEDGER_LABELS[e.type]?.[lang] ?? e.type}</p>
                        <p className="text-[10.5px] text-muted-foreground font-tnum mt-0.5">
                          {new Date(e.createdAt).toLocaleString(lang === "ar" ? "ar-SA" : "en-US", { calendar: "gregory", dateStyle: "medium", timeStyle: "short" })}
                          {e.actor && ` · ${e.actor.name}`}
                        </p>
                      </div>
                      {e.type !== "AGREEMENT" && e.type !== "NOTE" && (
                        <span className="text-[12.5px] font-medium font-tnum shrink-0">
                          {e.type === "ADJUSTMENT" ? "-" : ""}<Money cents={e.amountCents} currency={e.currency} />
                        </span>
                      )}
                    </div>
                  ))}
                  {(selected.ledger ?? []).length === 0 && (
                    <p className="text-[12.5px] text-muted-foreground text-center py-4">{t("noEntries")}</p>
                  )}
                </div>
              </div>
            </div>
          )}
        </SheetContent>
      </Sheet>

      <NewDealDialog open={dialogOpen} onOpenChange={setDialogOpen} onCreated={load} />
      {selected && <LedgerEntryDialog open={entryOpen} onOpenChange={setEntryOpen} dealId={selected.id} currency={selected.currency} onDone={() => { openDeal(selected); load(); }} />}
      {selected && <SplitDialog open={splitOpen} onOpenChange={setSplitOpen} deal={selected} onDone={() => { openDeal(selected); load(); }} />}
    </div>
  );
}

function NewDealDialog({ open, onOpenChange, onCreated }: { open: boolean; onOpenChange: (v: boolean) => void; onCreated: () => void }) {
  const { lang } = useNexora();
  const t = makeT(lang);
  const { toast } = useToast();
  const [saving, setSaving] = React.useState(false);
  const [form, setForm] = React.useState({ title: "", counterparty: "", value: "", currency: "SAR" });

  const submit = async () => {
    if (!form.title.trim()) return;
    setSaving(true);
    try {
      await api("/api/deals", { method: "POST", json: { ...form, value: form.value || null } });
      toast({ title: t("newDeal"), description: form.title });
      onOpenChange(false);
      setForm({ title: "", counterparty: "", value: "", currency: "SAR" });
      onCreated();
    } catch (e) {
      toast({ title: t("errorTitle"), description: e instanceof Error ? e.message : String(e), variant: "destructive" });
    } finally {
      setSaving(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle className="text-[15px]">{t("newDeal")}</DialogTitle>
          <DialogDescription className="text-[12.5px]">{t("immutableNote")}</DialogDescription>
        </DialogHeader>
        <div className="space-y-3.5">
          <div className="space-y-1.5">
            <Label className="text-[12px]">{t("name")} *</Label>
            <Input value={form.title} onChange={(e) => setForm((f) => ({ ...f, title: e.target.value }))} className="h-9 text-[13px]" />
          </div>
          <div className="space-y-1.5">
            <Label className="text-[12px]">{t("counterparty")}</Label>
            <Input value={form.counterparty} onChange={(e) => setForm((f) => ({ ...f, counterparty: e.target.value }))} className="h-9 text-[13px]" />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-1.5">
              <Label className="text-[12px]">{t("dealValue")}</Label>
              <Input type="number" min="0" value={form.value} onChange={(e) => setForm((f) => ({ ...f, value: e.target.value }))} className="h-9 text-[13px] font-tnum" />
            </div>
            <div className="space-y-1.5">
              <Label className="text-[12px]">{t("currency")}</Label>
              <Select value={form.currency} onValueChange={(v) => setForm((f) => ({ ...f, currency: v }))}>
                <SelectTrigger className="h-9 text-[13px]"><SelectValue /></SelectTrigger>
                <SelectContent>{["SAR", "USD", "EUR", "AED"].map((c) => <SelectItem key={c} value={c}>{c}</SelectItem>)}</SelectContent>
              </Select>
            </div>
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

function LedgerEntryDialog({ open, onOpenChange, dealId, currency, onDone }: { open: boolean; onOpenChange: (v: boolean) => void; dealId: string; currency: string; onDone: () => void }) {
  const { lang } = useNexora();
  const t = makeT(lang);
  const { toast } = useToast();
  const [type, setType] = React.useState<string>("PAYMENT");
  const [amount, setAmount] = React.useState("");
  const [note, setNote] = React.useState("");
  const [saving, setSaving] = React.useState(false);

  const submit = async () => {
    setSaving(true);
    try {
      await api(`/api/deals/${dealId}/ledger`, { method: "POST", json: { type, amount: amount || undefined, note: note || undefined, currency } });
      toast({ title: t("appendEntry"), description: `${LEDGER_LABELS[type]?.[lang] ?? type} ${t("entryRecorded")}` });
      onOpenChange(false);
      setAmount("");
      setNote("");
      onDone();
    } catch (e) {
      toast({ title: t("errorTitle"), description: e instanceof Error ? e.message : String(e), variant: "destructive" });
    } finally {
      setSaving(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle className="text-[15px]">{t("appendEntry")}</DialogTitle>
          <DialogDescription className="text-[12.5px]">{t("immutableNote")}</DialogDescription>
        </DialogHeader>
        <div className="space-y-3.5">
          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-1.5">
              <Label className="text-[12px]">{t("entryType")}</Label>
              <Select value={type} onValueChange={setType}>
                <SelectTrigger className="h-9 text-[13px]"><SelectValue /></SelectTrigger>
                <SelectContent>{ENTRY_TYPES.map((ty) => <SelectItem key={ty} value={ty}>{LEDGER_LABELS[ty]?.[lang] ?? ty}</SelectItem>)}</SelectContent>
              </Select>
            </div>
            <div className="space-y-1.5">
              <Label className="text-[12px]">{t("amount")} ({currency})</Label>
              <Input type="number" min="0" value={amount} onChange={(e) => setAmount(e.target.value)} className="h-9 text-[13px] font-tnum" disabled={type === "NOTE"} />
            </div>
          </div>
          <div className="space-y-1.5">
            <Label className="text-[12px]">{t("note")}</Label>
            <Input value={note} onChange={(e) => setNote(e.target.value)} className="h-9 text-[13px]" placeholder={t("ledgerNotePlaceholder")} />
          </div>
          <div className="flex justify-end gap-2">
            <Button variant="ghost" size="sm" onClick={() => onOpenChange(false)}>{t("cancel")}</Button>
            <Button size="sm" onClick={submit} disabled={saving}>{saving ? t("loading") : t("save")}</Button>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}

function SplitDialog({ open, onOpenChange, deal, onDone }: { open: boolean; onOpenChange: (v: boolean) => void; deal: DealRow; onDone: () => void }) {
  const { lang } = useNexora();
  const t = makeT(lang);
  const { toast } = useToast();
  const [splits, setSplits] = React.useState<Array<{ userId: string; percent: number }>>(
    deal.participants.map((p) => ({ userId: p.userId, percent: deal.agreements.find((a) => a.userId === p.userId)?.percent ?? 0 }))
  );
  const [saving, setSaving] = React.useState(false);
  const total = splits.reduce((s, x) => s + Number(x.percent || 0), 0);

  const submit = async () => {
    setSaving(true);
    try {
      await api(`/api/deals/${deal.id}/ledger`, { method: "PUT", json: { splits } });
      toast({ title: t("commissionAgreements"), description: `${t("splitSaved")} (${total}%)` });
      onOpenChange(false);
      onDone();
    } catch (e) {
      toast({ title: t("errorTitle"), description: e instanceof Error ? e.message : String(e), variant: "destructive" });
    } finally {
      setSaving(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle className="text-[15px]">{t("commissionAgreements")}</DialogTitle>
          <DialogDescription className="text-[12.5px]">{t("splitNote")}</DialogDescription>
        </DialogHeader>
        <div className="space-y-3">
          {splits.map((s, i) => {
            const p = deal.participants.find((x) => x.userId === s.userId);
            return (
              <div key={s.userId} className="flex items-center gap-3">
                {p && <UserAvatar name={p.user.name} hue={p.user.hue} size={26} />}
                <span className="text-[13px] flex-1 min-w-0 truncate">{p?.user.name}</span>
                <Input
                  type="number"
                  min="0"
                  max="100"
                  value={String(s.percent)}
                  onChange={(e) => setSplits((prev) => prev.map((x, xi) => (xi === i ? { ...x, percent: Number(e.target.value) } : x)))}
                  className="h-9 w-24 text-[13px] font-tnum"
                />
                <span className="text-[12px] text-muted-foreground">%</span>
              </div>
            );
          })}
          <p className={`text-[12px] ${total > 100 ? "text-destructive" : "text-muted-foreground"}`}>
            {t("total")}: <span className="font-tnum font-medium">{total}%</span>
          </p>
          <div className="flex justify-end gap-2">
            <Button variant="ghost" size="sm" onClick={() => onOpenChange(false)}>{t("cancel")}</Button>
            <Button size="sm" onClick={submit} disabled={saving || total > 100}>{saving ? t("loading") : t("save")}</Button>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}
