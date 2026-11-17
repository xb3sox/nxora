"use client";

import * as React from "react";
import { useNexora } from "@/lib/store";
import { makeT } from "@/lib/i18n";
import { api, type TaskRow } from "@/lib/api-client";
import { cn } from "@/lib/utils";
import { DURATIONS_S, EASINGS, useMotionSafe } from "@/lib/motion";
import { motion } from "framer-motion";
import { PriorityBadge, LoadingRows, ErrorState, EmptyState, Segmented, priorityLabels } from "../shared";
import { ProgressRing, CountUp, Stagger, StaggerItem } from "../motion-primitives";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription } from "@/components/ui/dialog";
import { useToast } from "@/hooks/use-toast";
import { Plus, ListChecks, CircleDashed, CheckCircle2, CheckSquare, Check, Clock, CalendarX, Link2 } from "lucide-react";

/* ---------------- local bilingual strings (view-scoped) ---------------- */

const L = {
  headerEyebrow: { en: "Tasks & follow-ups", ar: "المهام والمتابعات" },
  doneWord: { en: "done", ar: "منجزة" },
  tasksWord: { en: "tasks", ar: "مهام" },
  completedRatio: { en: "Completion", ar: "الإنجاز" },
  allCaughtUp: { en: "All caught up — nothing open.", ar: "لا مهام مفتوحة — كل شيء منجز." },
  overdueChip: { en: "Overdue", ar: "متأخرة" },
  dueSoonChip: { en: "Due soon", ar: "تستحق قريبًا" },
  rhythmAria: {
    en: "Open tasks by due rhythm: overdue, due soon, and no due date.",
    ar: "المهام المفتوحة حسب موعد الاستحقاق: متأخرة، تستحق قريبًا، وبلا موعد.",
  },
} as const;

function lt(map: (typeof L)[keyof typeof L], lang: "en" | "ar"): string {
  return map[lang];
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
        "press relative grid size-[18px] shrink-0 place-items-center rounded-[5px] border transition-colors duration-200 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/60",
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

/* ---------------- due-time chip (overdue red / due-soon amber) ---------------- */

function DueChip({ task, now, lang }: { task: TaskRow; now: number; lang: "en" | "ar" }) {
  if (!task.dueAt || task.status !== "OPEN") return null;
  const dueTime = new Date(task.dueAt).getTime();
  const overdue = dueTime < now;
  const date = new Date(task.dueAt).toLocaleDateString(lang === "ar" ? "ar-SA" : "en-US", {
    calendar: "gregory",
    month: "short",
    day: "numeric",
  });
  // Living rhythm: relative voice for open items ("tomorrow" / "بعد ٣ أيام"),
  // absolute date kept as the tooltip anchor.
  const rtf = new Intl.RelativeTimeFormat(lang === "ar" ? "ar" : "en", { numeric: "auto" });
  const diffMs = dueTime - now;
  const rel =
    Math.abs(diffMs) < 48 * 3600000
      ? rtf.format(Math.round(diffMs / 3600000), "hour")
      : rtf.format(Math.round(diffMs / 86400000), "day");
  return (
    <span
      title={date}
      className={cn(
        "tnum inline-flex shrink-0 items-center gap-1 rounded-full border px-2 py-0.5 text-[10.5px] font-medium",
        overdue
          ? "border-destructive/25 bg-destructive/[0.07] text-destructive"
          : "border-amber-500/30 bg-amber-500/[0.09] text-amber-700 dark:text-amber-400"
      )}
    >
      {overdue ? <CalendarX className="h-3 w-3" aria-hidden /> : <Clock className="h-3 w-3" aria-hidden />}
      {overdue ? lt(L.overdueChip, lang) : rel}
    </span>
  );
}

export function ActionCenterView() {
  const { lang, user } = useNexora();
  const t = makeT(lang);
  const safe = useMotionSafe();
  const { toast } = useToast();
  const [tasks, setTasks] = React.useState<TaskRow[] | null>(null);
  const [error, setError] = React.useState<string | null>(null);
  const [loading, setLoading] = React.useState(true);
  const [filter, setFilter] = React.useState<"ALL" | "OPEN" | "DONE">("ALL");
  const [dialogOpen, setDialogOpen] = React.useState(false);
  const [title, setTitle] = React.useState("");
  const [dueAt, setDueAt] = React.useState("");
  const [priority, setPriority] = React.useState("MEDIUM");
  const [saving, setSaving] = React.useState(false);

  const load = React.useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const d = await api<{ tasks: TaskRow[] }>("/api/tasks");
      setTasks(d.tasks);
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
      await api("/api/tasks", { method: "POST", json: { title: title.trim(), dueAt: dueAt || undefined, priority } });
      toast({ title: t("newTask"), description: title });
      setDialogOpen(false);
      setTitle("");
      setDueAt("");
      setPriority("MEDIUM");
      load();
    } catch (e) {
      toast({ title: t("errorTitle"), description: e instanceof Error ? e.message : String(e), variant: "destructive" });
    } finally {
      setSaving(false);
    }
  };

  const now = Date.now();
  const all = tasks ?? [];
  const doneAll = all.filter((tk) => tk.status === "DONE").length;
  const ratio = all.length > 0 ? Math.round((doneAll / all.length) * 100) : 0;

  const visible = all.filter((tk) => filter === "ALL" || tk.status === filter);
  const open = visible.filter((tk) => tk.status === "OPEN");
  const overdue = open.filter((tk) => tk.dueAt && new Date(tk.dueAt).getTime() < now);
  const dueSoon = open.filter((tk) => tk.dueAt && new Date(tk.dueAt).getTime() >= now);
  const later = open.filter((tk) => !tk.dueAt);
  const done = visible.filter((tk) => tk.status === "DONE");

  // Due-time rhythm across ALL open tasks (independent of the filter).
  const openAll = all.filter((tk) => tk.status === "OPEN");
  const overdueAll = openAll.filter((tk) => tk.dueAt && new Date(tk.dueAt).getTime() < now);
  const dueSoonAll = openAll.filter((tk) => tk.dueAt && new Date(tk.dueAt).getTime() >= now);
  const laterAll = openAll.filter((tk) => !tk.dueAt);
  const rhythmSegments = [
    { count: overdueAll.length, className: "bg-destructive/70" },
    { count: dueSoonAll.length, className: "bg-amber-500/70" },
    { count: laterAll.length, className: "bg-primary/45" },
  ].filter((s) => s.count > 0);

  return (
    <div className="mx-auto w-full max-w-[1600px] p-4 md:p-6">
      <header className="flex items-start justify-between gap-4 border-b border-border/70 pb-4">
        <div className="min-w-0">
          <p className="text-[10.5px] font-semibold uppercase tracking-[0.18em] text-emerald-700 dark:text-emerald-400">{lt(L.headerEyebrow, lang)}</p>
          <h1 className=" tracking-tight mt-1.5 text-[28px] font-semibold leading-[1.05]">{t("actionCenter")}</h1>
          <p className="mt-1.5 max-w-xl text-[12.5px] leading-relaxed text-muted-foreground">{t("followUps")}</p>
        </div>
        <Button size="sm" className="press mt-1 h-8 shrink-0 gap-1.5 text-[12.5px]" onClick={() => setDialogOpen(true)}>
          <Plus className="h-3.5 w-3.5" aria-hidden /> {t("newTask")}
        </Button>
      </header>

      {/* Completion ratio + due-time rhythm — computed from the loaded task list only */}
      {!loading && !error && all.length > 0 && (
        <div className="mt-4 rounded-xl border border-border bg-card px-4 py-3.5">
          <div className="flex items-center gap-4">
            <ProgressRing
              value={ratio}
              size={42}
              strokeWidth={4}
              color={overdueAll.length > 0 ? "#d97706" : "#059669"}
              label={`${doneAll} / ${all.length} — ${ratio}%`}
            >
              <CountUp value={ratio} format={(n) => `${Math.round(n)}%`} className="text-[10.5px] font-semibold" />
            </ProgressRing>
            <div className="min-w-0">
              <p className="text-[10.5px] font-semibold uppercase tracking-[0.12em] text-muted-foreground">{lt(L.completedRatio, lang)}</p>
              <p className="tnum mt-0.5 text-[14.5px] font-semibold">
                {doneAll} {lang === "ar" ? "من" : "of"} {all.length} {lt(L.tasksWord, lang)} {lt(L.doneWord, lang)}
              </p>
              {openAll.length === 0 && <p className="mt-0.5 text-[11px] text-emerald-700 dark:text-emerald-400">{lt(L.allCaughtUp, lang)}</p>}
            </div>
          </div>

          {openAll.length > 0 && (
            <div className="mt-3.5 border-t border-border/70 pt-3">
              <div className="h-1.5 w-full overflow-hidden rounded-full bg-muted" role="img" aria-label={lt(L.rhythmAria, lang)}>
                <div className="flex h-full">
                  {rhythmSegments.map((s, i) => {
                    const width = `${(s.count / openAll.length) * 100}%`;
                    if (!safe) {
                      return <span key={i} aria-hidden className={cn("h-full", s.className)} style={{ width }} />;
                    }
                    return (
                      <span key={i} aria-hidden className="h-full overflow-hidden" style={{ width }}>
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
                  { dot: "bg-primary/45", label: t("noDueDate"), count: laterAll.length },
                ].map((s) => (
                  <span key={s.label} className="flex items-center gap-1.5 text-[11px] text-muted-foreground">
                    <span aria-hidden className={cn("size-1.5 rounded-full", s.dot)} />
                    {s.label}
                    <span className="tnum font-semibold text-foreground/70">{s.count}</span>
                  </span>
                ))}
              </div>
            </div>
          )}
        </div>
      )}

      <div className="mt-4 flex items-center gap-2 flex-wrap">
        <Segmented
          value={filter}
          onChange={(v) => setFilter(v)}
          options={[
            { value: "ALL", label: t("all"), icon: ListChecks },
            { value: "OPEN", label: t("openStatus"), icon: CircleDashed },
            { value: "DONE", label: t("doneStatus"), icon: CheckCircle2 },
          ]}
        />
      </div>

      <div className="mt-5 space-y-6">
        {error && <ErrorState message={error} onRetry={load} retryLabel={t("retry")} />}
        {loading && <LoadingRows rows={5} />}

        {!loading && !error && (
          <>
            <TaskGroup title={t("overdue")} tone="destructive" tasks={overdue} now={now} onToggle={toggle} />
            <TaskGroup title={t("dueSoon")} tone="warn" tasks={dueSoon} now={now} onToggle={toggle} />
            <TaskGroup title={t("noDueDate")} tasks={later} now={now} onToggle={toggle} />
            {filter !== "OPEN" && <TaskGroup title={t("completed")} tasks={done} now={now} onToggle={toggle} muted />}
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

      <Dialog open={dialogOpen} onOpenChange={setDialogOpen}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle className="tracking-tight text-[15px]">{t("newTask")}</DialogTitle>
            <DialogDescription className="text-[12.5px]">{t("followUpsNote")}</DialogDescription>
          </DialogHeader>
          <div className="space-y-3.5">
            <div className="space-y-1.5">
              <Label className="text-[12px]">{t("name")}</Label>
              <Input value={title} onChange={(e) => setTitle(e.target.value)} className="h-9 text-[13px]" placeholder={t("taskTitlePlaceholder")} />
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <Label className="text-[12px]">{t("due")}</Label>
                <Input type="date" value={dueAt} onChange={(e) => setDueAt(e.target.value)} className="tnum h-9 text-[13px]" />
              </div>
              <div className="space-y-1.5">
                <Label className="text-[12px]">{t("priority")}</Label>
                <Select value={priority} onValueChange={setPriority}>
                  <SelectTrigger className="h-9 text-[13px]"><SelectValue /></SelectTrigger>
                  <SelectContent>
                    {(["LOW", "MEDIUM", "HIGH", "URGENT"] as const).map((p) => (
                      <SelectItem key={p} value={p}>{priorityLabels[p]?.[lang] ?? p}</SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            </div>
            <div className="flex justify-end gap-2">
              <Button variant="ghost" size="sm" className="press" onClick={() => setDialogOpen(false)}>{t("cancel")}</Button>
              <Button size="sm" className="press" onClick={create} disabled={saving}>{saving ? t("loading") : t("create")}</Button>
            </div>
          </div>
        </DialogContent>
      </Dialog>
      <span className="hidden" data-user={user?.id} />
    </div>
  );
}

function TaskGroup({ title, tasks, now, onToggle, tone, muted }: {
  title: string;
  tasks: TaskRow[];
  now: number;
  onToggle: (t: TaskRow) => void;
  tone?: "destructive" | "warn";
  muted?: boolean;
}) {
  const { lang } = useNexora();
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
        <h3
          className={`text-[11px] font-semibold uppercase tracking-[0.14em] ${
 tone === "destructive" ? "text-destructive" : tone === "warn" ? "text-amber-700 dark:text-amber-400" : "text-muted-foreground"
          }`}
        >
          {title} <span className="tnum">({tasks.length})</span>
        </h3>
        <div className="hairline flex-1" aria-hidden />
      </div>
      {/* Rows hang off the list container (divide-y) so separators do not depend on item-level classes */}
      <Stagger as="ul" className="overflow-hidden rounded-xl border border-border bg-card divide-y divide-border">
        {tasks.map((tk) => {
          const isDone = tk.status === "DONE";
          const related = tk.relatedType ? RELATED_LABELS[tk.relatedType]?.[lang] ?? tk.relatedType : null;
          return (
            <StaggerItem key={tk.id} as="li">
              <div
                className={cn(
                  "group/row relative flex items-center gap-3 py-2.5 pe-3.5 ps-4 transition-colors duration-200 hover:bg-muted/50",
                  muted && "bg-muted/25"
                )}
              >
                {/* due-time spine — the group's rhythm color on the inline start */}
                {!muted && (
                  <span
                    aria-hidden
                    className={cn(
                      "absolute inset-y-2.5 start-0 w-[2px] rounded-e-full transition-opacity duration-200",
                      tone === "destructive"
                        ? "bg-destructive/60 group-hover/row:bg-destructive"
                        : tone === "warn"
                          ? "bg-amber-500/60 group-hover/row:bg-amber-500"
                          : "bg-border group-hover/row:bg-muted-foreground/40"
                    )}
                  />
                )}
                <TaskCheckbox checked={isDone} onToggle={() => onToggle(tk)} label={tk.title} />
                <p
                  className={cn(
                    "relative min-w-0 flex-1 truncate text-[13.5px] transition-colors duration-200",
                    isDone
                      ? safe
                        ? "text-muted-foreground"
                        : "text-muted-foreground line-through decoration-muted-foreground/40"
                      : "group-hover/row:text-foreground"
                  )}
                >
                  {tk.title}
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
                {related && (
                  <span className="hidden shrink-0 items-center gap-1 rounded-full border border-border bg-background/60 px-2 py-0.5 text-[10.5px] text-muted-foreground sm:inline-flex">
                    <Link2 className="h-3 w-3 shrink-0" aria-hidden />
                    {related}
                  </span>
                )}
                <PriorityBadge priority={tk.priority} className={isDone ? "opacity-50" : undefined} />
                <DueChip task={tk} now={now} lang={lang} />
              </div>
            </StaggerItem>
          );
        })}
      </Stagger>
    </section>
  );
}
