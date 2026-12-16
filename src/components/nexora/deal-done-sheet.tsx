"use client";

import * as React from "react";
import { useNexora, type DealDraft } from "@/lib/store";
import { makeT, biText } from "@/lib/i18n";
import { api, type DealRow } from "@/lib/api-client";
import { currencyLabel } from "@/lib/money";
import { cn } from "@/lib/utils";
import {
  BLANK_DEAL_DONE, dealDoneError, planDealDone, runDealDone,
  type DealDoneError, type DealDoneForm, type DealDoneProgress, type DealDoneSplit, type DealDoneStep,
} from "@/lib/deal-done";
import { InlineSpinner, Money } from "./shared";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { Sheet, SheetContent, SheetHeader, SheetTitle, SheetDescription } from "@/components/ui/sheet";
import { useToast } from "@/hooks/use-toast";
import { Check, CircleDashed, X } from "lucide-react";

const STEP_LABEL = {
  deal: "dealDoneStepDeal",
  split: "dealDoneStepSplit",
  earned: "dealDoneStepEarned",
  payment: "dealDoneStepPayment",
  won: "dealDoneStepWon",
} as const satisfies Record<DealDoneStep, string>;

const STATE_LABEL = { done: "dealDoneStateDone", failed: "dealDoneStateFailed", pending: "dealDoneStatePending" } as const;

/**
 * "Deal done" (D72) — one short sheet over the EXISTING deal and ledger
 * routes: sale price, your fee, "fee received" and, when the deal has no
 * commission agreement, who gets the fee. One save makes the calls planned by
 * src/lib/deal-done.ts, in order: create the deal (if new), set the split (if
 * none), EARNED, PAYMENT (if received), status WON. It adds no ledger rule
 * and writes no PAYOUT.
 *
 * A step that fails stops the run. Nothing is retried — a ledger entry cannot
 * be undone — and the sheet lists what was recorded and what was not; the
 * rest is finished in the detailed deal view ("Details").
 *
 * Give `draft` for a deal that does not exist yet (an accepted match), or
 * `deal` for one that does.
 */
export function DealDoneSheet({
  open,
  onOpenChange,
  draft,
  deal,
  onSaved,
  onDetails,
}: {
  open: boolean;
  onOpenChange: (v: boolean) => void;
  draft: DealDraft | null;
  deal: DealRow | null;
  /** Every step succeeded. */
  onSaved: (dealId: string) => void;
  /** "Details": the detailed deal UI. The id is set once the deal exists. */
  onDetails: (dealId: string | null) => void;
}) {
  const { lang, user, partners } = useNexora();
  const t = makeT(lang);
  const { toast } = useToast();
  const [form, setForm] = React.useState<DealDoneForm>(BLANK_DEAL_DONE);
  const [error, setError] = React.useState<DealDoneError | null>(null);
  const [saving, setSaving] = React.useState(false);
  /** Set when a run stopped on a failed step: the form is replaced by the report. */
  const [stopped, setStopped] = React.useState<{ dealId: string | null; progress: DealDoneProgress[]; message: string } | null>(null);

  // Every open starts fresh — applied during render on the open transition
  // (react-hooks v7 set-state-in-effect), as the other forms do.
  const [wasOpen, setWasOpen] = React.useState(false);
  if (wasOpen !== open) {
    setWasOpen(open);
    if (open) {
      setForm({ ...BLANK_DEAL_DONE, price: deal ? "" : draft?.value ?? "" });
      setError(null);
      setStopped(null);
    }
  }

  const creating = !deal;
  const currency = deal?.currency ?? draft?.currency ?? "SAR";
  const hasAgreement = !!deal && deal.agreements.length > 0;
  const partnerId = partners.find((p) => p.id !== user?.id)?.id ?? null;
  const title = deal ? biText(lang, deal.title, deal.titleAr) ?? deal.title : biText(lang, draft?.title, draft?.titleAr) ?? draft?.title ?? "";
  const unit = currencyLabel(currency, lang);

  const set = <K extends keyof DealDoneForm>(k: K, v: DealDoneForm[K]) => {
    setError(null);
    setForm((f) => ({ ...f, [k]: v }));
  };

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (saving || stopped || !user || (!deal && !draft)) return;
    const problem = dealDoneError(form, creating);
    setError(problem);
    if (problem) return;
    setSaving(true);
    const calls = planDealDone({ form, draft: deal ? null : { ...draft, currency }, hasAgreement, userId: user.id, partnerId, currency });
    const out = await runDealDone(calls, deal?.id ?? null, (c) => api<unknown>(c.path, { method: c.method, json: c.json }));
    setSaving(false);
    if (out.ok && out.dealId) {
      toast({ title: t("dealDone"), description: `${title} — ${t("dealDoneSavedSub")}` });
      onOpenChange(false);
      onSaved(out.dealId);
    } else {
      setStopped({ dealId: out.dealId, progress: out.progress, message: out.error ?? "" });
    }
  };

  const field = "h-10 text-[14px] sm:h-9 sm:text-[13px] focus-visible:border-primary/45 focus-visible:ring-primary/20";
  const splitOption = (value: DealDoneSplit, label: string) => (
    <button
      type="button"
      role="radio"
      aria-checked={form.split === value}
      data-testid={value === "ME" ? "deal-done-split-me" : "deal-done-split-half"}
      className={cn(
        "press flex min-h-11 w-full items-center gap-2 rounded-lg border px-3 py-2 text-start text-[13px] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/50 sm:min-h-9",
        form.split === value ? "border-primary/50 bg-primary/5 font-medium" : "border-border hover:bg-muted/60",
      )}
      onClick={() => set("split", value)}
    >
      <span aria-hidden className={cn("flex size-4 shrink-0 items-center justify-center rounded-full border", form.split === value ? "border-primary" : "border-muted-foreground/50")}>
        {form.split === value && <span className="size-2 rounded-full bg-primary" />}
      </span>
      {label}
    </button>
  );

  return (
    <Sheet open={open} onOpenChange={(v) => { if (!saving) onOpenChange(v); }}>
      <SheetContent
        data-testid="deal-done-sheet"
        className="w-full overflow-y-auto nexora-scroll sm:max-w-md"
        side={lang === "ar" ? "left" : "right"}
      >
        <SheetHeader>
          <SheetTitle className="text-[17px] tracking-tight">{t("dealDone")}</SheetTitle>
          <SheetDescription className="text-[13px] leading-relaxed">
            <span dir="auto" className="block truncate font-medium text-foreground/80">{title}</span>
            {t("dealDoneSub")}
          </SheetDescription>
        </SheetHeader>

        {stopped ? (
          /* A step failed: what was recorded, what was not — and no retry. */
          <div data-testid="deal-done-stopped" className="flex flex-1 flex-col gap-4 px-4 pb-4">
            <div role="alert" className="rounded-lg border border-destructive/30 bg-destructive/5 p-3">
              <p className="text-[13.5px] font-semibold text-destructive">{t("dealDoneStopped")}</p>
              {stopped.message && <p dir="auto" className="mt-1 break-words text-[12.5px] text-foreground/80">{stopped.message}</p>}
            </div>
            <ul className="divide-y divide-border overflow-hidden rounded-lg border border-border">
              {stopped.progress.map((p) => (
                <li key={p.step} data-step={p.step} data-state={p.state} className="flex items-center gap-2 px-3 py-2 text-[13px]">
                  {p.state === "done" && <Check className="size-4 shrink-0 text-emerald-600 dark:text-emerald-400" aria-hidden />}
                  {p.state === "failed" && <X className="size-4 shrink-0 text-destructive" aria-hidden />}
                  {p.state === "pending" && <CircleDashed className="size-4 shrink-0 text-muted-foreground" aria-hidden />}
                  <span className="min-w-0 flex-1">{t(STEP_LABEL[p.step])}</span>
                  <span className={cn("shrink-0 text-[12px] font-medium", p.state === "failed" ? "text-destructive" : "text-muted-foreground")}>{t(STATE_LABEL[p.state])}</span>
                </li>
              ))}
            </ul>
            <p className="text-[12.5px] leading-relaxed text-muted-foreground">{t("dealDoneStoppedNote")}</p>
            <div className="mt-auto flex gap-2 pt-2">
              <Button type="button" variant="ghost" className="press h-11 flex-1 text-[13px] sm:h-9" onClick={() => onOpenChange(false)}>
                {t("close")}
              </Button>
              <Button
                type="button"
                data-testid="deal-done-open-details"
                className="press h-11 flex-[2] text-[13px] sm:h-9"
                onClick={() => { onOpenChange(false); onDetails(stopped.dealId); }}
              >
                {t("dealDoneDetails")}
              </Button>
            </div>
          </div>
        ) : (
          <form onSubmit={submit} noValidate className="flex flex-1 flex-col gap-4 px-4 pb-4">
            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <Label htmlFor="deal-done-price" className="text-[13px]">{t("dealDonePrice")} ({unit})</Label>
                {creating ? (
                  <Input
                    id="deal-done-price"
                    type="number"
                    inputMode="decimal"
                    min="0"
                    dir="ltr"
                    value={form.price}
                    onChange={(e) => set("price", e.target.value)}
                    className={`${field} tnum`}
                    aria-invalid={error === "price" || undefined}
                  />
                ) : (
                  /* An existing deal keeps its value: no route changes it. */
                  <p id="deal-done-price" className="tnum flex h-10 items-center text-[14px] font-medium sm:h-9 sm:text-[13px]">
                    <Money cents={deal.valueCents} currency={deal.currency} />
                  </p>
                )}
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="deal-done-fee" className="text-[13px]">{t("dealDoneFee")} ({unit}) *</Label>
                <Input
                  id="deal-done-fee"
                  type="number"
                  inputMode="decimal"
                  min="0"
                  dir="ltr"
                  value={form.fee}
                  onChange={(e) => set("fee", e.target.value)}
                  className={`${field} tnum`}
                  aria-invalid={error === "fee" || undefined}
                />
              </div>
              {error === "price" && <p role="alert" className="col-span-2 text-[11.5px] text-destructive">{t("dealDonePriceInvalid")}</p>}
              {error === "fee" && <p role="alert" className="col-span-2 text-[11.5px] text-destructive">{t("dealDoneFeeRequired")}</p>}
            </div>

            <div className="flex items-center justify-between gap-3 rounded-lg border border-border px-3 py-2.5">
              <div className="min-w-0">
                <Label htmlFor="deal-done-received" className="text-[13px]">{t("dealDoneReceived")}</Label>
                <p className="mt-0.5 text-[11.5px] text-muted-foreground">{t("dealDoneReceivedHint")}</p>
              </div>
              <Switch id="deal-done-received" data-testid="deal-done-received" checked={form.received} onCheckedChange={(v) => set("received", v)} />
            </div>

            {/* Asked only when the deal has no commission agreement yet. */}
            {!hasAgreement && (
              <div className="space-y-1.5">
                <p id="deal-done-who" className="text-[13px] font-medium">{t("dealDoneWho")}</p>
                <div role="radiogroup" aria-labelledby="deal-done-who" className="space-y-2">
                  {splitOption("ME", t("dealDoneMe"))}
                  {partnerId && splitOption("HALF", t("dealDoneHalf"))}
                </div>
              </div>
            )}

            <p className="mt-auto text-[12px] leading-relaxed text-muted-foreground">{t("dealDoneCannotUndo")}</p>

            <div className="flex gap-2 pt-1">
              <Button
                type="button"
                variant="ghost"
                data-testid="deal-done-details"
                className="press h-11 flex-1 text-[13px] sm:h-9"
                disabled={saving}
                onClick={() => { onOpenChange(false); onDetails(null); }}
              >
                {t("dealDoneDetails")}
              </Button>
              <Button type="submit" data-testid="deal-done-save" className="press h-11 flex-[2] gap-1.5 text-[13px] sm:h-9" disabled={saving}>
                {saving ? <><InlineSpinner className="h-3.5 w-3.5" /> {t("loading")}</> : <><Check className="h-3.5 w-3.5" aria-hidden /> {t("dealDone")}</>}
              </Button>
            </div>
          </form>
        )}
      </SheetContent>
    </Sheet>
  );
}
