"use client";

import * as React from "react";
import { useNexora } from "@/lib/store";
import { makeT } from "@/lib/i18n";
import { api, type DealRow, type LedgerRow } from "@/lib/api-client";
import { formatMoney } from "@/lib/money";
import { cn } from "@/lib/utils";
import { SPRINGS, useMotionSafe } from "@/lib/motion";
import { motion } from "framer-motion";
import { StatusBadge, LoadingRows, ErrorState, EmptyState, SectionTitle, Money, UserAvatar } from "../shared";
import { CountUp, Stagger, StaggerItem } from "../motion-primitives";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription } from "@/components/ui/dialog";
import { Sheet, SheetContent, SheetHeader, SheetTitle, SheetDescription } from "@/components/ui/sheet";
import { Badge } from "@/components/ui/badge";
import { useToast } from "@/hooks/use-toast";
import { Plus, Handshake, Link2, Users, TrendingUp, ArrowUpRight } from "lucide-react";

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

/** Semantic chip tints for ledger entry types (agreement is teal — violet is reserved for AI surfaces). */
const LEDGER_TONES: Record<string, { chip: string; amount?: string }> = {
  EXPECTED: { chip: "bg-amber/10 text-amber-strong border-amber/25", amount: "text-amber-strong" },
  EARNED: { chip: "bg-teal/10 text-teal-strong border-teal/25", amount: "text-teal-strong" },
  PAYMENT: { chip: "bg-blue/10 text-blue dark:text-[#7d9dff] border-blue/25", amount: undefined },
  ADJUSTMENT: { chip: "bg-muted text-muted-foreground border-border" },
  NOTE: { chip: "bg-muted text-muted-foreground border-border" },
  AGREEMENT: { chip: "bg-teal/10 text-teal-strong border-teal/25" },
};

/* ---------------- local bilingual strings (view-scoped) ---------------- */

const L = {
  participants: { en: "Participants", ar: "المشاركون" },
  summary: { en: "Summary", ar: "الملخص" },
  ledger: { en: "Ledger", ar: "السجل" },
  agreementsShort: { en: "agreements", ar: "اتفاقات" },
  opportunityChip: { en: "Opportunity", ar: "الفرصة" },
  netPosted: { en: "Net posted", ar: "صافي المُقيَّد" },
  netPostedHint: {
    en: "Earned + payments − adjustments. Expected commissions are not included.",
    ar: "المكتسب + الدفعات − التسويات. لا تشمل العمولات المتوقعة.",
  },
  valueLabel: { en: "Deal value", ar: "قيمة الصفقة" },
  splitBasis: { en: "Basis", ar: "الأساس" },
} as const;

function lt(map: (typeof L)[keyof typeof L], lang: "en" | "ar"): string {
  return map[lang];
}

/** Deterministic avatar hue for names that carry no hue (ledger actors). */
function hueFor(name: string): number {
  let h = 0;
  for (let i = 0; i < name.length; i += 1) h = (h * 31 + name.charCodeAt(i)) >>> 0;
  return h % 360;
}

/* ---------------- hero money: tabular mono amount + spring CountUp ---------------- */

function HeroMoney({ cents, currency, className }: { cents: number; currency: string; className?: string }) {
  const { lang } = useNexora();
  const symbol = formatMoney(0, currency, "en").replace("0", "").trim() || currency;
  const fmt = React.useCallback(
    (n: number) =>
      n.toLocaleString(lang === "ar" ? "ar-SA" : "en-US", { minimumFractionDigits: 0, maximumFractionDigits: 2 }),
    [lang]
  );
  return (
    <span className={cn("tnum inline-flex items-baseline gap-1.5", className)}>
      <span className="text-[0.5em] font-semibold tracking-wide text-muted-foreground">{symbol}</span>
      <CountUp
        value={cents / 100}
        format={fmt}
        className="font-mono text-[1.6em] font-semibold leading-none tracking-tight"
      />
    </span>
  );
}

/* ---------------- ledger type chip ---------------- */

function LedgerTypeChip({ type, lang }: { type: LedgerRow["type"]; lang: "en" | "ar" }) {
  const tone = LEDGER_TONES[type] ?? { chip: "bg-muted text-muted-foreground border-border" };
  const label = LEDGER_LABELS[type]?.[lang] ?? type;
  return (
    <Badge variant="outline" className={cn("shrink-0 gap-1 text-[10.5px] font-medium", tone.chip)}>
      {type === "AGREEMENT" ? (
        <Handshake className="h-3 w-3" aria-hidden />
      ) : type === "EARNED" ? (
        <TrendingUp className="h-3 w-3" aria-hidden />
      ) : null}
      {label}
    </Badge>
  );
}

export function DealRoomView() {
  const { lang, user, setView } = useNexora();
  const t = makeT(lang);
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

  const dealList = deals ?? [];

  return (
    <div className="p-4 md:p-6 max-w-[900px]">
      <SectionTitle
        title={t("dealRoom")}
        sub={t("immutableNote")}
        action={
          <Button size="sm" className="press h-8 gap-1.5 text-[12.5px]" onClick={() => setDialogOpen(true)}>
            <Plus className="h-3.5 w-3.5" aria-hidden /> {t("newDeal")}
          </Button>
        }
      />

      <div className="mt-5">
        {error && <ErrorState message={error} onRetry={load} retryLabel={t("retry")} />}
        {loading && <LoadingRows rows={3} />}
        {!loading && !error && dealList.length === 0 && (
          <EmptyState
            icon={Handshake}
            title={t("emptyTitle")}
            sub={t("dealsEmpty")}
            action={<Button size="sm" variant="outline" className="press" onClick={() => setDialogOpen(true)}><Plus className="h-3.5 w-3.5" aria-hidden /> {t("newDeal")}</Button>}
          />
        )}
        {!loading && !error && dealList.length > 0 && (
          <Stagger as="div" className="grid gap-3 sm:grid-cols-2" step={0.06}>
            {dealList.map((d) => (
              <StaggerItem key={d.id} as="div">
                <div
                  role="button"
                  tabIndex={0}
                  onClick={() => openDeal(d)}
                  onKeyDown={(e) => {
                    if (e.key === "Enter" || e.key === " ") {
                      e.preventDefault();
                      openDeal(d);
                    }
                  }}
                  aria-label={`${d.title} — ${t("counterparty")}: ${d.counterparty ?? "—"}`}
                  className="surface-card surface-card-hover group flex w-full cursor-pointer flex-col rounded-xl bg-card p-4 text-start focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/60"
                >
                  {/* top row: title + status */}
                  <div className="flex items-start justify-between gap-2.5">
                    <div className="min-w-0">
                      <p className="tracking-display truncate text-[14px] font-semibold leading-snug">{d.title}</p>
                      {d.counterparty && (
                        <p className="mt-0.5 truncate text-[11.5px] text-muted-foreground">
                          {t("counterparty")}: {d.counterparty}
                        </p>
                      )}
                    </div>
                    <StatusBadge status={d.status} className="shrink-0" />
                  </div>

                  {/* hero value */}
                  <div className="mt-3 flex items-end justify-between gap-3">
                    <div className="min-w-0">
                      <p className="text-[10.5px] font-medium uppercase tracking-[0.12em] text-muted-foreground">{lt(L.valueLabel, lang)}</p>
                      <HeroMoney
                        cents={d.valueCents}
                        currency={d.currency}
                        className="mt-1 text-[20px] text-foreground"
                      />
                    </div>
                    {/* participants avatar stack */}
                    {d.participants.length > 0 && (
                      <div className="flex shrink-0 items-center -space-x-2" aria-label={`${lt(L.participants, lang)}: ${d.participants.map((p) => p.user.name).join(", ")}`}>
                        {d.participants.slice(0, 4).map((p) => (
                          <span key={p.userId} className="rounded-full ring-2 ring-card">
                            <UserAvatar name={p.user.name} hue={p.user.hue} size={24} />
                          </span>
                        ))}
                        {d.participants.length > 4 && (
                          <span className="tnum grid size-6 place-items-center rounded-full bg-muted text-[9.5px] font-semibold text-muted-foreground ring-2 ring-card">
                            +{d.participants.length - 4}
                          </span>
                        )}
                      </div>
                    )}
                  </div>

                  {/* link-back + agreement chips */}
                  {(d.opportunity || d.agreements.length > 0) && (
                    <div className="mt-3 flex flex-wrap items-center gap-1.5">
                      {d.opportunity && (
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            setView("opportunities");
                          }}
                          aria-label={`${lt(L.opportunityChip, lang)}: ${d.opportunity.title}`}
                          className="press inline-flex max-w-[220px] items-center gap-1 rounded-full border border-border bg-background/60 px-2 py-0.5 text-[10.5px] text-muted-foreground transition-colors hover:border-primary/30 hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/60"
                        >
                          <Link2 className="h-3 w-3 shrink-0 text-primary" aria-hidden />
                          <span className="truncate">{d.opportunity.title}</span>
                          <ArrowUpRight className="h-2.5 w-2.5 shrink-0 opacity-60" aria-hidden />
                        </button>
                      )}
                      {d.agreements.length > 0 && (
                        <span className="inline-flex items-center gap-1 rounded-full border border-teal/25 bg-teal/10 px-2 py-0.5 text-[10.5px] font-medium text-teal-strong">
                          <Handshake className="h-3 w-3" aria-hidden />
                          <span className="tnum">{d.agreements.length}</span>
                          {lt(L.agreementsShort, lang)}
                          <span className="tnum text-teal-strong/80">
                            · {d.agreements.slice(0, 3).map((a) => `${a.percent}%`).join(" / ")}
                            {d.agreements.length > 3 ? " …" : ""}
                          </span>
                        </span>
                      )}
                    </div>
                  )}
                </div>
              </StaggerItem>
            ))}
          </Stagger>
        )}
      </div>

      {/* Deal detail */}
      <Sheet open={!!selected} onOpenChange={(open) => !open && setSelected(null)}>
        <SheetContent className="w-full sm:max-w-xl overflow-y-auto nexora-scroll p-0" side={lang === "ar" ? "left" : "right"}>
          {selected && (
            <div className="space-y-6 p-5">
              <SheetHeader className="space-y-1 p-0">
                <SheetTitle className="tracking-display text-[16px] leading-snug">{selected.title}</SheetTitle>
                <SheetDescription className="tnum text-[12px]">
                  {selected.counterparty ?? "—"} · <Money cents={selected.valueCents} currency={selected.currency} />
                </SheetDescription>
              </SheetHeader>

              <div className="flex flex-wrap items-center gap-2">
                <StatusBadge status={selected.status} />
                {selected.owner && <span className="text-[12px] text-muted-foreground">{t("owner")}: {selected.owner.name}</span>}
              </div>

              {/* Summary */}
              {commission && (
                <section aria-label={lt(L.summary, lang)}>
                  <SectionTitle eyebrow={lt(L.summary, lang)} title={t("commissionSummary")} className="pb-2.5" />
                  <div className="surface-card mt-3 overflow-hidden rounded-xl bg-card">
                    <div className="grid grid-cols-3 divide-x divide-border rtl:divide-x-reverse">
                      <div className="p-3.5">
                        <p className="text-[11px] font-medium text-muted-foreground">{t("collected")}</p>
                        <p className="tnum mt-1 text-[15px] font-semibold"><Money cents={commission.collectedCents} currency={selected.currency} /></p>
                      </div>
                      <div className="p-3.5">
                        <p className="text-[11px] font-medium text-muted-foreground">{t("earned")}</p>
                        <p className="tnum mt-1 text-[15px] font-semibold"><Money cents={commission.earnedPoolCents} currency={selected.currency} /></p>
                      </div>
                      <div className="p-3.5">
                        <p className="text-[11px] font-medium text-muted-foreground">{t("outstanding")}</p>
                        <p className="tnum mt-1 text-[15px] font-semibold text-amber-strong"><Money cents={commission.outstandingCents} currency={selected.currency} /></p>
                      </div>
                    </div>
                    {commission.perUser.length > 0 && (
                      <div className="border-t border-border p-3.5">
                        <p className="mb-2 flex items-center gap-1.5 text-[10.5px] font-medium uppercase tracking-[0.12em] text-muted-foreground">
                          <Users className="h-3 w-3" aria-hidden /> {lt(L.participants, lang)}
                        </p>
                        <ul className="space-y-2">
                          {commission.perUser.map((pu) => (
                            <li key={pu.userId} className="flex items-center gap-2.5 text-[12.5px]">
                              <UserAvatar name={pu.user.name} hue={pu.user.hue} size={22} />
                              <span className="min-w-0 flex-1 truncate">{pu.user.name}</span>
                              <span className="tnum shrink-0 rounded-full bg-muted px-1.5 py-0.5 text-[10.5px] font-medium text-muted-foreground">{pu.percent}%</span>
                              <span className="tnum w-[92px] shrink-0 text-end font-medium"><Money cents={pu.entitledCents} currency={selected.currency} /></span>
                            </li>
                          ))}
                        </ul>
                      </div>
                    )}
                  </div>
                </section>
              )}

              {/* Actions */}
              <div className="flex flex-wrap gap-2">
                <Button size="sm" className="press h-8 gap-1.5 text-[12px]" onClick={() => setEntryOpen(true)}>
                  <Plus className="h-3.5 w-3.5" aria-hidden /> {t("appendEntry")}
                </Button>
                {selected.ownerId === user?.id && (
                  <Button variant="outline" size="sm" className="press h-8 text-[12px]" onClick={() => setSplitOpen(true)}>
                    <Handshake className="h-3.5 w-3.5" aria-hidden /> {t("commissionAgreements")}
                  </Button>
                )}
              </div>

              {/* Agreements */}
              {selected.agreements.length > 0 && (
                <section aria-label={t("commissionAgreements")}>
                  <SectionTitle eyebrow={t("commissionAgreements")} title={`${selected.agreements.length} ${lt(L.agreementsShort, lang)}`} className="pb-2.5" />
                  <ul className="mt-3 flex flex-wrap gap-1.5">
                    {selected.agreements.map((a) => (
                      <li
                        key={a.id}
                        className="inline-flex items-center gap-1.5 rounded-full border border-teal/25 bg-teal/[0.07] px-2.5 py-1 text-[11.5px] text-teal-strong"
                      >
                        <UserAvatar name={a.user.name} hue={a.user.hue} size={16} />
                        <span className="max-w-[140px] truncate">{a.user.name}</span>
                        <span className="tnum font-semibold">{a.percent}%</span>
                        <span className="text-teal-strong/70">· {a.basis}</span>
                      </li>
                    ))}
                  </ul>
                  <p className="mt-1.5 text-[10.5px] text-muted-foreground">{lt(L.splitBasis, lang)}: {selected.agreements[0]?.basis ?? "—"}</p>
                </section>
              )}

              {/* Ledger */}
              <section aria-label={t("ledger")}>
                <SectionTitle eyebrow={lt(L.ledger, lang)} title={t("ledger")} sub={t("immutableNote")} className="pb-2.5" />
                <div className="mt-3 overflow-hidden rounded-xl border border-border bg-card">
                  <ul className="divide-y divide-border">
                    {(selected.ledger ?? []).map((e) => {
                      const tone = LEDGER_TONES[e.type];
                      const hasAmount = e.type !== "AGREEMENT" && e.type !== "NOTE";
                      return (
                        <li key={e.id} className="flex items-start gap-3 px-3.5 py-3 transition-colors hover:bg-muted/40">
                          <LedgerTypeChip type={e.type} lang={lang} />
                          <div className="min-w-0 flex-1">
                            <p className="break-words text-[12.5px] leading-snug">{e.note ?? LEDGER_LABELS[e.type]?.[lang] ?? e.type}</p>
                            <p className="mt-1 flex items-center gap-1.5 text-[10.5px] text-muted-foreground">
                              {e.actor && (
                                <span className="shrink-0">
                                  <UserAvatar name={e.actor.name} hue={hueFor(e.actor.name)} size={15} />
                                </span>
                              )}
                              <time dateTime={e.createdAt} className="tnum truncate">
                                {new Date(e.createdAt).toLocaleString(lang === "ar" ? "ar-SA" : "en-US", { calendar: "gregory", dateStyle: "medium", timeStyle: "short" })}
                              </time>
                              {e.actor && <span className="truncate">· {e.actor.name}</span>}
                            </p>
                          </div>
                          {hasAmount && (
                            <span className={cn("tnum shrink-0 text-end text-[12.5px] font-semibold", tone?.amount)}>
                              {e.type === "ADJUSTMENT" ? "-" : ""}
                              <Money cents={e.amountCents} currency={e.currency} />
                            </span>
                          )}
                        </li>
                      );
                    })}
                  </ul>
                  {(selected.ledger ?? []).length === 0 && (
                    <p className="py-6 text-center text-[12.5px] text-muted-foreground">{t("noEntries")}</p>
                  )}
                  {(selected.ledger ?? []).length > 0 && (
                    <LedgerFooter ledger={selected.ledger} currency={selected.currency} lang={lang} />
                  )}
                </div>
              </section>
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

/** Running-total footer for the ledger: earned + payments − adjustments, deal currency only. */
function LedgerFooter({ ledger, currency, lang }: { ledger: LedgerRow[]; currency: string; lang: "en" | "ar" }) {
  const safe = useMotionSafe();
  const total = ledger
    .filter((e) => e.currency === currency && e.type !== "EXPECTED" && e.type !== "NOTE" && e.type !== "AGREEMENT")
    .reduce((sum, e) => sum + (e.type === "ADJUSTMENT" ? -e.amountCents : e.amountCents), 0);
  return (
    <div className="border-t border-border bg-muted/40 px-3.5 py-2.5">
      <div className="flex items-center justify-between gap-3">
        <span className="text-[11px] font-medium uppercase tracking-[0.12em] text-muted-foreground">{lt(L.netPosted, lang)}</span>
        <span className="tnum text-[13px] font-semibold">
          {safe ? (
            <motion.span
              key={total}
              initial={{ opacity: 0.4 }}
              animate={{ opacity: 1 }}
              transition={{ type: "spring", stiffness: SPRINGS.soft.stiffness, damping: SPRINGS.soft.damping }}
            >
              <Money cents={total} currency={currency} />
            </motion.span>
          ) : (
            <Money cents={total} currency={currency} />
          )}
        </span>
      </div>
      <p className="mt-0.5 text-[10px] leading-relaxed text-muted-foreground/80">{lt(L.netPostedHint, lang)}</p>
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
          <DialogTitle className="tracking-display text-[15px]">{t("newDeal")}</DialogTitle>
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
              <Input type="number" min="0" value={form.value} onChange={(e) => setForm((f) => ({ ...f, value: e.target.value }))} className="tnum h-9 text-[13px]" />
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
            <Button variant="ghost" size="sm" className="press" onClick={() => onOpenChange(false)}>{t("cancel")}</Button>
            <Button size="sm" className="press" onClick={submit} disabled={saving}>{saving ? t("loading") : t("create")}</Button>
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
          <DialogTitle className="tracking-display text-[15px]">{t("appendEntry")}</DialogTitle>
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
              <Input type="number" min="0" value={amount} onChange={(e) => setAmount(e.target.value)} className="tnum h-9 text-[13px]" disabled={type === "NOTE"} />
            </div>
          </div>
          <div className="space-y-1.5">
            <Label className="text-[12px]">{t("note")}</Label>
            <Input value={note} onChange={(e) => setNote(e.target.value)} className="h-9 text-[13px]" placeholder={t("ledgerNotePlaceholder")} />
          </div>
          <div className="flex justify-end gap-2">
            <Button variant="ghost" size="sm" className="press" onClick={() => onOpenChange(false)}>{t("cancel")}</Button>
            <Button size="sm" className="press" onClick={submit} disabled={saving}>{saving ? t("loading") : t("save")}</Button>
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
          <DialogTitle className="tracking-display text-[15px]">{t("commissionAgreements")}</DialogTitle>
          <DialogDescription className="text-[12.5px]">{t("splitNote")}</DialogDescription>
        </DialogHeader>
        <div className="space-y-3">
          {splits.map((s, i) => {
            const p = deal.participants.find((x) => x.userId === s.userId);
            return (
              <div key={s.userId} className="flex items-center gap-3">
                {p && <UserAvatar name={p.user.name} hue={p.user.hue} size={26} />}
                <span className="min-w-0 flex-1 truncate text-[13px]">{p?.user.name}</span>
                <Input
                  type="number"
                  min="0"
                  max="100"
                  value={String(s.percent)}
                  onChange={(e) => setSplits((prev) => prev.map((x, xi) => (xi === i ? { ...x, percent: Number(e.target.value) } : x)))}
                  className="tnum h-9 w-24 text-[13px]"
                />
                <span className="tnum text-[12px] text-muted-foreground">%</span>
              </div>
            );
          })}
          <p className={`tnum text-[12px] ${total > 100 ? "text-destructive" : "text-muted-foreground"}`}>
            {t("total")}: <span className="font-semibold">{total}%</span>
          </p>
          <div className="flex justify-end gap-2">
            <Button variant="ghost" size="sm" className="press" onClick={() => onOpenChange(false)}>{t("cancel")}</Button>
            <Button size="sm" className="press" onClick={submit} disabled={saving || total > 100}>{saving ? t("loading") : t("save")}</Button>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}
