"use client";

import * as React from "react";
import { useNexora } from "@/lib/store";
import { makeT, biText } from "@/lib/i18n";
import { api, type Opportunity, type Person } from "@/lib/api-client";
import { BLANK_REQUEST, newRequestError, planNewRequest, suggestContacts, type NewRequestError, type NewRequestForm } from "@/lib/new-request";
import { InlineSpinner } from "./shared";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Sheet, SheetContent, SheetHeader, SheetTitle, SheetDescription } from "@/components/ui/sheet";
import { useToast } from "@/hooks/use-toast";
import { Check, User, UserPlus, Users } from "lucide-react";

/**
 * "New request" (D71) — one form that records what a contact wants: who asks
 * (an existing person, or a new name + phone), the few words an ad must
 * contain, and optionally a budget and a city. One save calls the existing
 * routes: POST /api/contacts for a new person, then POST /api/opportunities
 * for a SHARED BUYER opportunity linked to them (D72: both partners see it).
 * The full opportunity form stays where it was for everything else.
 */
export function NewRequestSheet({
  open,
  onOpenChange,
  onCreated,
}: {
  open: boolean;
  onOpenChange: (v: boolean) => void;
  /** Called with the stored opportunity after a successful save. */
  onCreated: (opportunity: Opportunity) => void;
}) {
  const { lang } = useNexora();
  const t = makeT(lang);
  const { toast } = useToast();
  const [form, setForm] = React.useState<NewRequestForm>(BLANK_REQUEST);
  const [contacts, setContacts] = React.useState<Person[]>([]);
  const [error, setError] = React.useState<NewRequestError | null>(null);
  const [saving, setSaving] = React.useState(false);

  // Every open starts blank — applied during render on the open transition
  // (react-hooks v7 set-state-in-effect), as the opportunity form does.
  const [wasOpen, setWasOpen] = React.useState(false);
  if (wasOpen !== open) {
    setWasOpen(open);
    if (open) {
      setForm(BLANK_REQUEST);
      setError(null);
    }
  }

  React.useEffect(() => {
    if (!open) return;
    // Suggestions are best-effort: without them a typed name is a new person.
    api<{ contacts: Person[] }>("/api/contacts").then((d) => setContacts(d.contacts)).catch(() => {});
  }, [open]);

  const set = (k: keyof NewRequestForm) => (v: string) => {
    setError(null);
    setForm((f) => ({ ...f, [k]: v }));
  };

  const picked = form.contactId ? contacts.find((c) => c.id === form.contactId) ?? null : null;
  const suggestions = picked ? [] : suggestContacts(contacts, form.name);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (saving) return;
    const problem = newRequestError(form);
    setError(problem);
    if (problem) return;
    setSaving(true);
    try {
      const plan = planNewRequest(form);
      let contactId = form.contactId;
      if (plan.contact) {
        const d = await api<{ contact: Person }>("/api/contacts", { method: "POST", json: plan.contact });
        contactId = d.contact.id;
        // Kept in the form: if the next call fails, a retry links this person
        // instead of creating them a second time.
        setContacts((list) => [d.contact, ...list]);
        setForm((f) => ({ ...f, contactId }));
      }
      const d = await api<{ opportunity: Opportunity }>("/api/opportunities", { method: "POST", json: { ...plan.opportunity, contactId } });
      toast({ title: t("requestSaved"), description: `${plan.opportunity.title} — ${t("requestSavedSub")}` });
      onOpenChange(false);
      onCreated(d.opportunity);
    } catch (err) {
      toast({ title: t("errorTitle"), description: err instanceof Error ? err.message : String(err), variant: "destructive" });
    } finally {
      setSaving(false);
    }
  };

  const field = "h-10 text-[14px] sm:h-9 sm:text-[13px] focus-visible:border-primary/45 focus-visible:ring-primary/20";

  return (
    <Sheet open={open} onOpenChange={(v) => { if (!saving) onOpenChange(v); }}>
      <SheetContent
        data-testid="new-request-sheet"
        className="w-full overflow-y-auto nexora-scroll sm:max-w-md"
        side={lang === "ar" ? "left" : "right"}
      >
        <SheetHeader>
          <SheetTitle className="text-[17px] tracking-tight">{t("newRequest")}</SheetTitle>
          <SheetDescription className="text-[13px] leading-relaxed">{t("newRequestSub")}</SheetDescription>
        </SheetHeader>
        <form onSubmit={submit} noValidate className="flex flex-1 flex-col gap-4 px-4 pb-4">
          {/* Who — an existing person in one tap, or a new name + phone. */}
          <div className="space-y-1.5">
            <Label htmlFor="request-name" className="text-[13px]">{t("requestWho")} *</Label>
            {picked ? (
              <div data-testid="request-picked" className="flex items-center gap-2 rounded-lg border border-border bg-muted/40 px-3 py-2">
                <Check className="size-4 shrink-0 text-emerald-600 dark:text-emerald-400" aria-hidden />
                <span className="min-w-0 flex-1">
                  <span dir="auto" className="block truncate text-[13.5px] font-medium">{biText(lang, picked.name, picked.nameAr) ?? picked.name}</span>
                  {picked.phone && <span dir="ltr" className="tnum block truncate text-[12px] text-muted-foreground">{picked.phone}</span>}
                </span>
                <Button type="button" variant="ghost" size="sm" className="press h-8 shrink-0 text-[12px]" onClick={() => setForm((f) => ({ ...f, contactId: "", name: "" }))}>
                  {t("requestChangePerson")}
                </Button>
              </div>
            ) : (
              <>
                <Input
                  id="request-name"
                  value={form.name}
                  onChange={(e) => set("name")(e.target.value)}
                  className={field}
                  autoComplete="off"
                  aria-invalid={error === "name" || undefined}
                  placeholder={t("requestWhoPlaceholder")}
                />
                {error === "name" && <p role="alert" className="text-[11.5px] text-destructive">{t("requestNameRequired")}</p>}
                {suggestions.length > 0 && (
                  <ul data-testid="request-suggestions" className="divide-y divide-border overflow-hidden rounded-lg border border-border">
                    {suggestions.map((c) => (
                      <li key={c.id}>
                        <button
                          type="button"
                          className="press flex min-h-11 w-full items-center gap-2 px-3 py-1.5 text-start hover:bg-muted/60 focus-visible:bg-muted/60 focus-visible:outline-none sm:min-h-9"
                          onClick={() => { setError(null); setForm((f) => ({ ...f, contactId: c.id })); }}
                        >
                          <User className="size-3.5 shrink-0 text-muted-foreground" aria-hidden />
                          <span dir="auto" className="min-w-0 flex-1 truncate text-[13px] font-medium">{biText(lang, c.name, c.nameAr) ?? c.name}</span>
                          {c.phone && <span dir="ltr" className="tnum shrink-0 text-[12px] text-muted-foreground">{c.phone}</span>}
                        </button>
                      </li>
                    ))}
                  </ul>
                )}
                {form.name.trim() !== "" && (
                  <p className="flex items-center gap-1.5 text-[11.5px] text-muted-foreground">
                    <UserPlus className="size-3.5 shrink-0" aria-hidden />
                    {t("requestNewPerson")}
                  </p>
                )}
              </>
            )}
          </div>

          {!picked && (
            <div className="space-y-1.5">
              <Label htmlFor="request-phone" className="text-[13px]">{t("phone")}</Label>
              <Input
                id="request-phone"
                type="tel"
                inputMode="tel"
                dir="ltr"
                value={form.phone}
                onChange={(e) => set("phone")(e.target.value)}
                className={`${field} tnum`}
                autoComplete="off"
                placeholder="05XXXXXXXX"
              />
              <p className="text-[11.5px] text-muted-foreground">{t("requestPhoneHint")}</p>
            </div>
          )}

          <div className="space-y-1.5">
            <Label htmlFor="request-want" className="text-[13px]">{t("requestWant")} *</Label>
            <Input
              id="request-want"
              dir="auto"
              value={form.want}
              onChange={(e) => set("want")(e.target.value)}
              className={field}
              autoComplete="off"
              aria-invalid={error === "want" || undefined}
              placeholder={t("requestWantPlaceholder")}
            />
            {error === "want"
              ? <p role="alert" className="text-[11.5px] text-destructive">{t("requestWantRequired")}</p>
              : <p className="text-[11.5px] leading-relaxed text-muted-foreground">{t("requestWantHint")}</p>}
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-1.5">
              <Label htmlFor="request-budget" className="text-[13px]">{t("requestBudget")}</Label>
              <Input
                id="request-budget"
                type="number"
                inputMode="decimal"
                min="0"
                dir="ltr"
                value={form.budget}
                onChange={(e) => set("budget")(e.target.value)}
                className={`${field} tnum`}
                aria-invalid={error === "budget" || undefined}
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="request-city" className="text-[13px]">{t("requestCity")}</Label>
              <Input
                id="request-city"
                dir="auto"
                value={form.city}
                onChange={(e) => set("city")(e.target.value)}
                className={field}
                autoComplete="off"
              />
            </div>
            {error === "budget" && <p role="alert" className="col-span-2 text-[11.5px] text-destructive">{t("requestBudgetInvalid")}</p>}
          </div>

          {/* D72: a request is SHARED — said plainly before the save. */}
          <p data-testid="request-shared-note" className="mt-auto flex items-center gap-1.5 text-[12px] text-muted-foreground">
            <Users className="size-3.5 shrink-0" aria-hidden />
            {t("requestSharedNote")}
          </p>

          <div className="flex gap-2 pt-1">
            <Button type="button" variant="ghost" className="press h-11 flex-1 text-[13px] sm:h-9" disabled={saving} onClick={() => onOpenChange(false)}>
              {t("cancel")}
            </Button>
            <Button type="submit" data-testid="request-save" className="press h-11 flex-[2] gap-1.5 text-[13px] sm:h-9" disabled={saving}>
              {saving ? <><InlineSpinner className="h-3.5 w-3.5" /> {t("loading")}</> : t("requestSave")}
            </Button>
          </div>
        </form>
      </SheetContent>
    </Sheet>
  );
}
