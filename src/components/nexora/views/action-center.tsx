"use client";

import * as React from "react";
import { useResourceRefresh } from "@/lib/use-refresh-stream";
import { useNexora } from "@/lib/store";
import { makeT, localDigits, biText } from "@/lib/i18n";
import { api, type TaskRow, type Opportunity } from "@/lib/api-client";
import { cn } from "@/lib/utils";
import { DURATIONS_S, EASINGS, useMotionSafe } from "@/lib/motion";
import { motion } from "framer-motion";
import { PriorityBadge, LoadingRows, ErrorState, EmptyState, Segmented, ViewHeader, PageContainer, priorityLabels, relativeTime, InlineSpinner, Eyebrow, eyebrowClass, DueChip } from "../shared";
import { ProgressRing, CountUp, Stagger, StaggerItem } from "../motion-primitives";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription } from "@/components/ui/dialog";
import {
  AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription,
  AlertDialogFooter, AlertDialogHeader, AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { useToast } from "@/hooks/use-toast";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { Plus, ListChecks, CircleDashed, CheckCircle2, CheckSquare, Check, Link2, Pencil, Trash2, MoreHorizontal } from "lucide-react";

/* ---------------- local bilingual strings (view-scoped) ---------------- */

const L = {
  doneWord: { en: "done", ar: "منجزة" },
  tasksWord: { en: "tasks", ar: "مهام" },
  completedRatio: { en: "Completion", ar: "الإنجاز" },
  allCaughtUp: { en: "All caught up — nothing open.", ar: "لا مهام مفتوحة — كل شيء منجز." },
  filterLabel: { en: "Filter tasks", ar: "تصفية المهام" },
  rhythmLabel: { en: "Open tasks by due time", ar: "المهام المفتوحة حسب موعد الاستحقاق" },
  rhythmAria: {
    en: "Open tasks by due rhythm: overdue, due soon, scheduled, and no due date.",
    ar: "المهام المفتوحة حسب موعد الاستحقاق: متأخرة، تستحق قريبًا، مجدولة، وبلا موعد.",
  },
  editTask: { en: "Edit follow-up", ar: "تعديل المتابعة" },
  editTaskDesc: { en: "Update the title, due date, priority or linked opportunity.", ar: "حدّث العنوان أو تاريخ الاستحقاق أو الأولوية أو الفرصة المرتبطة." },
  saveChanges: { en: "Save changes", ar: "حفظ التغييرات" },
  taskUpdated: { en: "Follow-up updated", ar: "تم تحديث المتابعة" },
  taskDeleted: { en: "Follow-up deleted", ar: "تم حذف المتابعة" },
  deleteTask: { en: "Delete", ar: "حذف" },
  confirmDelete: { en: "Confirm delete", ar: "تأكيد الحذف" },
} as const;

function lt(map: (typeof L)[keyof typeof L], lang: "en" | "ar"): string {
  return map[lang];
}

/** Localized percent — Arabic-Indic digits with the Arabic percent sign (deal-room pattern). */
function pct(lang: "en" | "ar", n: number): string {
  return `${localDigits(lang, n)}${lang === "ar" ? "٪" : "%"}`;
}

/** Bilingual labels for related-entity types (TaskRow.relatedType). */
const RELATED_LABELS: Record<string, { en: string; ar: string }> = {
  CONTACT: { en: "Contact", ar: "جهة اتصال" },
  COMPANY: { en: "Company", ar: "شركة" },
  OPPORTUNITY: { en: "Opportunity", ar: "فرصة" },
  DEAL: { en: "Deal", ar: "صفقة" },
  INBOX: { en: "Inbox", ar: "صندوق الوارد" },
};

/* ---------------- custom checkbox with check-morph micro-animation ---------------- */

function TaskCheckbox({ checked, onToggle, label }: { checked: boolean; onToggle: () => void; label: string }) {
  const safe = useMotionSafe();
  return (
    <button
      type="button"
      role="checkbox"
      aria-checked={checked}
      aria-label={label}
      onClick={onToggle}
      className={cn(
        "press relative grid size-[18px] shrink-0 place-items-center rounded-[5px] border transition-colors duration-200 after:absolute after:-inset-2.5 after:content-[\"\"] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/50",
        checked
          ? "border-emerald-600 bg-emerald-600 text-white"
          : "border-border bg-background hover:border-muted-foreground/60"
      )}
    >
      {/* one-shot settle ripple on completion */}
      {checked && safe && (
        <motion.span
          aria-hidden
          className="absolute inset-0 rounded-[5px] ring-2 ring-emerald-600"
          initial={{ opacity: 0.55, scale: 1 }}
          animate={{ opacity: 0, scale: 1.9 }}
          transition={{ duration: DURATIONS_S.slow, ease: EASINGS.exit }}
        />
      )}
      {checked &&
        (safe ? (
          <motion.span
            initial={{ scale: 0.4, opacity: 0 }}
            animate={{ scale: 1, opacity: 1 }}
            transition={{ duration: DURATIONS_S.fast, ease: EASINGS.standard }}
          >
            <Check className="h-3 w-3" strokeWidth={3.25} aria-hidden />
          </motion.span>
        ) : (
          <Check className="h-3 w-3" strokeWidth={3.25} aria-hidden />
        ))}
    </button>
  );
}

export function ActionCenterView() {
  const { lang } = useNexora();
  const t = makeT(lang);
  const safe = useMotionSafe();
  const { toast } = useToast();
  const [tasks, setTasks] = React.useState<TaskRow[] | null>(null);
  const [error, setError] = React.useState<string | null>(null);
  const [loading, setLoading] = React.useState(true);
  const [filter, setFilter] = React.useState<"ALL" | "OPEN" | "DONE">("ALL");
  const [dialogOpen, setDialogOpen] = React.useState(false);
  const [editing, setEditing] = React.useState<TaskRow | null>(null);
  const [title, setTitle] = React.useState("");
  const [dueAt, setDueAt] = React.useState("");
  const [priority, setPriority] = React.useState("MEDIUM");
  /** Optional entity link — the opportunity selector (Task.relatedType/relatedId). */
  const [relatedId, setRelatedId] = React.useState("");
  const [opportunities, setOpportunities] = React.useState<Opportunity[]>([]);
  const [saving, setSaving] = React.useState(false);

  const load = React.useCallback(async (silent = false) => {
    // `silent` refreshes without skeletons — used on window focus so returning
    // to the tab never blanks the list the user was reading.
    if (!silent) setLoading(true);
    setError(null);
    try {
      const d = await api<{ tasks: TaskRow[] }>("/api/tasks");
      setTasks(d.tasks);
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      if (!silent) setLoading(false);
    }
  }, []);

  // The selector lists the user's opportunities every time the form opens —
  // in an effect because the toolbar button opens the dialog without
  // routing through Radix's onOpenChange.
  // Refresh orchestrator (D34): task flips (either partner) land live.
  useResourceRefresh(["tasks", "notifications"], () => void load(true));

  React.useEffect(() => {
    if (!dialogOpen) return;
    api<{ opportunities: Opportunity[] }>("/api/opportunities").then((d) => setOpportunities(d.opportunities)).catch(() => {});
  }, [dialogOpen]);

  React.useEffect(() => {
    // Initial fetch. `loading` starts true and `error` starts null, so the
    // synchronous flag flips inside `load` are no-ops on this mount-only run;
    // the call hops to a microtask so no setState runs in the effect body
    // (react-hooks v7 set-state-in-effect) — same tick, before paint.
    queueMicrotask(() => void load());
    // Refetch on window focus — silent, so returning to the tab never flashes
    // skeletons. Idle polling stays the shell's job, not the view's.
    const onFocus = () => load(true);
    window.addEventListener("focus", onFocus);
    return () => {
      window.removeEventListener("focus", onFocus);
    };
  }, [load]);

  const toggle = async (task: TaskRow) => {
    const next = task.status === "OPEN" ? "DONE" : "OPEN";
    setTasks((prev) => prev?.map((tk) => (tk.id === task.id ? { ...tk, status: next } : tk)) ?? null);
    try {
      await api(`/api/tasks/${task.id}`, { method: "PATCH", json: { status: next } });
    } catch (e) {
      toast({ title: t("errorTitle"), description: e instanceof Error ? e.message : String(e), variant: "destructive" });
      load();
    }
  };

  const create = async () => {
    if (!title.trim()) return;
    setSaving(true);
    try {
      await api("/api/tasks", {
        method: "POST",
        json: {
          title: title.trim(),
          dueAt: dueAt || undefined,
          priority,
          ...(relatedId ? { relatedType: "OPPORTUNITY", relatedId } : {}),
        },
      });
      toast({ title: t("newTask"), description: title });
      setDialogOpen(false);
      setTitle("");
      setDueAt("");
      setPriority("MEDIUM");
      setRelatedId("");
      load();
    } catch (e) {
      toast({ title: t("errorTitle"), description: e instanceof Error ? e.message : String(e), variant: "destructive" });
    } finally {
      setSaving(false);
    }
  };

  /* ---------------- edit + delete (owner/assignee) ---------------- */

  const openEdit = (tk: TaskRow) => {
    setEditing(tk);
    setTitle(tk.title);
    setPriority(tk.priority);
    setDueAt(tk.dueAt ? tk.dueAt.slice(0, 10) : "");
    setRelatedId(tk.relatedType === "OPPORTUNITY" ? tk.relatedId ?? "" : "");
    setDialogOpen(true);
  };

  const saveEdit = async () => {
    if (!editing || !title.trim()) return;
    setSaving(true);
    try {
      await api(`/api/tasks/${editing.id}`, {
        method: "PATCH",
        json: {
          title: title.trim(),
          priority,
          dueAt: dueAt || null,
          // Always send the link so clearing it in the editor persists too.
          relatedType: relatedId ? "OPPORTUNITY" : null,
          relatedId: relatedId || null,
        },
      });
      toast({ title: lt(L.taskUpdated, lang), description: title });
      setDialogOpen(false);
      setEditing(null);
      setTitle("");
      setDueAt("");
      setPriority("MEDIUM");
      setRelatedId("");
      load();
    } catch (e) {
      toast({ title: t("errorTitle"), description: e instanceof Error ? e.message : String(e), variant: "destructive" });
    } finally {
      setSaving(false);
    }
  };

  const removeTask = async (tk: TaskRow) => {
    // Optimistic removal — restored by load() on failure.
    setTasks((prev) => prev?.filter((x) => x.id !== tk.id) ?? null);
    try {
      await api(`/api/tasks/${tk.id}`, { method: "DELETE" });
      toast({ title: lt(L.taskDeleted, lang), description: biText(lang, tk.title, tk.titleAr) ?? tk.title });
      load();
    } catch (e) {
      toast({ title: t("errorTitle"), description: e instanceof Error ? e.message : String(e), variant: "destructive" });
      load();
    }
  };

  const now = Date.now();
  const all = tasks ?? [];
  const doneAll = all.filter((tk) => tk.status === "DONE").length;
  const ratio = all.length > 0 ? Math.round((doneAll / all.length) * 100) : 0;

  const visible = all.filter((tk) => filter === "ALL" || tk.status === filter);
  const open = visible.filter((tk) => tk.status === "OPEN");
  // The list groups and the summary above share ONE bucket rule: "Due soon"
  // is <=3 days out (the threshold DueChip uses), anything further is
  // "Scheduled" - so a heading's count always equals its summary count.
  const SOON_MS = 3 * 24 * 3600_000;
  const overdue = open.filter((tk) => tk.dueAt && new Date(tk.dueAt).getTime() < now);
  const dueSoon = open.filter((tk) => {
    if (!tk.dueAt) return false;
    const due = new Date(tk.dueAt).getTime();
    return due >= now && due - now <= SOON_MS;
  });
  const scheduled = open.filter((tk) => tk.dueAt && new Date(tk.dueAt).getTime() - now > SOON_MS);
  const later = open.filter((tk) => !tk.dueAt);
  const done = visible.filter((tk) => tk.status === "DONE");

  // Due-time rhythm across ALL open tasks (independent of the filter).
  const openAll = all.filter((tk) => tk.status === "OPEN");
  const overdueAll = openAll.filter((tk) => tk.dueAt && new Date(tk.dueAt).getTime() < now);
  const dueSoonAll = openAll.filter((tk) => {
    if (!tk.dueAt) return false;
    const due = new Date(tk.dueAt).getTime();
    return due >= now && due - now <= SOON_MS;
  });
  const scheduledAll = openAll.filter((tk) => {
    if (!tk.dueAt) return false;
    return new Date(tk.dueAt).getTime() - now > SOON_MS;
  });
  const laterAll = openAll.filter((tk) => !tk.dueAt);
  const rhythmSegments = [
    { label: t("overdue"), count: overdueAll.length, className: "bg-destructive/70" },
    { label: t("dueSoon"), count: dueSoonAll.length, className: "bg-amber-500/70" },
    { label: t("scheduled"), count: scheduledAll.length, className: "bg-primary/45" },
    { label: t("noDueDate"), count: laterAll.length, className: "bg-muted-foreground/40" },
  ].filter((s) => s.count > 0);

  return (
    <PageContainer>
      <ViewHeader
        title={t("actionCenter")}
        action={
          <Button size="sm" className="press h-8 shrink-0 gap-1.5 text-[13px]" onClick={() => setDialogOpen(true)}>
            <Plus className="h-3.5 w-3.5" aria-hidden /> {t("newTask")}
          </Button>
        }
      />

      {/* Completion ratio + due-time rhythm — computed from the loaded task list only */}
      {!loading && !error && all.length > 0 && (
        <div className="mt-6 rounded-xl border border-border bg-card elev-1 p-4">
          <div className="flex items-center gap-4">
            <ProgressRing
              value={ratio}
              size={42}
              strokeWidth={4}
              color={overdueAll.length > 0 ? "var(--match-medium)" : "var(--match-strong)"}
              label={`${localDigits(lang, doneAll)} ${lang === "ar" ? "من" : "of"} ${localDigits(lang, all.length)} — ${pct(lang, ratio)}`}
            >
              <CountUp value={ratio} format={(n) => pct(lang, Math.round(n))} className="text-[11px] font-semibold" />
            </ProgressRing>
            <div className="min-w-0">
              <Eyebrow>{lt(L.completedRatio, lang)}</Eyebrow>
              <p className="tnum mt-0.5 text-[14.5px] font-semibold">
                {localDigits(lang, doneAll)} {lang === "ar" ? "من" : "of"} {localDigits(lang, all.length)} {lt(L.tasksWord, lang)} {lt(L.doneWord, lang)}
              </p>
              {openAll.length === 0 && <p className="mt-0.5 text-[11px] text-emerald-700 dark:text-emerald-400">{lt(L.allCaughtUp, lang)}</p>}
            </div>
          </div>

          {openAll.length > 0 && (
            <div className="mt-3.5 border-t border-border pt-3">
              <Eyebrow className="mb-1.5">{lt(L.rhythmLabel, lang)}</Eyebrow>
              <div
                className="h-1.5 w-full overflow-hidden rounded-full bg-muted"
                role="img"
                aria-label={`${lt(L.rhythmAria, lang)} — ${rhythmSegments.map((s) => `${s.label}: ${localDigits(lang, s.count)}`).join(" · ")}`}
              >
                <div className="flex h-full">
                  {rhythmSegments.map((s, i) => {
                    const width = `${(s.count / openAll.length) * 100}%`;
                    const segTitle = `${s.label}: ${localDigits(lang, s.count)}`;
                    if (!safe) {
                      return <span key={i} aria-hidden title={segTitle} className={cn("h-full", s.className)} style={{ width }} />;
                    }
                    return (
                      <span key={i} aria-hidden title={segTitle} className="h-full overflow-hidden" style={{ width }}>
                        {/* draw-in via scaleX only — origin follows the reading direction */}
                        <motion.span
                          className={cn("block h-full", s.className)}
                          style={{ transformOrigin: lang === "ar" ? "right" : "left" }}
                          initial={{ scaleX: 0 }}
                          whileInView={{ scaleX: 1 }}
                          viewport={{ once: true }}
                          transition={{ duration: DURATIONS_S.slow, delay: i * 0.09, ease: EASINGS.entrance }}
                        />
                      </span>
                    );
                  })}
                </div>
              </div>
              <div className="mt-2 flex flex-wrap items-center gap-x-4 gap-y-1">
                {[
                  { dot: "bg-destructive/70", label: t("overdue"), count: overdueAll.length },
                  { dot: "bg-amber-500/70", label: t("dueSoon"), count: dueSoonAll.length },
                  { dot: "bg-primary/45", label: t("scheduled"), count: scheduledAll.length },
                  { dot: "bg-muted-foreground/40", label: t("noDueDate"), count: laterAll.length },
                ].filter((s) => s.count > 0).map((s) => (
                  <span key={s.label} className="flex items-center gap-1.5 text-[11px] text-muted-foreground">
                    <span aria-hidden className={cn("size-1.5 rounded-full", s.dot)} />
                    {s.label}
                    {/* Zero counts stay visible for legend stability, but step
                        down in weight — they are absence, not information. */}
                    <span
                      className={cn(
                        "tnum",
                        s.count === 0 ? "font-normal text-muted-foreground" : "font-semibold text-foreground/70"
                      )}
                    >
                      {localDigits(lang, s.count)}
                    </span>
                  </span>
                ))}
              </div>
            </div>
          )}
        </div>
      )}

      <div className="mt-6 flex flex-wrap items-center justify-between gap-3">
        <Segmented
          value={filter}
          onChange={(v) => setFilter(v)}
          ariaLabel={lt(L.filterLabel, lang)}
          options={[
            { value: "ALL", label: t("all"), icon: ListChecks, count: all.length || undefined },
            { value: "OPEN", label: t("openStatus"), icon: CircleDashed, count: openAll.length || undefined },
            { value: "DONE", label: t("doneStatus"), icon: CheckCircle2, count: doneAll || undefined },
          ]}
        />
      </div>

      <div className="mt-6 space-y-6">
        {error && <ErrorState message={error} onRetry={load} retryLabel={t("retry")} title={t("errorTitle")} />}
        {loading && <LoadingRows rows={5} />}

        {!loading && !error && (
          <>
            {/* Every heading carries its count; they equal the summary's.
                Empty buckets render nothing (TaskGroup returns null). */}
            <TaskGroup title={t("overdue")} tone="destructive" tasks={overdue} onToggle={toggle} onEdit={openEdit} onDelete={removeTask} />
            <TaskGroup title={t("dueSoon")} tone="warn" tasks={dueSoon} onToggle={toggle} onEdit={openEdit} onDelete={removeTask} />
            <TaskGroup title={t("scheduled")} tasks={scheduled} onToggle={toggle} onEdit={openEdit} onDelete={removeTask} />
            <TaskGroup title={t("noDueDate")} tasks={later} onToggle={toggle} onEdit={openEdit} onDelete={removeTask} />
            {filter !== "OPEN" && <TaskGroup title={t("completed")} tasks={done} onToggle={toggle} onEdit={openEdit} onDelete={removeTask} muted />}
            {visible.length === 0 && (
              <EmptyState
                icon={CheckSquare}
                title={t("emptyTitle")}
                sub={t("actionsEmpty")}
                action={<Button size="sm" variant="outline" className="press" onClick={() => setDialogOpen(true)}><Plus className="h-3.5 w-3.5" aria-hidden /> {t("newTask")}</Button>}
              />
            )}
          </>
        )}
      </div>

      <Dialog open={dialogOpen} onOpenChange={(open) => {
        setDialogOpen(open);
        if (!open) {
          setEditing(null);
          setTitle("");
          setDueAt("");
          setPriority("MEDIUM");
          setRelatedId("");
        }
      }}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle className="tracking-tight text-[15px]">{editing ? lt(L.editTask, lang) : t("newTask")}</DialogTitle>
            <DialogDescription className="text-[13px]">{editing ? lt(L.editTaskDesc, lang) : t("newTaskDesc")}</DialogDescription>
          </DialogHeader>
          <div className="space-y-3.5">
            <div className="space-y-1.5">
              <Label className="text-[13px]">{t("name")}</Label>
              <Input value={title} onChange={(e) => setTitle(e.target.value)} className="h-9 text-[13px]" placeholder={t("taskTitlePlaceholder")} aria-label={t("name")} dir="auto" />
            </div>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div className="space-y-1.5">
                <Label className="text-[13px]">{t("due")}</Label>
                <Input type="date" value={dueAt} onChange={(e) => setDueAt(e.target.value)} className="tnum h-9 text-[13px]" aria-label={t("due")} />
              </div>
              <div className="space-y-1.5">
                <Label className="text-[13px]">{t("priority")}</Label>
                <Select value={priority} onValueChange={setPriority}>
                  <SelectTrigger className="h-9 text-[13px]" aria-label={t("priority")}><SelectValue /></SelectTrigger>
                  <SelectContent>
                    {(["LOW", "MEDIUM", "HIGH", "URGENT"] as const).map((p) => (
                      <SelectItem key={p} value={p}>{priorityLabels[p]?.[lang] ?? p}</SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            </div>
            {/* Optional entity link — one selector, the most valuable entity (opportunity). */}
            <div className="space-y-1.5">
              <Label className="text-[13px]">{t("relatedOpportunity")}</Label>
              <Select value={relatedId || "none"} onValueChange={(v) => setRelatedId(v === "none" ? "" : v)}>
                <SelectTrigger className="h-9 text-[13px]" aria-label={t("relatedOpportunity")}><SelectValue /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="none">{t("selectOpportunityNone")}</SelectItem>
                  {opportunities.map((o) => <SelectItem key={o.id} value={o.id}>{biText(lang, o.title, o.titleAr) ?? ""}</SelectItem>)}
                </SelectContent>
              </Select>
            </div>
            <div className="flex justify-end gap-2">
              <Button variant="ghost" size="sm" className="press" onClick={() => setDialogOpen(false)}>{t("cancel")}</Button>
              <Button size="sm" className="press gap-1.5" onClick={editing ? saveEdit : create} disabled={saving}>
                {saving ? <><InlineSpinner className="h-3.5 w-3.5" /> {t("loading")}</> : editing ? lt(L.saveChanges, lang) : t("create")}
              </Button>
            </div>
          </div>
        </DialogContent>
      </Dialog>
    </PageContainer>
  );
}

/* Due-date chips come from shared DueChip — relativeTime() is future-aware. */

function TaskGroup({ title, tasks, onToggle, onEdit, onDelete, tone, muted, hideCount }: {
  title: string;
  tasks: TaskRow[];
  onToggle: (t: TaskRow) => void;
  onEdit: (t: TaskRow) => void;
  onDelete: (t: TaskRow) => void;
  tone?: "destructive" | "warn";
  muted?: boolean;
  /** Suppress the header count when the same number is already shown in
   *  the rhythm legend (KPI band) above — one count per screen region. */
  hideCount?: boolean;
}) {
  const { lang, openRecord } = useNexora();
  const safe = useMotionSafe();
  if (tasks.length === 0) return null;
  return (
    <section>
      <div className="mb-2 flex items-center gap-2.5">
        <span
          aria-hidden
          className={cn(
            "size-1.5 shrink-0 rounded-full",
            tone === "destructive"
              ? "bg-destructive motion-safe:animate-pulse"
              : tone === "warn"
                ? "bg-amber-500"
                : muted
                  ? "bg-muted-foreground/40"
                  : "bg-muted-foreground/50"
          )}
        />
        <h3 className={eyebrowClass(lang)}>
          {title} {!hideCount && <span className="tnum">({localDigits(lang, tasks.length)})</span>}
        </h3>
        <div className="hairline flex-1" aria-hidden />
      </div>
      {/* Rows hang off the list container (divide-y) so separators do not depend on item-level classes */}
      <Stagger as="ul" className="overflow-hidden rounded-xl border border-border bg-card elev-1 divide-y divide-border">
        {tasks.map((tk) => {
          const isDone = tk.status === "DONE";
          const related = tk.relatedType ? RELATED_LABELS[tk.relatedType]?.[lang] ?? tk.relatedType : null;
          return (
            <StaggerItem key={tk.id} as="li">
              <div className="group/row flex items-start gap-3 px-3 py-2.5 transition-colors duration-200 hover:bg-accent/50 sm:items-center">
                <span className="mt-0.5 sm:mt-0"><TaskCheckbox checked={isDone} onToggle={() => onToggle(tk)} label={biText(lang, tk.title, tk.titleAr) ?? tk.title} /></span>
                {/* Phone: title (two lines) over the meta chips; desktop: one row. */}
                <div className="flex min-w-0 flex-1 flex-col gap-1 sm:flex-row sm:items-center sm:gap-3">
                <p
                  dir="auto"
                  className={cn(
                    "relative line-clamp-2 min-w-0 max-w-2xl flex-1 break-words text-[13.5px] transition-colors duration-200 sm:block sm:truncate sm:line-clamp-none",
                    isDone
                      ? safe
                        ? "text-muted-foreground"
                        : "text-muted-foreground line-through decoration-muted-foreground/40"
                      : "group-hover/row:text-foreground"
                  )}
                >
                  {biText(lang, tk.title, tk.titleAr) ?? ""}
                  {/* strike sweep — the satisfying completion draw (motion-safe only) */}
                  {safe && (
                    <motion.span
                      aria-hidden
                      className="absolute inset-x-0 top-1/2 h-[1.5px] origin-left rounded-full bg-muted-foreground/45 rtl:origin-right"
                      initial={false}
                      animate={{ scaleX: isDone ? 1 : 0 }}
                      transition={{ duration: DURATIONS_S.base, ease: EASINGS.standard }}
                    />
                  )}
                </p>
                {/* Row actions — edit + delete, revealed on hover/focus, keyboard operable.
                    ms-auto pins the row-end cluster (actions + pills) to the inline
                    end so badges align across rows at any frame width. */}
                <span className="ms-auto hidden shrink-0 items-center gap-0.5 transition-opacity sm:flex sm:opacity-0 sm:group-hover/row:opacity-100 sm:group-focus-within/row:opacity-100">
                  <button
                    type="button"
                    onClick={() => onEdit(tk)}
                    aria-label={`${lt(L.editTask, lang)} — ${biText(lang, tk.title, tk.titleAr) ?? tk.title}`}
                    className="press relative grid size-7 place-items-center rounded-md text-muted-foreground transition-colors after:absolute after:inset-x-0 after:-inset-y-2 after:content-[''] hover:bg-muted hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/50"
                  >
                    <Pencil className="h-3.5 w-3.5" aria-hidden />
                  </button>
                  <DeleteButton onDelete={() => onDelete(tk)} taskTitle={biText(lang, tk.title, tk.titleAr) ?? tk.title} lang={lang} />
                </span>
                {/* Row-end pill cluster — one consistent gap and reading
                    order (type → priority → due) instead of row-level gaps. */}
                <span className="flex min-w-0 flex-wrap items-center gap-1.5 sm:shrink-0 sm:flex-nowrap">
                  {related && (
                    /* Linked-opportunity chips are click-through: they open the
                       record (same openRecord recipe as Command Center rows).
                       Other/missing links stay a plain chip. */
                    tk.relatedType === "OPPORTUNITY" && tk.relatedId ? (
                      <>
                        {/* Phone: a plain chip (the row keeps <=2 controls); the
                            click-through lives in the row menu instead. */}
                        <span
                          className="inline-flex max-w-[180px] shrink-0 items-center gap-1 rounded-full border border-border bg-muted px-2 py-0.5 text-[11px] text-muted-foreground sm:hidden"
                          title={biText(lang, tk.relatedTitle, tk.relatedTitleAr) ?? tk.relatedTitle ?? undefined}
                        >
                          <Link2 className="h-3 w-3 shrink-0" aria-hidden />
                          <span dir="auto" className="truncate">{biText(lang, tk.relatedTitle, tk.relatedTitleAr) ?? related}</span>
                        </span>
                        <button
                          type="button"
                          onClick={() => openRecord("opportunity", tk.relatedId as string)}
                          className="hidden max-w-[180px] shrink-0 items-center gap-1 rounded-full border border-border bg-muted px-2 py-0.5 text-[11px] text-muted-foreground transition-colors hover:bg-accent hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/50 sm:inline-flex"
                          title={biText(lang, tk.relatedTitle, tk.relatedTitleAr) ?? tk.relatedTitle ?? undefined}
                        >
                          <Link2 className="h-3 w-3 shrink-0" aria-hidden />
                          <span dir="auto" className="truncate">{biText(lang, tk.relatedTitle, tk.relatedTitleAr) ?? related}</span>
                        </button>
                      </>
                    ) : (
                      <span
                        className="inline-flex max-w-[180px] shrink-0 items-center gap-1 rounded-full border border-border bg-muted px-2 py-0.5 text-[11px] text-muted-foreground"
                        title={biText(lang, tk.relatedTitle, tk.relatedTitleAr) ?? tk.relatedTitle ?? undefined}
                      >
                        <Link2 className="h-3 w-3 shrink-0" aria-hidden />
                        <span dir="auto" className="truncate">{biText(lang, tk.relatedTitle, tk.relatedTitleAr) ?? related}</span>
                      </span>
                    )
                  )}
                  {/* Completed rows drop priority/due metadata — history stays quiet. */}
                  {!isDone && <PriorityBadge priority={tk.priority} />}
                  {!isDone && <DueChip iso={tk.dueAt} lang={lang} />}
                </span>
                </div>
                {/* Phone: one always-visible "more" menu holds edit + delete. */}
                <TaskRowMenu task={tk} lang={lang} onEdit={onEdit} onDelete={onDelete} onOpenRelated={tk.relatedType === "OPPORTUNITY" && tk.relatedId ? () => openRecord("opportunity", tk.relatedId as string) : undefined} />
                {/* Completion stamp on done rows only — open rows surface the
                    DUE date (chip above), not the creation time. */}
                {isDone && (
                  <time
                    dateTime={tk.completedAt ?? tk.createdAt}
                    className="tnum hidden shrink-0 text-[11px] text-muted-foreground sm:block"
                  >
                    {relativeTime(tk.completedAt ?? tk.createdAt, lang)}
                  </time>
                )}
              </div>
            </StaggerItem>
          );
        })}
      </Stagger>
    </section>
  );
}

/** Visible destructive delete: a trash button opens an explicit confirm
 *  (AlertDialog) — destructive intent is never a hidden double-click. */
function DeleteButton({ onDelete, taskTitle, lang }: { onDelete: () => void; taskTitle: string; lang: "en" | "ar" }) {
  const [open, setOpen] = React.useState(false);
  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        aria-label={`${lt(L.deleteTask, lang)} — ${taskTitle}`}
        className="press relative grid size-7 place-items-center rounded-md text-muted-foreground transition-colors after:absolute after:inset-x-0 after:-inset-y-2 after:content-[''] hover:bg-destructive/10 hover:text-destructive focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/50"
      >
        <Trash2 className="h-3.5 w-3.5" aria-hidden />
      </button>
      <DeleteConfirm open={open} onOpenChange={setOpen} onDelete={onDelete} taskTitle={taskTitle} lang={lang} />
    </>
  );
}

/** Phone row menu (#51): edit + delete behind one tap target. */
function TaskRowMenu({ task, lang, onEdit, onDelete, onOpenRelated }: { task: TaskRow; lang: "en" | "ar"; onEdit: (t: TaskRow) => void; onDelete: (t: TaskRow) => void; onOpenRelated?: () => void }) {
  const t = makeT(lang);
  const [confirmOpen, setConfirmOpen] = React.useState(false);
  const title = biText(lang, task.title, task.titleAr) ?? task.title;
  return (
    <div className="sm:hidden">
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <button
            type="button"
            aria-label={`${t("rowActions")} — ${title}`}
            className="press -my-1 grid size-8 place-items-center rounded-md text-muted-foreground transition-colors hover:bg-muted hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/50"
          >
            <MoreHorizontal className="h-4 w-4" aria-hidden />
          </button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end" className="w-52">
          {onOpenRelated && (
            <DropdownMenuItem className="gap-2 text-[13px]" onClick={onOpenRelated}>
              <Link2 className="h-3.5 w-3.5" aria-hidden /> {t("openLinkedOpportunity")}
            </DropdownMenuItem>
          )}
          <DropdownMenuItem className="gap-2 text-[13px]" onClick={() => onEdit(task)}>
            <Pencil className="h-3.5 w-3.5" aria-hidden /> {lt(L.editTask, lang)}
          </DropdownMenuItem>
          <DropdownMenuItem className="gap-2 text-[13px] text-destructive focus:text-destructive" onClick={() => setConfirmOpen(true)}>
            <Trash2 className="h-3.5 w-3.5" aria-hidden /> {lt(L.deleteTask, lang)}
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>
      <DeleteConfirm open={confirmOpen} onOpenChange={setConfirmOpen} onDelete={() => onDelete(task)} taskTitle={title} lang={lang} />
    </div>
  );
}

function DeleteConfirm({ open, onOpenChange: setOpen, onDelete, taskTitle, lang }: { open: boolean; onOpenChange: (v: boolean) => void; onDelete: () => void; taskTitle: string; lang: "en" | "ar" }) {
  const t = makeT(lang);
  const [busy, setBusy] = React.useState(false);

  const confirmDelete = async () => {
    if (busy) return;
    setBusy(true);
    try {
      await onDelete();
      setOpen(false);
    } finally {
      setBusy(false);
    }
  };

  return (
    <>
      <AlertDialog open={open} onOpenChange={setOpen}>
        <AlertDialogContent size="sm">
          <AlertDialogHeader>
            <AlertDialogTitle className="text-[14.5px] tracking-tight">{lt(L.confirmDelete, lang)}</AlertDialogTitle>
            <AlertDialogDescription className="text-[12px] leading-relaxed" dir="auto">
              {taskTitle} — {t("deleteTaskBody")}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel className="press h-8 text-[12px]" disabled={busy}>{t("cancel")}</AlertDialogCancel>
            <AlertDialogAction
              variant="destructive-solid"
              className="press h-8 text-[12px]"
              disabled={busy}
              onClick={(e) => { e.preventDefault(); void confirmDelete(); }}
            >
              {busy ? <InlineSpinner className="h-3.5 w-3.5" /> : null} {lt(L.deleteTask, lang)}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </>
  );
}
