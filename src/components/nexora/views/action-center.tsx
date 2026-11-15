"use client";

import * as React from "react";
import { useNexora } from "@/lib/store";
import { makeT } from "@/lib/i18n";
import { api, type TaskRow } from "@/lib/api-client";
import { PriorityBadge, LoadingRows, ErrorState, EmptyState, SectionTitle } from "../shared";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription } from "@/components/ui/dialog";
import { useToast } from "@/hooks/use-toast";
import { Plus } from "lucide-react";

export function ActionCenterView() {
  const { lang, user } = useNexora();
  const t = makeT(lang);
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
  const visible = (tasks ?? []).filter((tk) => filter === "ALL" || tk.status === filter);
  const open = visible.filter((tk) => tk.status === "OPEN");
  const overdue = open.filter((tk) => tk.dueAt && new Date(tk.dueAt).getTime() < now);
  const dueSoon = open.filter((tk) => tk.dueAt && new Date(tk.dueAt).getTime() >= now);
  const later = open.filter((tk) => !tk.dueAt);
  const done = visible.filter((tk) => tk.status === "DONE");

  return (
    <div className="p-4 md:p-6 max-w-[900px]">
      <SectionTitle
        title={t("actionCenter")}
        sub={t("followUps")}
        action={
          <div className="flex items-center gap-2">
            <Select value={filter} onValueChange={(v) => setFilter(v as typeof filter)}>
              <SelectTrigger className="h-8 w-[110px] text-[12px]"><SelectValue /></SelectTrigger>
              <SelectContent>
                <SelectItem value="ALL">All</SelectItem>
                <SelectItem value="OPEN">Open</SelectItem>
                <SelectItem value="DONE">Done</SelectItem>
              </SelectContent>
            </Select>
            <Button size="sm" className="h-8 gap-1.5 text-[12.5px]" onClick={() => setDialogOpen(true)}>
              <Plus className="h-3.5 w-3.5" /> {t("newTask")}
            </Button>
          </div>
        }
      />

      <div className="mt-5 space-y-6">
        {error && <ErrorState message={error} onRetry={load} retryLabel={t("retry")} />}
        {loading && <LoadingRows rows={5} />}

        {!loading && !error && (
          <>
            <TaskGroup title={t("overdue")} tone="destructive" tasks={overdue} onToggle={toggle} />
            <TaskGroup title={t("dueSoon")} tone="warn" tasks={dueSoon} onToggle={toggle} />
            <TaskGroup title="No due date" tasks={later} onToggle={toggle} />
            {filter !== "OPEN" && <TaskGroup title="Completed" tasks={done} onToggle={toggle} muted />}
            {visible.length === 0 && (
              <EmptyState
                title={t("emptyTitle")}
                sub="Follow-ups from opportunities, captures and your own tasks appear here."
                action={<Button size="sm" variant="outline" onClick={() => setDialogOpen(true)}><Plus className="h-3.5 w-3.5" /> {t("newTask")}</Button>}
              />
            )}
          </>
        )}
      </div>

      <Dialog open={dialogOpen} onOpenChange={setDialogOpen}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle className="text-[15px]">{t("newTask")}</DialogTitle>
            <DialogDescription className="text-[12.5px]">Follow-ups keep the network moving.</DialogDescription>
          </DialogHeader>
          <div className="space-y-3.5">
            <div className="space-y-1.5">
              <Label className="text-[12px]">{t("name")}</Label>
              <Input value={title} onChange={(e) => setTitle(e.target.value)} className="h-9 text-[13px]" placeholder="Call Fahad about candidate list" />
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <Label className="text-[12px]">{t("due")}</Label>
                <Input type="date" value={dueAt} onChange={(e) => setDueAt(e.target.value)} className="h-9 text-[13px]" />
              </div>
              <div className="space-y-1.5">
                <Label className="text-[12px]">{t("priority")}</Label>
                <Select value={priority} onValueChange={setPriority}>
                  <SelectTrigger className="h-9 text-[13px]"><SelectValue /></SelectTrigger>
                  <SelectContent>
                    <SelectItem value="LOW">LOW</SelectItem>
                    <SelectItem value="MEDIUM">MEDIUM</SelectItem>
                    <SelectItem value="HIGH">HIGH</SelectItem>
                    <SelectItem value="URGENT">URGENT</SelectItem>
                  </SelectContent>
                </Select>
              </div>
            </div>
            <div className="flex justify-end gap-2">
              <Button variant="ghost" size="sm" onClick={() => setDialogOpen(false)}>{t("cancel")}</Button>
              <Button size="sm" onClick={create} disabled={saving}>{saving ? t("loading") : t("create")}</Button>
            </div>
          </div>
        </DialogContent>
      </Dialog>
      <span className="hidden" data-user={user?.id} />
    </div>
  );
}

function TaskGroup({ title, tasks, onToggle, tone, muted }: {
  title: string;
  tasks: TaskRow[];
  onToggle: (t: TaskRow) => void;
  tone?: "destructive" | "warn";
  muted?: boolean;
}) {
  const { lang } = useNexora();
  if (tasks.length === 0) return null;
  return (
    <section>
      <h3 className={`text-[12px] font-semibold uppercase tracking-wide mb-2 ${tone === "destructive" ? "text-destructive" : tone === "warn" ? "text-[#9a6212] dark:text-[#f0b45f]" : "text-muted-foreground"}`}>
        {title} <span className="font-tnum">({tasks.length})</span>
      </h3>
      <div className="rounded-lg border border-border bg-card divide-y divide-border overflow-hidden">
        {tasks.map((tk) => {
          const due = tk.dueAt ? new Date(tk.dueAt).toLocaleDateString(lang === "ar" ? "ar-SA" : "en-US", { month: "short", day: "numeric" }) : null;
          return (
            <div key={tk.id} className="flex items-center gap-3 px-3.5 py-2.5">
              <Checkbox
                checked={tk.status === "DONE"}
                onCheckedChange={() => onToggle(tk)}
                aria-label={`Complete: ${tk.title}`}
                className="h-4 w-4"
              />
              <p className={`flex-1 text-[13.5px] min-w-0 truncate ${tk.status === "DONE" ? "line-through text-muted-foreground" : ""}`}>{tk.title}</p>
              <PriorityBadge priority={tk.priority} />
              {due && (
                <span className={`text-[11.5px] font-tnum w-16 text-end ${tone === "destructive" ? "text-destructive" : "text-muted-foreground"}`}>{due}</span>
              )}
            </div>
          );
        })}
      </div>
    </section>
  );
}
