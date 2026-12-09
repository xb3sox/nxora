"use client";

import * as React from "react";
import { useResourceRefresh } from "@/lib/use-refresh-stream";
import { useNexora } from "@/lib/store";
import { makeT, localDigits, biText, placeLabel, placeListLabel, tagLabel, industryLabel, type Lang } from "@/lib/i18n";
import { api, type Person, type CompanyRow, type IntroRow } from "@/lib/api-client";
import { Stagger, StaggerItem } from "../motion-primitives";
import { DupesCard } from "./dupes-card";
import {
  VisibilityBadge, ErrorState, EmptyState, UserAvatar, KV, InlineSpinner, LoadingRows, LoadingCards,
  ViewHeader, Segmented, FormSection, PageContainer, StatusBadge, Eyebrow, hueFromString, relativeTime,
} from "../shared";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Switch } from "@/components/ui/switch";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription } from "@/components/ui/dialog";
import { Sheet, SheetContent, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import {
  AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription,
  AlertDialogFooter, AlertDialogHeader, AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { useToast } from "@/hooks/use-toast";
import { cn } from "@/lib/utils";
import {
  ArrowRight,
  Building2,
  ChevronRight,
  ListPlus,
  MapPin,
  Network as NetworkIcon,
  Pencil,
  Plus,
  Search,
  Trash2,
  UserPlus,
  Users as UsersIcon,
  X,
} from "lucide-react";

interface PathResult {
  via: { id: string; name: string; nameAr?: string | null; title?: string | null; titleAr?: string | null; company?: { name: string; nameAr?: string | null } | null };
  via2?: { id: string; name: string; nameAr?: string | null; title?: string | null; titleAr?: string | null; company?: { name: string; nameAr?: string | null } | null };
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

/** Introduction status (REQUESTED | MADE | ACCEPTED | DECLINED) renders through the
 *  shared StatusBadge — labels and tones live in the shared status dictionaries. */

/** Company monogram tone — deterministic brand hue from the name. */
const MONOGRAM_TONES = [
  "bg-primary/10 text-primary",
  "bg-emerald-600/10 text-emerald-700 dark:text-emerald-400",
  "bg-amber-500/10 text-amber-700 dark:text-amber-400",
  "bg-muted text-muted-foreground ring-1 ring-inset ring-border",
];

/* ---------- View-local bilingual strings ---------- */
const CONTACTS_COUNT: { en: string; ar: string } = { en: "contacts", ar: "جهة اتصال" };
const CLEAR_SEARCH_ARIA: { en: string; ar: string } = { en: "Clear search", ar: "مسح البحث" };
/** Search-scoped empty state (contacts exist but none match the query). */
const EMPTY_SEARCH_TITLE: { en: string; ar: string } = { en: "No contacts match your search", ar: "لا جهات اتصال تطابق بحثك" };
const EMPTY_SEARCH_SUB: { en: string; ar: string } = { en: "Try a different name, title, company or city.", ar: "جرّب اسمًا أو منصبًا أو شركة أو مدينة أخرى." };
const FORM_IDENTITY: { en: string; ar: string } = { en: "Identity", ar: "الهوية" };
const FORM_REACH: { en: string; ar: string } = { en: "Reach", ar: "التواصل" };
const FORM_DETAILS: { en: string; ar: string } = { en: "Details", ar: "التفاصيل" };
/** Tags-input helper — commas are the separator, chips preview live as you type. */
const TAGS_HINT: { en: string; ar: string } = { en: "Separate tags with commas", ar: "افصل الوسوم بفواصل" };
const TAGS_PLACEHOLDER: { en: string; ar: string } = { en: "logistics, key-account", ar: "لوجستيات، حساب رئيسي" };
/** Quiet legend for the 1–5 relationship-strength dots (1 = new · 5 = trusted). */
const STRENGTH_LEGEND: { en: string; ar: string } = {
  en: "Strength 1–5: 1 = new acquaintance · 5 = trusted",
  ar: "القوة ١–٥: ١ = معرفة جديدة · ٥ = علاقة موثوقة",
};

/* ---------- Edit + follow-up strings (view-local, bilingual) ---------- */
const EDIT_ACTION: { en: string; ar: string } = { en: "Edit", ar: "تعديل" };
const EDIT_CONTACT_TITLE: { en: string; ar: string } = { en: "Edit contact", ar: "تعديل جهة الاتصال" };
const CONTACT_UPDATED: { en: string; ar: string } = { en: "Contact updated", ar: "تم تحديث جهة الاتصال" };
const CREATE_FOLLOWUP: { en: string; ar: string } = { en: "Create follow-up", ar: "إنشاء متابعة" };
const FOLLOWUP_CREATED: { en: string; ar: string } = { en: "Follow-up created", ar: "تم إنشاء المتابعة" };

/** Dead-end guidance for another partner's contact with no visible path —
 *  keeps the "who can introduce us" promise actionable instead of a wall. */
function noPathHint(lang: "en" | "ar", ownerFirst: string, contactFirst: string): string {
  return lang === "ar"
    ? `لا يوجد مسار مسجّل بعد. اسأل ${ownerFirst} — فقد يعرف كيفية التواصل مع ${contactFirst}.`
    : `No recorded path yet. Ask ${ownerFirst} — they may know how to reach ${contactFirst}.`;
}

/** Follow-up task titles — authored EN + AR pair (base=EN, mirror=AR),
 *  both stored at creation so either interface language shows its own side. */
function followUpTitles(ownerEn: string, contactEn: string, ownerAr: string, contactAr: string): { title: string; titleAr: string } {
  return {
    title: `Ask ${ownerEn} to introduce ${contactEn}`,
    titleAr: `اطلب من ${ownerAr} تعريفك بـ${contactAr}`,
  };
}

interface ContactDetail {
  relationships: Array<{ id: string; kind: string; strength: number; note?: string | null; from: { id: string; name: string; nameAr?: string | null } | null; to: { id: string; name: string; nameAr?: string | null } | null }>;
  paths: PathResult[];
}

/* ---------- Helpers ---------- */

/** Tags are stored as a JSON string array — parse defensively for display only. */
function parseTags(raw: string | null | undefined): string[] {
  try {
    const parsed: unknown = JSON.parse(raw || "[]");
    return Array.isArray(parsed) ? parsed.filter((tg): tg is string => typeof tg === "string") : [];
  } catch {
    return [];
  }
}

/** People-card last-activity label — the semantic KIND matters as much as the
 *  age (register #12): "Captured 2d ago" says the person fed the pipeline,
 *  "Opportunity 5d ago" says a deal is moving, "Edited 3w ago" is honest
 *  fallback for a quiet record. AR mirrors the capturedLabel verb form. */
function lastActivityLabel(kind: string | null | undefined, at: string, lang: Lang): string {
  const r = relativeTime(at, lang);
  if (kind === "capture") return lang === "ar" ? `التُقطت ${r}` : `Captured ${r}`;
  if (kind === "opportunity") return lang === "ar" ? `فرصة ${r}` : `Opportunity ${r}`;
  return lang === "ar" ? `عُدّل ${r}` : `Edited ${r}`;
}

/** Logo-less company monogram tile — deterministic brand tone from the name. */
function CompanyMonogram({ name }: { name: string }) {
  const initials = name
    .split(" ")
    .map((p) => p[0])
    .filter(Boolean)
    .slice(0, 2)
    .join("")
    .toUpperCase();
  const tone = MONOGRAM_TONES[hueFromString(name) % MONOGRAM_TONES.length];
  return (
    <span
      aria-hidden
      className={`grid size-10 shrink-0 place-items-center rounded-xl text-[13px] font-semibold ring-1 ring-inset ${tone}`}
    >
      {initials}
    </span>
  );
}

export function NetworkView() {
  const { lang, user, focus, clearFocus } = useNexora();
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
  const [editOpen, setEditOpen] = React.useState(false);
  const [requesting, setRequesting] = React.useState(false);
  const [deleteOpen, setDeleteOpen] = React.useState(false);
  const [deleting, setDeleting] = React.useState(false);
  const [followUpBusy, setFollowUpBusy] = React.useState(false);
  /** Company card brought into view by a cross-view focus (global search, #18). */
  const [focusedCompany, setFocusedCompany] = React.useState<string | null>(null);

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

  // Refresh orchestrator (D34): contact/company changes land live.
  useResourceRefresh(["contacts"], load);

  React.useEffect(() => {
    // Initial fetch. `loading` starts true and `error` starts null, so the
    // synchronous flag flips inside `load` are no-ops on this mount-only run;
    // the call hops to a microtask so no setState runs in the effect body
    // (react-hooks v7 set-state-in-effect) — same tick, before paint.
    queueMicrotask(() => void load());
    const timer = setInterval(() => void load(), 120_000);
    return () => clearInterval(timer);
  }, [load]);

  // Cross-view focus: search can open THIS company — switch to the Companies
  // tab, then scroll its card into view and highlight it. Unknown ids are
  // consumed silently, as in Opportunities.
  React.useEffect(() => {
    if (!focus || focus.kind !== "company" || loading) return;
    clearFocus();
    const id = focus.id;
    if (!(companies ?? []).some((c) => c.id === id)) return;
    queueMicrotask(() => {
      setTab("companies");
      setFocusedCompany(id);
    });
  }, [focus, companies, loading, clearFocus]);

  React.useEffect(() => {
    if (!focusedCompany || tab !== "companies") return;
    const frame = requestAnimationFrame(() => {
      const card = document.getElementById(`company-${focusedCompany}`);
      card?.scrollIntoView({ block: "center", behavior: "smooth" });
      card?.focus({ preventScroll: true });
    });
    const timer = setTimeout(() => setFocusedCompany(null), 4000);
    return () => {
      cancelAnimationFrame(frame);
      clearTimeout(timer);
    };
  }, [focusedCompany, tab]);

  const openDetail = async (p: Person) => {
    setSelected(p);
    setDetail(null);
    setDetailLoading(true);
    try {
      const [d, paths] = await Promise.all([
        api<ContactDetail & { contact: Person }>(`/api/contacts/${p.id}`),
        api<{ paths: PathResult[] }>(`/api/relationships/paths?targetContactId=${p.id}`),
      ]);
      // The detail payload carries the fresh row (incl. company/owner) — merge
      // it over the list entry so the sheet never shows stale fields.
      setSelected({ ...p, ...d.contact });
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
      toast({ title: shared ? t("shared") : t("private"), description: biText(lang, p.name, p.nameAr) ?? p.name });
    } catch (e) {
      toast({ title: t("errorTitle"), description: e instanceof Error ? e.message : String(e), variant: "destructive" });
    }
  };

  const requestIntro = async (p: Person, viaId: string) => {
    setRequesting(true);
    try {
      await api("/api/introductions", {
        method: "POST",
        json: { targetContactId: p.id, viaContactId: viaId },
      });
      toast({ title: t("requestIntro"), description: `${biText(lang, p.name, p.nameAr) ?? p.name} — ${t("viaConnection")}` });
      const it = await api<{ introductions: IntroRow[] }>("/api/introductions");
      setIntros(it.introductions);
    } catch (e) {
      toast({ title: t("errorTitle"), description: e instanceof Error ? e.message : String(e), variant: "destructive" });
    } finally {
      setRequesting(false);
    }
  };

  /** Owner-only delete — relationships removed; opportunities/captures keep records. */
  const deleteSelected = async () => {
    if (!selected) return;
    setDeleting(true);
    try {
      await api(`/api/contacts/${selected.id}`, { method: "DELETE" });
      toast({ title: t("contactDeleted"), description: biText(lang, selected.name, selected.nameAr) ?? selected.name });
      setDeleteOpen(false);
      setSelected(null);
      load();
    } catch (e) {
      toast({ title: t("errorTitle"), description: e instanceof Error ? e.message : String(e), variant: "destructive" });
    } finally {
      setDeleting(false);
    }
  };

  /** Owner-only edit landed — re-open the sheet from the server row, refresh the list. */
  const handleEdited = (updated: Person) => {
    void openDetail(updated);
    load();
  };

  /** Dead-end rescue: ask the owning partner for an intro, tracked as a follow-up
   *  task linked to the contact (Task.relatedType CONTACT — schema-supported).
   *  Both language sides are authored up front (base EN + mirror AR) so the
   *  task renders in the partner's interface language, not the creator's. */
  const createFollowUp = async (p: Person) => {
    if (!p.owner) return;
    setFollowUpBusy(true);
    try {
      const ownerEn = biText("en", p.owner.name, p.owner.nameAr) ?? p.owner.name;
      const ownerAr = biText("ar", p.owner.name, p.owner.nameAr) ?? p.owner.name;
      const contactEn = biText("en", p.name, p.nameAr) ?? p.name;
      const contactAr = biText("ar", p.name, p.nameAr) ?? p.name;
      const { title, titleAr } = followUpTitles(ownerEn, contactEn, ownerAr, contactAr);
      await api("/api/tasks", {
        method: "POST",
        json: { title, titleAr, priority: "MEDIUM", relatedType: "CONTACT", relatedId: p.id },
      });
      toast({ title: FOLLOWUP_CREATED[lang], description: biText(lang, title, titleAr) ?? title });
      window.dispatchEvent(new Event("nexora:refresh"));
    } catch (e) {
      toast({ title: t("errorTitle"), description: e instanceof Error ? e.message : String(e), variant: "destructive" });
    } finally {
      setFollowUpBusy(false);
    }
  };

  const visibleContacts = (contacts ?? []).filter((c) => {
    if (!q.trim()) return true;
    // City matches in either language (bidirectional vocabulary) — typing
    // "Riyadh" in AR mode or "الرياض" in EN mode both find the record.
    const cityAlt = c.city ? placeLabel(c.city, lang === "en" ? "ar" : "en") : "";
    const hay = `${c.name} ${c.title ?? ""} ${c.company?.name ?? ""} ${c.city ?? ""} ${cityAlt}`.toLowerCase();
    return hay.includes(q.trim().toLowerCase());
  });

  return (
    <PageContainer>
      <ViewHeader
        title={t("network")}
        sub={t("networkSub")}
        action={
          <Button size="sm" className="press h-8 gap-1.5 text-[13px]" onClick={() => setDialogOpen(true)}>
            <Plus className="h-3.5 w-3.5" aria-hidden /> {t("addContact")}
          </Button>
        }
      />

      {/* Toolbar: tabs start, search fills the rest */}
      <div className="mt-4 flex flex-wrap items-center justify-between gap-3">
        <Segmented
          value={tab}
          onChange={setTab}
          ariaLabel={t("network")}
          options={[
            { value: "people", label: t("people"), icon: UsersIcon, count: contacts?.length || undefined },
            { value: "companies", label: t("companies"), icon: Building2, count: companies?.length || undefined },
          ]}
        />
        {tab === "people" && (
          <div className="relative min-w-[180px] flex-1">
            <Search className="pointer-events-none absolute start-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" aria-hidden />
            <Input
              value={q}
              onChange={(e) => setQ(e.target.value)}
              placeholder={t("search")}
              aria-label={t("search")}
              className="h-9 pe-8 ps-9 text-[13px] focus-visible:border-primary/45 focus-visible:ring-primary/20"
            />
            {q && (
              <button
                onClick={() => setQ("")}
                className="press absolute end-2 top-1/2 grid size-5 -translate-y-1/2 place-items-center rounded-full text-muted-foreground hover:bg-muted hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/50"
                aria-label={CLEAR_SEARCH_ARIA[lang]}
              >
                <X className="size-3" aria-hidden />
              </button>
            )}
          </div>
        )}
      </div>

      {error && <div className="mt-6"><ErrorState message={error} onRetry={load} retryLabel={t("retry")} /></div>}
      {loading && (
        <div className="mt-6">
          {tab === "people" ? (
            <LoadingCards className="grid grid-cols-1 gap-3 xl:grid-cols-2" count={6} />
          ) : (
            <LoadingCards className="grid gap-3 sm:grid-cols-2" count={4} />
          )}
        </div>
      )}

      {tab === "people" && !loading && !error && (
        <>
          <DupesCard lang={lang} contacts={contacts ?? []} onChanged={() => void load()} />
          {visibleContacts.length === 0 ? (
            <div className="mt-6">
              {(contacts?.length ?? 0) > 0 ? (
                <EmptyState
                  icon={Search}
                  title={EMPTY_SEARCH_TITLE[lang]}
                  sub={EMPTY_SEARCH_SUB[lang]}
                  action={
                    <Button size="sm" variant="outline" className="press" onClick={() => setQ("")}>
                      {CLEAR_SEARCH_ARIA[lang]}
                    </Button>
                  }
                />
              ) : (
                <EmptyState icon={UsersIcon} title={t("emptyTitle")} sub={t("networkEmptySub")}
                  action={<Button size="sm" variant="outline" className="press" onClick={() => setDialogOpen(true)}><Plus className="h-3.5 w-3.5" aria-hidden /> {t("addContact")}</Button>} />
              )}
            </div>
          ) : (
            <Stagger as="ul" className="mt-6 grid grid-cols-1 gap-3 xl:grid-cols-2">
              {visibleContacts.map((c) => {
                const mine = c.ownerId === user?.id;
                const tags = parseTags(c.tags);
                return (
                  <StaggerItem as="li" key={c.id} className="min-w-0">
                    <button
                      onClick={() => openDetail(c)}
                      aria-label={`${biText(lang, c.name, c.nameAr) ?? c.name}${c.title ? ` — ${biText(lang, c.title, c.titleAr) ?? c.title}` : ""}`}
                      className="group flex w-full items-center gap-3 rounded-xl border border-border bg-card elev-1 p-3.5 text-start transition-colors hover:bg-accent/50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/50"
                    >
                      <UserAvatar name={biText(lang, c.name, c.nameAr) ?? c.name} hue={c.owner?.hue ?? hueFromString(c.name)} size={40} />
                      <div className="min-w-0 flex-1">
                        <div className="flex items-baseline gap-2">
                          <p dir="auto" className="truncate text-sm font-medium tracking-tight">{biText(lang, c.name, c.nameAr) ?? ""}</p>
                          {!mine && c.owner && (
                            <span dir="auto" className="truncate text-[11px] text-muted-foreground">{" · "}{biText(lang, c.owner.name, c.owner.nameAr) ?? ""}</span>
                          )}
                        </div>
                        <p dir="auto" className="mt-0.5 truncate text-[12px] text-muted-foreground">{biText(lang, c.title, c.titleAr) ?? "—"}</p>
                        <div className="mt-1.5 flex flex-wrap items-center gap-1">
                          {c.company && (
                            <span dir="auto" className="inline-flex items-center rounded-full border border-primary/20 bg-primary/10 px-2 py-0.5 text-[11px] font-medium text-primary">
                              <Building2 className="me-1 size-2.5" aria-hidden />
                              {biText(lang, c.company.name, c.company.nameAr) ?? ""}
                            </span>
                          )}
                          {c.city && (
                            <span className="inline-flex items-center gap-1 text-[11px] text-muted-foreground">
                              <MapPin className="size-2.5" aria-hidden /> {placeLabel(c.city, lang)}
                            </span>
                          )}
                          {tags.slice(0, 2).map((tg) => (
                            <span key={tg} className="rounded-full border border-border bg-muted px-1.5 py-0.5 text-[11px] text-muted-foreground">
                              {tagLabel(tg, lang)}
                            </span>
                          ))}
                        </div>
                      </div>
                      <span className="flex shrink-0 items-center gap-1.5">
                        {/* Semantic last activity (register #12) — same recipe as
                            intro rows: muted, tnum, desktop-up (mobile keeps the
                            card a single compact touch row). */}
                        {c.lastActivityAt && (
                          <span className="tnum hidden shrink-0 text-[11px] text-muted-foreground sm:block">
                            {lastActivityLabel(c.lastActivityKind, c.lastActivityAt, lang)}
                          </span>
                        )}
                        <VisibilityBadge visibility={c.visibility} label={t(c.visibility === "PRIVATE" ? "private" : "shared")} />
                        <ChevronRight
                          className="size-3.5 shrink-0 text-muted-foreground/50 opacity-0 transition-opacity group-hover:opacity-100 group-focus-within:opacity-100 rtl:-scale-x-100"
                          aria-hidden
                        />
                      </span>
                    </button>
                  </StaggerItem>
                );
              })}
            </Stagger>
          )}

          {intros.length > 0 && (
            <div className="mt-6">
              <Eyebrow className="mb-2">{t("introRequests")}</Eyebrow>
              <Stagger as="ul" className="space-y-2">
                {intros.map((it) => (
                  <StaggerItem as="li" key={it.id}>
                    <div className="flex items-center gap-3 rounded-xl border border-border bg-card elev-1 p-3 transition-colors hover:bg-accent/50">
                      <span className="grid size-6 shrink-0 place-items-center rounded-full bg-primary/10 text-primary" aria-hidden>
                        <ArrowRight className="size-3 rtl:-scale-x-100" />
                      </span>
                      <p className="min-w-0 flex-1 truncate text-[13px]">
                        <span dir="auto" className="font-medium">{biText(lang, it.target?.name, it.target?.nameAr) ?? ""}</span> <span className="text-muted-foreground">{t("viaLabel")}</span>{" "}
                        <span dir="auto" className="font-medium">{biText(lang, it.via?.name, it.via?.nameAr) ?? ""}</span>
                      </p>
                      <span className="tnum hidden shrink-0 text-[11px] text-muted-foreground sm:block">
                        {relativeTime(it.createdAt, lang)}
                      </span>
                      <StatusBadge status={it.status} className="shrink-0" />
                    </div>
                  </StaggerItem>
                ))}
              </Stagger>
            </div>
          )}
        </>
      )}

      {tab === "companies" && !loading && !error && (
        <Stagger as="div" className="mt-6 grid gap-3 sm:grid-cols-2">
          {(companies ?? []).map((co) => (
            <StaggerItem key={co.id} className="h-full">
              <div
                id={`company-${co.id}`}
                tabIndex={-1}
                data-focused={focusedCompany === co.id ? "true" : undefined}
                className={cn(
                  "relative flex h-full flex-col rounded-xl border border-border bg-card elev-1 p-4",
                  // Outline, not ring: elev-1 owns box-shadow and would hide a ring.
                  focusedCompany === co.id ? "outline-2 outline-offset-2 outline-primary outline-solid" : "outline-none",
                )}
              >
                <div className="flex items-center gap-3">
                  <CompanyMonogram name={biText(lang, co.name, co.nameAr) ?? co.name} />
                  <div className="min-w-0">
                    <p dir="auto" className="truncate text-sm font-semibold tracking-tight">{biText(lang, co.name, co.nameAr) ?? ""}</p>
                    <p dir="auto" className="truncate text-[12px] text-muted-foreground">{co.industry ? industryLabel(co.industry, lang) : "—"}{co.location ? ` · ${placeListLabel(co.location, lang)}` : ""}</p>
                  </div>
                </div>
                {co.contacts.length > 0 && (
                  <div className="mt-3 flex flex-wrap items-center gap-x-2.5 gap-y-1.5">
                    {/* Overlapping avatar cluster — breadth at a glance */}
                    <span className="flex shrink-0 items-center -space-x-1.5 rtl:space-x-reverse">
                      {co.contacts.slice(0, 4).map((c) => (
                        <UserAvatar key={c.id} name={biText(lang, c.name, c.nameAr) ?? c.name} hue={hueFromString(c.name)} size={22} />
                      ))}
                    </span>
                    <p dir="auto" className="min-w-0 flex-1 truncate text-[12px] text-muted-foreground">
                      {co.contacts.slice(0, 2).map((c) => biText(lang, c.name, c.nameAr) ?? c.name).join(" · ")}
                      {co.contacts.length > 2 && (
                        <span className="tnum">{" · "}+{localDigits(lang, co.contacts.length - 2)} {t("moreContacts")}</span>
                      )}
                    </p>
                  </div>
                )}
                <div className="mt-auto pt-3">
                  <div className="hairline" />
                  <div className="mt-2.5 flex items-center gap-1.5">
                    <span className="tnum text-[11.5px] font-medium text-foreground/80">
                      {localDigits(lang, co.contacts.length)} {CONTACTS_COUNT[lang]}
                    </span>
                    <span className="ms-auto flex items-center gap-1.5">
                      <VisibilityBadge visibility={co.visibility} label={t(co.visibility === "PRIVATE" ? "private" : "shared")} />
                      {co.owner && <span dir="auto" className="text-[11px] text-muted-foreground">{" · "}{biText(lang, co.owner.name, co.owner.nameAr) ?? ""}</span>}
                    </span>
                  </div>
                </div>
              </div>
            </StaggerItem>
          ))}
          {(companies ?? []).length === 0 && (
            <div className="sm:col-span-2">
              <EmptyState icon={Building2} title={t("emptyTitle")} sub={t("companiesEmptySub")} />
            </div>
          )}
        </Stagger>
      )}

      {/* Contact detail */}
      <Sheet open={!!selected} onOpenChange={(open) => { if (!open) { setEditOpen(false); setSelected(null); } }}>
        <SheetContent className="w-full overflow-y-auto p-0 nexora-scroll sm:max-w-lg" side={lang === "ar" ? "left" : "right"}>
          {selected && (
            <div className="p-5">
              <SheetHeader className="space-y-3 p-0">
                <div className="flex items-center gap-3">
                  <UserAvatar name={biText(lang, selected.name, selected.nameAr) ?? selected.name} hue={selected.owner?.hue ?? hueFromString(selected.name)} size={42} />
                  <div className="min-w-0 flex-1">
                    <SheetTitle dir="auto" className="text-[17px] leading-snug tracking-tight">{biText(lang, selected.name, selected.nameAr) ?? ""}</SheetTitle>
                    <p dir="auto" className="mt-0.5 text-[13px] text-muted-foreground">{biText(lang, selected.title, selected.titleAr) ?? "—"}{selected.company ? ` · ${biText(lang, selected.company.name, selected.company.nameAr) ?? ""}` : ""}</p>
                  </div>
                  {selected.ownerId === user?.id && (
                    <span className="flex shrink-0 items-center gap-1.5">
                      <Button
                        size="sm"
                        variant="outline"
                        className="press h-8 shrink-0 gap-1.5 px-2.5 text-[12px]"
                        onClick={() => setEditOpen(true)}
                      >
                        <Pencil className="size-3" aria-hidden /> {EDIT_ACTION[lang]}
                      </Button>
                      <Button
                        size="sm"
                        variant="outline"
                        className="press h-8 shrink-0 gap-1.5 border-destructive/25 px-2.5 text-[12px] text-destructive hover:bg-destructive/10 hover:text-destructive"
                        onClick={() => setDeleteOpen(true)}
                      >
                        <Trash2 className="size-3" aria-hidden /> {t("deleteTitle")}
                      </Button>
                    </span>
                  )}
                </div>
              </SheetHeader>

              {selected.ownerId !== user?.id && selected.owner && (
                <p className="mt-3 text-[12px] text-muted-foreground">{t("owner")}: <span dir="auto">{biText(lang, selected.owner.name, selected.owner.nameAr) ?? ""}</span></p>
              )}

              <div className="mt-4 grid grid-cols-2 gap-x-4 gap-y-3">
                <KV label={t("email")}><span className="break-all">{selected.email ?? "—"}</span></KV>
                <KV label={t("phone")}><span className="tnum">{selected.phone ?? "—"}</span></KV>
                <KV label={t("city")}>{selected.city ? placeLabel(selected.city, lang) : "—"}</KV>
                <KV label={t("tags")}>
                  <div className="flex flex-wrap gap-1">
                    {parseTags(selected.tags).map((tg) => (
                      <Badge key={tg} variant="outline" className="text-[11px]">{tagLabel(tg, lang)}</Badge>
                    ))}
                    {parseTags(selected.tags).length === 0 && "—"}
                  </div>
                </KV>
              </div>

              {selected.notes !== undefined && selected.ownerId === user?.id && (
                <div className="mt-4">
                  <KV label={t("notes")}>
                    <p className="text-[13px] leading-relaxed text-foreground/90">{biText(lang, selected.notes, selected.notesAr) ?? "—"}</p>
                  </KV>
                </div>
              )}

              {selected.ownerId === user?.id && (
                <div className="mt-4 flex items-center justify-between rounded-xl border border-border p-3">
                  <div>
                    <p className="text-[13px] font-medium">{t("visibility")}</p>
                    <p className="text-[11.5px] text-muted-foreground">{selected.visibility === "SHARED" ? t("partnerSeesToo") : t("onlyYouSee")}</p>
                  </div>
                  <Switch checked={selected.visibility === "SHARED"} onCheckedChange={(v) => setVisibility(selected, v)} aria-label={t("visibility")} />
                </div>
              )}

              {/* Relationships */}
              <div className="mt-5">
                <Eyebrow className="mb-2">{t("relationships")}</Eyebrow>
                {detailLoading ? (
                  <LoadingRows rows={2} />
                ) : detail && detail.relationships.length > 0 ? (
                  <div className="space-y-1.5">
                    <p className="text-[11px] leading-relaxed text-muted-foreground">{STRENGTH_LEGEND[lang]}</p>
                    {detail.relationships.map((r) => {
                      const other = r.from?.id === selected.id ? r.to : r.from;
                      if (!other) return null;
                      return (
                        <div key={r.id} className="flex items-center gap-2.5 rounded-xl border border-border bg-card elev-1 px-3 py-2.5">
                          <UserAvatar name={biText(lang, other.name, other.nameAr) ?? other.name} size={22} />
                          <div className="min-w-0 flex-1">
                            <p dir="auto" className="truncate text-[13px] font-medium">{biText(lang, other.name, other.nameAr) ?? ""}</p>
                            <p className="text-[11px] text-muted-foreground">{RELATIONSHIP_KINDS[r.kind]?.[lang] ?? r.kind}</p>
                          </div>
                          <div className="flex gap-0.5" aria-label={`${t("strengthLabel")} ${localDigits(lang, r.strength)}/${localDigits(lang, 5)}`}>
                            {Array.from({ length: 5 }).map((_, i) => (
                              <span
                                key={i}
                                aria-hidden
                                className={`size-1.5 rounded-full ${
 i < r.strength
 ? r.strength >= 4
 ? "bg-emerald-600"
                                      : r.strength === 3
                                        ? "bg-primary"
                                        : "bg-amber-500"
                                    : "bg-border"
                                }`}
                              />
                            ))}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                ) : (
                  /* Dead-end rescue — only for another partner's contact with no visible path. */
                  <EmptyState
                    compact
                    icon={UsersIcon}
                    title={t("noRelationships")}
                    sub={
                      selected.ownerId !== user?.id && selected.owner && detail && detail.paths.length === 0
                        ? noPathHint(lang, (biText(lang, selected.owner.name, selected.owner.nameAr) ?? selected.owner.name).split(" ")[0], (biText(lang, selected.name, selected.nameAr) ?? selected.name).split(" ")[0])
                        : undefined
                    }
                    action={
                      selected.ownerId !== user?.id && selected.owner && detail && detail.paths.length === 0 ? (
                        <Button
                          size="sm"
                          variant="outline"
                          className="press h-8 gap-1.5 text-[12px]"
                          disabled={followUpBusy}
                          onClick={() => void createFollowUp(selected)}
                        >
                          {followUpBusy ? <InlineSpinner className="h-3.5 w-3.5" /> : <ListPlus className="h-3.5 w-3.5" aria-hidden />} {CREATE_FOLLOWUP[lang]}
                        </Button>
                      ) : undefined
                    }
                  />
                )}
              </div>

              {/* Relationship paths */}
              {detail && detail.paths.length > 0 && (
                <div className="mt-5">
                  <Eyebrow className="mb-2">{t("whoCanIntroduce")}</Eyebrow>
                  <div className="space-y-1.5">
                    {detail.paths.map((p, idx) => (
                      <div key={idx} className="flex items-center gap-2.5 rounded-xl border border-border bg-card elev-1 px-3 py-2.5">
                        <NetworkIcon className="size-3.5 shrink-0 text-emerald-700 dark:text-emerald-400" aria-hidden />
                        <div className="min-w-0 flex-1">
                          <p className="flex items-center gap-1 truncate text-[13px] font-medium">
                            <span dir="auto" className="truncate">{biText(lang, p.via.name, p.via.nameAr) ?? ""}</span>
                            {p.via2 && (
                              <>
                                <ArrowRight className="size-3 shrink-0 text-muted-foreground rtl:-scale-x-100" aria-hidden />
                                <span dir="auto" className="truncate text-muted-foreground">{biText(lang, p.via2.name, p.via2.nameAr) ?? ""}</span>
                              </>
                            )}
                          </p>
                          <p className="truncate text-[11px] text-muted-foreground">
                            {p.hops === 1 ? t("directConnection") : t("twoHops")}{p.note ? ` · ${p.note}` : ""}
                          </p>
                        </div>
                        <Button
                          variant="outline"
                          size="sm"
                          className="press h-8 shrink-0 gap-1 text-[11.5px]"
                          disabled={requesting}
                          onClick={() => requestIntro(selected, p.via.id)}
                        >
                          <UserPlus className="h-3 w-3" aria-hidden /> {t("requestIntro")}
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

      {/* Create — the create/edit form is one component (single field source). */}
      <ContactFormDialog open={dialogOpen} onOpenChange={setDialogOpen} onSaved={() => load()} />

      {/* Edit — same form, prefilled from the open contact (owner-only entry point). */}
      {selected && (
        <ContactFormDialog contact={selected} open={editOpen} onOpenChange={setEditOpen} onSaved={handleEdited} />
      )}

      {/* Delete confirm — destructive, explicit consequences, server messages surfaced. */}
      <AlertDialog open={deleteOpen} onOpenChange={setDeleteOpen}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle className="text-[15px] tracking-tight">{t("deleteContactTitle")}</AlertDialogTitle>
            <AlertDialogDescription className="text-[13px] leading-relaxed">{t("deleteContactBody")}</AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel className="press h-8 text-[13px]" disabled={deleting}>{t("cancel")}</AlertDialogCancel>
            <AlertDialogAction
              variant="destructive-solid"
              className="press h-8 text-[13px]"
              disabled={deleting}
              onClick={(e) => { e.preventDefault(); void deleteSelected(); }}
            >
              {deleting ? <InlineSpinner className="h-3.5 w-3.5" /> : <Trash2 className="h-3.5 w-3.5" aria-hidden />} {t("deleteTitle")}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </PageContainer>
  );
}

const EMPTY_CONTACT_FORM = { name: "", title: "", email: "", phone: "", city: "", companyId: "", notes: "", tags: "", visibility: "PRIVATE" };

/** Create/edit contact form — one implementation, one field set. Pass `contact`
 *  to edit (PATCH /api/contacts/[id], owner-only server-side); omit it to create. */
function ContactFormDialog({
  contact,
  open,
  onOpenChange,
  onSaved,
}: {
  /** Present → edit mode (prefilled from this row). */
  contact?: Person;
  open: boolean;
  onOpenChange: (v: boolean) => void;
  /** Receives the saved row (create → list reload; edit → sheet refresh). */
  onSaved: (contact: Person) => void;
}) {
  const { lang } = useNexora();
  const t = makeT(lang);
  const { toast } = useToast();
  const editing = !!contact;
  const [saving, setSaving] = React.useState(false);
  const [nameError, setNameError] = React.useState(false);
  const [form, setForm] = React.useState(EMPTY_CONTACT_FORM);
  const [companies, setCompanies] = React.useState<CompanyRow[]>([]);

  // Every open starts from a known state: edit prefill or blank. Applied
  // during render on (open, contact) transitions — react-hooks v7
  // set-state-in-effect — with the same semantics the effect had (fresh form
  // on every open, re-prefill if the row swaps while open).
  const [applied, setApplied] = React.useState<{ open: boolean; contact: Person | undefined } | null>(null);
  if (applied === null || applied.open !== open || applied.contact !== contact) {
    setApplied({ open, contact });
    if (open) {
      setNameError(false);
      // Edit mode prefills every create-form field from the current row.
      setForm(
        contact
          ? {
              name: contact.name,
              title: contact.title ?? "",
              email: contact.email ?? "",
              phone: contact.phone ?? "",
              city: contact.city ?? "",
              companyId: contact.companyId ?? "",
              notes: contact.notes ?? "",
              tags: parseTags(contact.tags).join(", "),
              visibility: contact.visibility,
            }
          : { ...EMPTY_CONTACT_FORM }
      );
    }
  }

  React.useEffect(() => {
    if (!open) return;
    api<{ companies: CompanyRow[] }>("/api/companies").then((d) => setCompanies(d.companies)).catch(() => {});
  }, [open, contact]);

  const set = (k: keyof typeof form) => (v: string) => setForm((f) => ({ ...f, [k]: v }));

  /* Live chip preview — the exact same comma split the submit path uses. */
  const tagPreview = form.tags.split(",").map((s) => s.trim()).filter(Boolean);

  const submit = async () => {
    if (!form.name.trim()) {
      setNameError(true);
      toast({ title: t("errorTitle"), description: t("nameRequired"), variant: "destructive" });
      return;
    }
    setSaving(true);
    const payload = { ...form, tags: form.tags ? form.tags.split(",").map((s) => s.trim()).filter(Boolean) : [] };
    try {
      const d = await (editing && contact
        ? api<{ contact: Person }>(`/api/contacts/${contact.id}`, { method: "PATCH", json: payload })
        : api<{ contact: Person }>("/api/contacts", { method: "POST", json: payload }));
      toast({ title: editing ? CONTACT_UPDATED[lang] : t("newContact"), description: form.name });
      onOpenChange(false);
      onSaved(d.contact);
    } catch (e) {
      toast({ title: t("errorTitle"), description: e instanceof Error ? e.message : String(e), variant: "destructive" });
    } finally {
      setSaving(false);
    }
  };

  const fieldGlow = "focus-visible:border-primary/45 focus-visible:ring-primary/20";

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[90vh] overflow-y-auto nexora-scroll sm:max-w-md">
        <DialogHeader>
          <DialogTitle className="text-[15px] tracking-tight">{editing ? EDIT_CONTACT_TITLE[lang] : t("addContact")}</DialogTitle>
          <DialogDescription className="text-[13px]">{t("nameOnlyHint")}</DialogDescription>
        </DialogHeader>
        <div className="space-y-5">
          <FormSection eyebrow={FORM_IDENTITY[lang]}>
            <div className="space-y-1.5">
              <Label htmlFor="cf-name" className="text-[13px]">{t("name")} *</Label>
              <Input
                id="cf-name"
                aria-required="true"
                value={form.name}
                onChange={(e) => { setNameError(false); set("name")(e.target.value); }}
                className={`h-9 text-[13px] ${fieldGlow}`}
                aria-invalid={nameError || undefined}
                aria-describedby={nameError ? "cf-name-error" : undefined}
                dir="auto"
              />
              {nameError && <p id="cf-name-error" className="text-[11.5px] text-destructive">{t("nameRequired")}</p>}
            </div>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div className="space-y-1.5">
                <Label htmlFor="cf-title" className="text-[13px]">{t("jobTitle")}</Label>
                <Input id="cf-title" value={form.title} onChange={(e) => set("title")(e.target.value)} className={`h-9 text-[13px] ${fieldGlow}`} dir="auto" />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="cf-company" className="text-[13px]">{t("company")}</Label>
                <Select value={form.companyId || "none"} onValueChange={(v) => set("companyId")(v === "none" ? "" : v)}>
                  <SelectTrigger id="cf-company" className="h-9 text-[13px]"><SelectValue /></SelectTrigger>
                  <SelectContent>
                    <SelectItem value="none">—</SelectItem>
                    {companies.map((c) => <SelectItem key={c.id} value={c.id}>{biText(lang, c.name, c.nameAr) ?? c.name}</SelectItem>)}
                  </SelectContent>
                </Select>
              </div>
            </div>
          </FormSection>

          <FormSection eyebrow={FORM_REACH[lang]}>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div className="space-y-1.5">
                <Label htmlFor="cf-email" className="text-[13px]">{t("email")}</Label>
                <Input id="cf-email" type="email" value={form.email} onChange={(e) => set("email")(e.target.value)} className={`h-9 text-[13px] ${fieldGlow}`} />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="cf-phone" className="text-[13px]">{t("phone")}</Label>
                <Input id="cf-phone" value={form.phone} onChange={(e) => set("phone")(e.target.value)} className={`h-9 tnum text-[13px] ${fieldGlow}`} />
              </div>
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="cf-city" className="text-[13px]">{t("city")}</Label>
              <Input id="cf-city" value={form.city} onChange={(e) => set("city")(e.target.value)} className={`h-9 text-[13px] ${fieldGlow}`} />
            </div>
          </FormSection>

          <FormSection eyebrow={FORM_DETAILS[lang]}>
            <div className="space-y-1.5">
              <Label htmlFor="cf-visibility" className="text-[13px]">{t("visibility")}</Label>
              <Select value={form.visibility} onValueChange={set("visibility")}>
                <SelectTrigger id="cf-visibility" className="h-9 text-[13px]"><SelectValue /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="PRIVATE">{t("private")}</SelectItem>
                  <SelectItem value="SHARED">{t("shared")}</SelectItem>
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="cf-tags" className="text-[13px]">{t("tags")}</Label>
              <Input id="cf-tags" value={form.tags} onChange={(e) => set("tags")(e.target.value)} className={`h-9 text-[13px] ${fieldGlow}`} placeholder={TAGS_PLACEHOLDER[lang]} aria-describedby="cf-tags-hint" />
              <p id="cf-tags-hint" className="text-[11px] text-muted-foreground">{TAGS_HINT[lang]}</p>
              {tagPreview.length > 0 && (
                <div className="flex flex-wrap gap-1">
                  {tagPreview.map((tg, i) => (
                    <span key={`${tg}-${i}`} dir="auto" className="rounded-full border border-border bg-muted px-1.5 py-0.5 text-[11px] text-muted-foreground">
                      {tg}
                    </span>
                  ))}
                </div>
              )}
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="cf-notes" className="text-[13px]">{t("notes")}</Label>
              <Textarea id="cf-notes" value={form.notes} onChange={(e) => set("notes")(e.target.value)} rows={2} className={`text-[13px] ${fieldGlow}`} />
            </div>
          </FormSection>

          <div className="flex justify-end gap-2 pt-1">
            <Button variant="ghost" size="sm" className="press" onClick={() => onOpenChange(false)}>{t("cancel")}</Button>
            <Button size="sm" className="press gap-1.5" onClick={submit} disabled={saving}>
              {saving ? <><InlineSpinner className="h-3.5 w-3.5" /> {t("loading")}</> : editing ? t("save") : t("create")}
            </Button>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}
