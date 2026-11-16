"use client";

import * as React from "react";
import { cn } from "@/lib/utils";
import { api } from "@/lib/api-client";
import { useToast } from "@/hooks/use-toast";
import { Sheet, SheetContent, SheetHeader, SheetTitle, SheetDescription } from "@/components/ui/sheet";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Separator } from "@/components/ui/separator";
import { ScrollArea } from "@/components/ui/scroll-area";
import { Input } from "@/components/ui/input";
import {
  Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription, DialogFooter,
} from "@/components/ui/dialog";
import {
  ChevronDown, ChevronRight, RefreshCcw, ShieldCheck, Radar, Loader2,
  TriangleAlert, ExternalLink, Lock, History, Zap, CircleCheck, CircleDot,
} from "lucide-react";
import {
  MILESTONE_STATUS_META, GATE_STATUS_META, CRITICALITY_META,
  SegmentedBar, SectionHeading, ProbeChip, timeAgo, milestoneStatusIcon,
} from "./shared";
import { MC_REFRESH_EVENT, useMissionControlDetail } from "./use-mission-control";
import type { DetailPayload, MilestoneDetail, AreaDetail, BlockerDetail, VerifyResponse, ReconcileResponse } from "./types";

export function MissionControlPanel({ open, onOpenChange }: { open: boolean; onOpenChange: (v: boolean) => void }) {
  const { toast } = useToast();
  const { detail, loading, error, refresh } = useMissionControlDetail(open);
  const [verifying, setVerifying] = React.useState(false);
  const [reconciling, setReconciling] = React.useState(false);
  const [expandedBlockers, setExpandedBlockers] = React.useState<Set<string>>(new Set());
  const [expandedAreas, setExpandedAreas] = React.useState<Set<string>>(new Set());
  const [expandedMilestones, setExpandedMilestones] = React.useState<Set<string>>(new Set());
  const [approveOpen, setApproveOpen] = React.useState(false);
  const [approveNote, setApproveNote] = React.useState("");

  const bump = React.useCallback(() => {
    window.dispatchEvent(new Event(MC_REFRESH_EVENT));
    window.dispatchEvent(new Event("nexora:refresh"));
    refresh();
  }, [refresh]);

  const runVerify = async () => {
    setVerifying(true);
    try {
      const res = await api<VerifyResponse>("/api/mission-control/verify", { method: "POST" });
      const s = res.summary;
      toast({
        title: `Verification complete — ${s.passed}/${s.total} probes passed`,
        description: [
          s.failed > 0 ? `${s.failed} failed` : null,
          s.regressions.length > 0 ? `${s.regressions.length} regression(s) reopened` : null,
          s.promotions.length > 0 ? `${s.promotions.length} milestone(s) newly verified` : null,
        ]
          .filter(Boolean)
          .join(" · "),
        variant: s.failed > 0 || s.regressions.length > 0 ? "destructive" : "default",
      });
      bump();
    } catch (e) {
      toast({ title: "Verification failed", description: e instanceof Error ? e.message : String(e), variant: "destructive" });
    } finally {
      setVerifying(false);
    }
  };

  const runReconcile = async () => {
    setReconciling(true);
    try {
      const res = await api<ReconcileResponse>("/api/mission-control/reconcile", { method: "POST" });
      toast({
        title: res.codeChanged ? "Reconciled — code changed since last pass" : "Reconciled — no code drift",
        description: [
          res.codeChanged ? `${res.changedFiles.length} watched file(s) changed` : null,
          res.evidenceStaled > 0 ? `${res.evidenceStaled} evidence marked stale` : null,
          res.milestonesReopened.length > 0 ? `reopened: ${res.milestonesReopened.join(", ")}` : null,
          res.auditDrift > 0 ? `${res.auditDrift} new product event(s) noted` : null,
        ]
          .filter(Boolean)
          .join(" · "),
      });
      bump();
    } catch (e) {
      toast({ title: "Reconcile failed", description: e instanceof Error ? e.message : String(e), variant: "destructive" });
    } finally {
      setReconciling(false);
    }
  };

  const updateBlocker = async (b: BlockerDetail, status: string) => {
    try {
      await api(`/api/mission-control/blockers/${b.key}`, { method: "PATCH", json: { status } });
      toast({ title: status === "RESOLVED" ? "Blocker resolved" : `Blocker marked ${status.toLowerCase().replace("_", " ")}` });
      bump();
    } catch (e) {
      toast({ title: "Update failed", description: e instanceof Error ? e.message : String(e), variant: "destructive" });
    }
  };

  const approveRelease = async () => {
    const approvalGate = detail?.gates.find((g) => g.requiresHumanApproval);
    if (!approvalGate) return;
    try {
      await api(`/api/mission-control/gates/${approvalGate.key}/approve`, { method: "POST", json: { note: approveNote } });
      toast({ title: "Release approval recorded", description: "The production release decision is now on record." });
      setApproveOpen(false);
      setApproveNote("");
      bump();
    } catch (e) {
      toast({ title: "Approval rejected", description: e instanceof Error ? e.message : String(e), variant: "destructive" });
    }
  };

  const toggle = (setter: React.Dispatch<React.SetStateAction<Set<string>>>, key: string) =>
    setter((prev) => {
      const next = new Set(prev);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      return next;
    });

  const prod = detail?.product;
  const readyToApprove =
    detail != null &&
    detail.gates
      .filter((g) => g.mandatory && !g.requiresHumanApproval && g.status !== "NOT_APPLICABLE")
      .every((g) => g.status === "PASS");

  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent
        dir="ltr"
        className="w-full gap-0 overflow-hidden p-0 sm:max-w-[560px]"
        data-testid="mc-panel"
      >
        <SheetHeader className="border-b border-border bg-card/60 px-5 py-4">
          <SheetTitle className="flex items-center gap-2.5 text-left">
            <Radar className="h-4 w-4 text-foreground/60" />
            <span className="text-[14px] font-semibold tracking-[0.16em]">MISSION CONTROL</span>
            {prod && (
              <Badge variant="outline" className={cn("ml-auto shrink-0 rounded-full text-[10.5px] font-medium", statusChipClass(prod.status))}>
                {prod.status === "PRODUCTION_READY" ? "Production ready" : prod.status === "AWAITING_APPROVAL" ? "Awaiting approval" : "Not production ready"}
              </Badge>
            )}
          </SheetTitle>
          <SheetDescription asChild>
            <div className="space-y-2 pt-1">
              {prod && (
                <>
                  <p className="text-[12.5px] leading-relaxed text-muted-foreground">
                    {prod.name} — {prod.tagline}
                  </p>
                  <p className="flex flex-wrap items-center gap-x-2 gap-y-1 text-[11px] text-muted-foreground/80">
                    <span>code <code className="rounded bg-muted px-1 font-mono text-[10px]">{prod.codeVersion ?? "—"}</code></span>
                    <span className="text-border">·</span>
                    <span>reconciled {timeAgo(prod.lastReconciledAt)}</span>
                    {detail?.auditDrift ? (
                      <>
                        <span className="text-border">·</span>
                        <span className="font-medium text-amber-600">{detail.auditDrift} new product event{detail.auditDrift === 1 ? "" : "s"} since — review suggested</span>
                      </>
                    ) : null}
                  </p>
                </>
              )}
            </div>
          </SheetDescription>
          <div className="flex items-center gap-2 pt-1">
            <Button size="sm" variant="outline" className="h-7 gap-1.5 rounded-md text-[11.5px]" onClick={runVerify} disabled={verifying}>
              {verifying ? <Loader2 className="h-3 w-3 animate-spin" /> : <ShieldCheck className="h-3 w-3" />}
              Run verification
            </Button>
            <Button size="sm" variant="ghost" className="h-7 gap-1.5 rounded-md text-[11.5px]" onClick={runReconcile} disabled={reconciling}>
              {reconciling ? <Loader2 className="h-3 w-3 animate-spin" /> : <RefreshCcw className="h-3 w-3" />}
              Reconcile
            </Button>
          </div>
        </SheetHeader>

        <ScrollArea className="h-[calc(100%-136px)]">
          <div className="space-y-6 px-5 py-4 pb-10">
            {loading && !detail && (
              <div className="flex items-center justify-center py-16 text-muted-foreground">
                <Loader2 className="h-5 w-5 animate-spin" />
              </div>
            )}
            {error && !detail && (
              <div className="rounded-lg border border-red-500/30 bg-red-500/5 p-4 text-[12.5px] text-red-600">
                {error}
              </div>
            )}
            {detail && (
              <>
                {detail.auditDrift > 0 && (
                  <div className="flex items-start gap-2 rounded-lg border border-amber-500/30 bg-amber-500/5 px-3 py-2.5 text-[11.5px] leading-relaxed text-amber-700 dark:text-amber-300">
                    <TriangleAlert className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                    Agent actions happened in the product since the last reconciliation. Run “Reconcile” to confirm Mission Control still reflects reality.
                  </div>
                )}

                <NextActionCard action={detail.nextAction} />

                <section className="space-y-3">
                  <SectionHeading>Progress — four independent dimensions</SectionHeading>
                  <ProgressBar detail={detail} />
                </section>

                <section className="space-y-3">
                  <SectionHeading right={<span className="text-[10.5px] text-muted-foreground">{detail.blockers.filter((b) => b.status === "OPEN" || b.status === "IN_PROGRESS").length} open</span>}>
                    Blockers — ranked by impact
                  </SectionHeading>
                  <BlockerList
                    blockers={detail.blockers}
                    expanded={expandedBlockers}
                    onToggle={(k) => toggle(setExpandedBlockers, k)}
                    onUpdate={updateBlocker}
                  />
                </section>

                <section className="space-y-3">
                  <SectionHeading>Roadmap — lifecycle status</SectionHeading>
                  <RoadmapList
                    areas={detail.areas}
                    expandedAreas={expandedAreas}
                    expandedMilestones={expandedMilestones}
                    onToggleArea={(k) => toggle(setExpandedAreas, k)}
                    onToggleMilestone={(k) => toggle(setExpandedMilestones, k)}
                  />
                </section>

                <section className="space-y-3">
                  <SectionHeading>Production readiness — release gates</SectionHeading>
                  <GatesSection
                    detail={detail}
                    readyToApprove={readyToApprove}
                    onApprove={() => setApproveOpen(true)}
                  />
                </section>

                <section className="space-y-3">
                  <SectionHeading>Recent activity</SectionHeading>
                  <ActivityList items={detail.activity} />
                </section>
              </>
            )}
          </div>
        </ScrollArea>

        {/* Human approval dialog */}
        <Dialog open={approveOpen} onOpenChange={setApproveOpen}>
          <DialogContent className="sm:max-w-md" dir="ltr">
            <DialogHeader>
              <DialogTitle className="text-[15px]">Record production release approval</DialogTitle>
              <DialogDescription className="text-[12.5px]">
                This records <strong>{prod ? "your" : "the product owners'"}</strong> human decision to release to production. All mandatory gates must already be PASS. The building agent cannot grant this approval.
              </DialogDescription>
            </DialogHeader>
            <Input
              value={approveNote}
              onChange={(e) => setApproveNote(e.target.value)}
              placeholder="Optional note — e.g. approved for private deployment v1.0"
              className="h-9 text-[13px]"
            />
            <DialogFooter>
              <Button variant="ghost" size="sm" onClick={() => setApproveOpen(false)}>Cancel</Button>
              <Button size="sm" onClick={approveRelease} disabled={!readyToApprove}>
                <ShieldCheck className="h-3.5 w-3.5" />
                Approve release
              </Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>
      </SheetContent>
    </Sheet>
  );
}

function statusChipClass(status: string) {
  if (status === "PRODUCTION_READY") return "text-emerald-700 dark:text-emerald-300 border-emerald-500/40";
  if (status === "AWAITING_APPROVAL") return "text-amber-700 dark:text-amber-300 border-amber-500/40";
  return "text-red-700 dark:text-red-300 border-red-500/40";
}

/* ================= Next best action ================= */

function NextActionCard({ action }: { action: DetailPayload["nextAction"] }) {
  if (!action) {
    return (
      <div className="rounded-xl border border-emerald-500/30 bg-emerald-500/5 px-4 py-3 text-[12.5px] text-emerald-700 dark:text-emerald-300">
        No open blockers. Next: verify all mandatory release gates hold.
      </div>
    );
  }
  const crit = CRITICALITY_META[action.criticality as keyof typeof CRITICALITY_META];
  return (
    <section className="space-y-2">
      <SectionHeading right={<span className="text-[10px] text-muted-foreground">one action · highest impact</span>}>
        What happens next
      </SectionHeading>
      <div className={cn("rounded-xl border bg-card p-4", action.criticality === "CRITICAL" ? "border-red-500/40 ring-1 ring-red-500/20" : "border-border")}>
        <div className="flex flex-wrap items-center gap-2">
          <span className={cn("inline-flex items-center gap-1.5 rounded-full px-2 py-0.5 text-[10px] font-bold uppercase tracking-wide", crit?.chip)}>
            <span className={cn("h-1.5 w-1.5 rounded-full", crit?.dot)} />
            {crit?.label}
          </span>
          {action.blocksProduction && (
            <span className="inline-flex items-center gap-1 rounded-full bg-red-500/10 px-2 py-0.5 text-[10px] font-semibold text-red-600 ring-1 ring-red-500/25">
              blocks production
            </span>
          )}
          {action.externalDependency && (
            <span className="inline-flex items-center gap-1 rounded-full bg-zinc-500/10 px-2 py-0.5 text-[10px] font-semibold text-zinc-500 ring-1 ring-zinc-500/25">
              <ExternalLink className="h-2.5 w-2.5" /> external
            </span>
          )}
          <span className="ml-auto text-[10px] font-tnum tabular-nums text-muted-foreground">impact {action.impactScore}</span>
        </div>
        <h4 className="pt-2 text-[13.5px] font-semibold leading-snug">{action.title}</h4>
        <p className="pt-1 text-[11.5px] italic leading-relaxed text-muted-foreground">{action.whyNow}</p>
        <div className="mt-3 space-y-1.5 rounded-lg bg-muted/60 p-3">
          <p className="text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">Recommended resolution</p>
          <p className="text-[12.5px] leading-relaxed">{action.recommendedResolution}</p>
        </div>
        <p className="pt-2 text-[11px] text-muted-foreground">
          Business impact: {action.businessImpact} · Owner: <span className="font-medium text-foreground/80">{action.ownerName}</span>
        </p>
      </div>
    </section>
  );
}

/* ================= progress ================= */

function ProgressBar({ detail }: { detail: DetailPayload }) {
  const d = detail.dimensions;
  const counts = new Map<string, number>();
  for (const area of detail.areas) {
    for (const m of area.milestones) counts.set(m.status, (counts.get(m.status) ?? 0) + 1);
  }
  const c = (k: string) => counts.get(k) ?? 0;
  const verified = c("COMPLETE_VERIFIED");
  const implemented = c("IMPLEMENTED_UNVERIFIED");
  const progressing = c("IN_PROGRESS");
  const blocked = c("BLOCKED");
  const notStarted = c("NOT_STARTED") + c("UNKNOWN");
  const na = c("NOT_APPLICABLE");

  return (
    <div className="space-y-3 rounded-xl border bg-card p-4">
      <div>
        <div className="flex items-baseline justify-between pb-1.5">
          <p className="text-[12px] font-medium">Delivery vs verification</p>
          <p className="text-[11px] text-muted-foreground tabular-nums">
            {verified + implemented + progressing + blocked + notStarted} milestones{na > 0 ? ` · ${na} n/a` : ""}
          </p>
        </div>
        <SegmentedBar verified={verified} implemented={implemented} progressing={progressing} blocked={blocked} unknown={notStarted} height="h-2" />
        <div className="flex flex-wrap gap-x-4 gap-y-1 pt-2 text-[10.5px] text-muted-foreground">
          <Legend color="bg-emerald-500" label="Verified" value={verified} />
          <Legend color="bg-amber-500" label="Unverified" value={implemented} />
          <Legend color="bg-cyan-500" label="In progress" value={progressing} />
          <Legend color="bg-red-500" label="Blocked" value={blocked} />
          <Legend color="bg-zinc-400" label="Not started / unknown" value={notStarted} />
        </div>
      </div>
      <Separator />
      <div className="grid grid-cols-3 gap-3">
        <Metric label="Delivery" value={`${d.delivery.percent}%`} hint="weighted scope implemented" />
        <Metric label="Verification" value={`${d.verification.percent}%`} hint="evidence-backed portion" />
        <Metric
          label="Readiness"
          value={`${detail.gates.filter((g) => g.mandatory && g.status !== "NOT_APPLICABLE" && g.status === "PASS").length}/${detail.gates.filter((g) => g.mandatory && g.status !== "NOT_APPLICABLE").length}`}
          hint="mandatory gates passed"
        />
      </div>
      <div className="flex items-center justify-between rounded-lg bg-muted/60 px-3 py-2">
        <div>
          <p className="text-[11px] font-medium text-muted-foreground">Evidence confidence</p>
          <p className="text-[10.5px] text-muted-foreground/70">{d.confidence.detail}</p>
        </div>
        <span className={cn(
          "text-[16px] font-semibold tabular-nums",
          d.confidence.percent >= 70 ? "text-emerald-600" : d.confidence.percent >= 40 ? "text-amber-600" : "text-red-600"
        )}>
          {d.confidence.percent}%
        </span>
      </div>
    </div>
  );
}

function Legend({ color, label, value }: { color: string; label: string; value: number }) {
  return (
    <span className="inline-flex items-center gap-1.5">
      <span className={cn("h-2 w-2 rounded-sm", color)} />
      {label} <span className="font-semibold text-foreground/80 tabular-nums">{value}</span>
    </span>
  );
}

function Metric({ label, value, hint }: { label: string; value: string; hint: string }) {
  return (
    <div className="rounded-lg bg-muted/60 p-2.5">
      <p className="text-[10px] font-medium uppercase tracking-wide text-muted-foreground">{label}</p>
      <p className="text-[16px] font-semibold tabular-nums leading-tight">{value}</p>
      <p className="text-[9.5px] leading-tight text-muted-foreground/70">{hint}</p>
    </div>
  );
}

/* ================= blockers ================= */

function BlockerList({
  blockers,
  expanded,
  onToggle,
  onUpdate,
}: {
  blockers: BlockerDetail[];
  expanded: Set<string>;
  onToggle: (k: string) => void;
  onUpdate: (b: BlockerDetail, status: string) => void;
}) {
  const active = blockers.filter((b) => b.status === "OPEN" || b.status === "IN_PROGRESS");
  const settled = blockers.filter((b) => b.status === "RESOLVED" || b.status === "WAIVED");
  if (active.length === 0) {
    return <p className="rounded-lg bg-emerald-500/5 px-3 py-2 text-[12px] text-emerald-700 dark:text-emerald-300">No open blockers.</p>;
  }
  return (
    <div className="space-y-2">
      {active.map((b) => {
        const crit = CRITICALITY_META[b.criticality];
        const isOpen = expanded.has(b.key);
        return (
          <div key={b.key} className="overflow-hidden rounded-xl border bg-card">
            <button
              type="button"
              onClick={() => onToggle(b.key)}
              aria-expanded={isOpen}
              className="flex w-full items-start gap-2.5 px-3.5 py-2.5 text-left transition-colors hover:bg-muted/50"
            >
              <span className={cn("mt-1.5 h-2 w-2 shrink-0 rounded-full", crit?.dot)} />
              <span className="min-w-0 flex-1">
                <span className="flex flex-wrap items-center gap-1.5">
                  <span className={cn("rounded px-1.5 py-px text-[9.5px] font-bold uppercase tracking-wide", crit?.chip)}>{crit?.label}</span>
                  <span className="text-[9.5px] font-medium text-muted-foreground tabular-nums">impact {b.impactScore}</span>
                  {b.blocksProduction && (
                    <span className="rounded bg-red-500/10 px-1.5 py-px text-[9.5px] font-semibold text-red-600 ring-1 ring-red-500/25">blocks production</span>
                  )}
                  {b.externalDependency && <span className="text-[9.5px] text-muted-foreground">· external</span>}
                </span>
                <span className="block pt-0.5 text-[12.5px] font-medium leading-snug">{b.title}</span>
              </span>
              {isOpen ? <ChevronDown className="mt-1 h-3.5 w-3.5 shrink-0 text-muted-foreground" /> : <ChevronRight className="mt-1 h-3.5 w-3.5 shrink-0 text-muted-foreground" />}
            </button>
            {isOpen && (
              <div className="space-y-2.5 border-t border-border/70 px-3.5 py-3">
                <p className="text-[12px] leading-relaxed text-muted-foreground">{b.detail}</p>
                <div className="space-y-1.5 rounded-lg bg-muted/60 p-2.5">
                  <p className="text-[10px] font-semibold uppercase tracking-wide text-muted-foreground">Business impact</p>
                  <p className="text-[11.5px] leading-relaxed">{b.businessImpact}</p>
                </div>
                <div className="space-y-1.5 rounded-lg bg-muted/60 p-2.5">
                  <p className="text-[10px] font-semibold uppercase tracking-wide text-muted-foreground">Recommended resolution</p>
                  <p className="text-[11.5px] leading-relaxed">{b.recommendedResolution}</p>
                </div>
                <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[10.5px] text-muted-foreground">
                  <span>Owner: <span className="font-medium text-foreground/80">{b.ownerName}</span></span>
                  {b.milestoneName && <span>Milestone: <span className="font-medium text-foreground/80">{b.milestoneName}</span></span>}
                  <span className="ml-auto flex gap-1.5">
                    {b.status === "OPEN" && !b.externalDependency && (
                      <Button size="sm" variant="outline" className="h-6 rounded px-2 text-[10.5px]" onClick={() => onUpdate(b, "IN_PROGRESS")}>
                        Start work
                      </Button>
                    )}
                    <Button size="sm" variant="outline" className="h-6 rounded px-2 text-[10.5px] text-emerald-600" onClick={() => onUpdate(b, "RESOLVED")}>
                      Mark resolved
                    </Button>
                  </span>
                </div>
              </div>
            )}
          </div>
        );
      })}
      {settled.length > 0 && (
        <p className="text-[10.5px] text-muted-foreground">
          {settled.length} resolved/waived blocker{settled.length === 1 ? "" : "s"} hidden.
        </p>
      )}
    </div>
  );
}

/* ================= roadmap ================= */

function RoadmapList({
  areas,
  expandedAreas,
  expandedMilestones,
  onToggleArea,
  onToggleMilestone,
}: {
  areas: AreaDetail[];
  expandedAreas: Set<string>;
  expandedMilestones: Set<string>;
  onToggleArea: (k: string) => void;
  onToggleMilestone: (k: string) => void;
}) {
  return (
    <div className="space-y-1.5">
      {areas.map((area) => {
        const ms = area.milestones;
        const verified = ms.filter((m) => m.status === "COMPLETE_VERIFIED").length;
        const implemented = ms.filter((m) => m.status === "IMPLEMENTED_UNVERIFIED").length;
        const progressing = ms.filter((m) => m.status === "IN_PROGRESS").length;
        const blocked = ms.filter((m) => m.status === "BLOCKED").length;
        const other = ms.filter((m) => m.status === "NOT_STARTED" || m.status === "UNKNOWN").length;
        const isOpen = expandedAreas.has(area.key);
        return (
          <div key={area.key} className="overflow-hidden rounded-xl border bg-card">
            <button
              type="button"
              onClick={() => onToggleArea(area.key)}
              aria-expanded={isOpen}
              className="w-full px-3.5 py-2.5 text-left transition-colors hover:bg-muted/50"
            >
              <div className="flex items-center gap-2">
                {isOpen ? <ChevronDown className="h-3.5 w-3.5 shrink-0 text-muted-foreground" /> : <ChevronRight className="h-3.5 w-3.5 shrink-0 text-muted-foreground" />}
                <span className="min-w-0 flex-1 truncate text-[12.5px] font-medium">{area.name}</span>
                <span className="shrink-0 text-[10.5px] text-muted-foreground tabular-nums">{verified}/{ms.filter((m) => m.status !== "NOT_APPLICABLE").length} verified</span>
              </div>
              <div className="flex items-center gap-2 pl-[22px] pt-1.5">
                <SegmentedBar verified={verified} implemented={implemented} progressing={progressing} blocked={blocked} unknown={other} className="flex-1" height="h-1" />
                <span className="shrink-0 text-[10px] text-muted-foreground tabular-nums">{ms.length} ms</span>
              </div>
            </button>
            {isOpen && (
              <div className="border-t border-border/70 px-2 py-1.5">
                <p className="px-2 pb-1.5 pt-1 text-[10.5px] leading-relaxed text-muted-foreground">{area.description}</p>
                <div className="space-y-0.5">
                  {ms.map((m) => (
                    <MilestoneRow
                      key={m.key}
                      milestone={m}
                      expanded={expandedMilestones.has(m.key)}
                      onToggle={() => onToggleMilestone(m.key)}
                    />
                  ))}
                </div>
              </div>
            )}
          </div>
        );
      })}
    </div>
  );
}

function MilestoneRow({ milestone: m, expanded, onToggle }: { milestone: MilestoneDetail; expanded: boolean; onToggle: () => void }) {
  const meta = MILESTONE_STATUS_META[m.status];
  const doneTasks = m.tasks.filter((t) => t.status === "DONE").length;
  return (
    <div className="rounded-lg">
      <button
        type="button"
        onClick={onToggle}
        aria-expanded={expanded}
        className="flex w-full items-center gap-2 rounded-lg px-2 py-1.5 text-left transition-colors hover:bg-muted/50"
      >
        <span className={cn("h-2 w-2 shrink-0 rounded-full", meta?.dot)} aria-label={meta?.label} />
        <span className={cn("min-w-0 flex-1 truncate text-[12px]", m.status === "NOT_APPLICABLE" ? "text-muted-foreground/60 line-through decoration-zinc-300" : "font-medium")}>
          {m.name}
        </span>
        <span className="hidden shrink-0 text-[10px] text-muted-foreground sm:block">{m.ownerType === "HUMAN" ? "human" : m.ownerType === "JOINT" ? "joint" : "agent"}</span>
        {m.tasks.length > 0 && (
          <span className="shrink-0 text-[10px] text-muted-foreground tabular-nums">{doneTasks}/{m.tasks.length}</span>
        )}
        {expanded ? <ChevronDown className="h-3 w-3 shrink-0 text-muted-foreground" /> : <ChevronRight className="h-3 w-3 shrink-0 text-muted-foreground" />}
      </button>
      {expanded && <MilestoneDetailCard milestone={m} />}
    </div>
  );
}

function MilestoneDetailCard({ milestone: m }: { milestone: MilestoneDetail }) {
  const meta = MILESTONE_STATUS_META[m.status];
  return (
    <div className="ml-3 space-y-3 border-l border-border/70 pl-3.5 pb-3 pt-1">
      <div className="flex flex-wrap items-center gap-2">
        <span className={cn("rounded px-1.5 py-px text-[10px] font-semibold", meta?.chip)}>{meta?.label}</span>
        <span className="text-[10px] text-muted-foreground">weight {m.weight}</span>
        <span className="text-[10px] text-muted-foreground">owner: {m.ownerName}</span>
      </div>

      <p className="text-[11.5px] leading-relaxed text-muted-foreground">{m.objective}</p>

      {m.remainingWork && (
        <div className="rounded-lg border border-amber-500/30 bg-amber-500/5 px-2.5 py-2 text-[11.5px] leading-relaxed text-amber-700 dark:text-amber-300">
          <span className="font-semibold">Remaining work: </span>{m.remainingWork}
        </div>
      )}

      {m.acceptanceCriteria.length > 0 && (
        <div>
          <p className="pb-1 text-[10px] font-semibold uppercase tracking-wide text-muted-foreground">Acceptance criteria</p>
          <ul className="space-y-0.5">
            {m.acceptanceCriteria.map((ac, i) => (
              <li key={i} className="flex items-start gap-1.5 text-[11.5px] leading-relaxed">
                <CircleDot className="mt-1 h-2.5 w-2.5 shrink-0 text-muted-foreground/60" />
                {ac}
              </li>
            ))}
          </ul>
        </div>
      )}

      {m.tasks.length > 0 && (
        <div>
          <p className="pb-1 text-[10px] font-semibold uppercase tracking-wide text-muted-foreground">Tasks</p>
          <ul className="space-y-0.5">
            {m.tasks.map((t, i) => (
              <li key={i} className="flex items-center gap-1.5 text-[11.5px]">
                <span className={cn(
                  "h-1.5 w-1.5 shrink-0 rounded-full",
                  t.status === "DONE" ? "bg-emerald-500" : t.status === "IN_PROGRESS" ? "bg-cyan-500" : t.status === "BLOCKED" ? "bg-red-500" : "bg-zinc-400"
                )} />
                <span className={cn(t.status === "DONE" ? "text-muted-foreground" : "")}>{t.title}</span>
                {t.status === "NOT_STARTED" && <span className="text-[9.5px] text-muted-foreground/60">· not started</span>}
                {t.status === "BLOCKED" && <span className="text-[9.5px] text-red-500">· blocked</span>}
              </li>
            ))}
          </ul>
        </div>
      )}

      {m.dependencies.length > 0 && (
        <div className="flex flex-wrap items-center gap-1">
          <span className="text-[10px] font-semibold uppercase tracking-wide text-muted-foreground">Depends on:</span>
          {m.dependencies.map((d) => (
            <code key={d} className="rounded bg-muted px-1 py-px font-mono text-[10px] text-muted-foreground">{d}</code>
          ))}
        </div>
      )}

      {m.blockers.length > 0 && (
        <div className="flex flex-wrap items-center gap-1.5">
          <span className="text-[10px] font-semibold uppercase tracking-wide text-red-500">Blockers:</span>
          {m.blockers.map((b) => (
            <span key={b.key} className="rounded bg-red-500/10 px-1.5 py-px text-[10px] font-medium text-red-600 ring-1 ring-red-500/25">{b.title}</span>
          ))}
        </div>
      )}

      {m.evidence.length > 0 && (
        <div>
          <p className="pb-1 text-[10px] font-semibold uppercase tracking-wide text-muted-foreground">Evidence</p>
          <div className="space-y-1.5">
            {m.evidence.map((e, i) => (
              <div key={i} className={cn("rounded-lg border px-2.5 py-2", e.status === "OUTDATED" ? "border-zinc-400/40 bg-zinc-500/5 opacity-75" : "border-border/70 bg-muted/40")}>
                <div className="flex flex-wrap items-center gap-1.5">
                  <span className={cn(
                    "rounded px-1 py-px text-[9px] font-bold uppercase tracking-wide",
                    e.result === "PASS" ? "bg-emerald-500/10 text-emerald-700 dark:text-emerald-300" : e.result === "FAIL" ? "bg-red-500/10 text-red-600" : "bg-amber-500/10 text-amber-700 dark:text-amber-300"
                  )}>{e.result}</span>
                  <span className="text-[11px] font-medium">{e.title}</span>
                  {e.status === "OUTDATED" && <span className="rounded bg-zinc-500/15 px-1 py-px text-[9px] font-semibold uppercase text-zinc-500">stale</span>}
                  <span className="ml-auto text-[9.5px] text-muted-foreground/70">{e.environment} · {timeAgo(e.recordedAt)}{e.commit ? ` · ${e.commit}` : ""}</span>
                </div>
                <p className="pt-0.5 text-[10.5px] leading-relaxed text-muted-foreground">{e.whatWasChecked}</p>
                {e.reference && <p className="pt-0.5 font-mono text-[9.5px] text-muted-foreground/70">{e.reference}</p>}
              </div>
            ))}
          </div>
        </div>
      )}

      {m.verifications.length > 0 && (
        <div>
          <p className="pb-1 text-[10px] font-semibold uppercase tracking-wide text-muted-foreground">Independent verifications</p>
          <div className="space-y-1">
            {m.verifications.map((v, i) => (
              <div key={i} className="flex items-start gap-1.5 text-[11px] leading-relaxed">
                <ProbeChip result={v.result} />
                <span className="min-w-0 flex-1">
                  <span className="font-mono text-[10px] text-muted-foreground">{v.probeKey}</span> — {v.whatWasChecked}
                  {v.detail && <span className="block text-[10px] text-muted-foreground/70">{v.detail}</span>}
                </span>
                <span className="shrink-0 text-[9.5px] text-muted-foreground/60">{timeAgo(v.createdAt)}</span>
              </div>
            ))}
          </div>
        </div>
      )}

      {m.history.length > 0 && (
        <div>
          <p className="flex items-center gap-1 pb-1 text-[10px] font-semibold uppercase tracking-wide text-muted-foreground">
            <History className="h-3 w-3" /> Status history
          </p>
          <div className="space-y-0.5">
            {m.history.map((h, i) => (
              <p key={i} className="text-[10.5px] leading-relaxed text-muted-foreground">
                <span className="font-medium text-foreground/75">{shortStatus(h.toStatus)}</span> ← {shortStatus(h.fromStatus)} · {h.reason} <span className="text-muted-foreground/60">({h.actor}, {timeAgo(h.createdAt)})</span>
              </p>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}

function shortStatus(s: string) {
  return MILESTONE_STATUS_META[s as keyof typeof MILESTONE_STATUS_META]?.label ?? s;
}

/* ================= gates ================= */

function GatesSection({
  detail,
  readyToApprove,
  onApprove,
}: {
  detail: DetailPayload;
  readyToApprove: boolean;
  onApprove: () => void;
}) {
  const approvalGate = detail.gates.find((g) => g.requiresHumanApproval);
  const approved = approvalGate?.approvedAt != null;
  const unmet = detail.gates.filter((g) => g.mandatory && g.status !== "PASS" && g.status !== "NOT_APPLICABLE" && !g.requiresHumanApproval);

  return (
    <div className="space-y-2">
      {!approved && unmet.length > 0 && (
        <div className="rounded-xl border border-red-500/30 bg-red-500/5 px-3.5 py-3">
          <p className="flex items-center gap-1.5 text-[12px] font-semibold text-red-700 dark:text-red-300">
            <Lock className="h-3.5 w-3.5" /> Not production ready — {unmet.length} mandatory gate{unmet.length === 1 ? "" : "s"} unmet
          </p>
          <p className="pt-1 text-[11px] leading-relaxed text-muted-foreground">
            The product cannot receive production-ready status while gates remain unverified or failed. Release approval is locked.
          </p>
        </div>
      )}
      <div className="overflow-hidden rounded-xl border bg-card">
        {detail.gates.map((g, i) => {
          const meta = GATE_STATUS_META[g.status];
          const Icon = meta?.icon ?? ShieldCheck;
          return (
            <div key={g.key} className={cn("flex items-start gap-2.5 px-3.5 py-2.5", i > 0 && "border-t border-border/60")}>
              <Icon className={cn("mt-0.5 h-3.5 w-3.5 shrink-0", meta?.text)} />
              <div className="min-w-0 flex-1">
                <div className="flex flex-wrap items-center gap-1.5">
                  <span className="text-[12px] font-medium">{g.name}</span>
                  {!g.mandatory && <span className="text-[9.5px] text-muted-foreground">optional</span>}
                  {g.requiresHumanApproval && <span className="rounded bg-violet-500/10 px-1.5 py-px text-[9px] font-semibold uppercase tracking-wide text-violet-600 dark:text-violet-300 ring-1 ring-violet-500/25">human</span>}
                </div>
                <p className="text-[10.5px] leading-relaxed text-muted-foreground">{g.description}</p>
                {g.note && <p className="pt-0.5 text-[10.5px] leading-relaxed text-muted-foreground/80">{g.note}</p>}
                {g.approvedBy && (
                  <p className="pt-0.5 text-[10.5px] font-medium text-emerald-600">Approved by {g.approvedBy} · {timeAgo(g.approvedAt)}</p>
                )}
              </div>
              <span className={cn("shrink-0 rounded px-1.5 py-0.5 text-[10px] font-semibold", meta?.chip)}>{meta?.label}</span>
            </div>
          );
        })}
      </div>

      {approvalGate && (
        approved ? (
          <div className="flex items-center gap-2 rounded-xl border border-emerald-500/40 bg-emerald-500/5 px-3.5 py-3 text-[12px] text-emerald-700 dark:text-emerald-300">
            <CircleCheck className="h-4 w-4" />
            Release approved by <strong>{approvalGate.approvedBy}</strong> · {timeAgo(approvalGate.approvedAt)}
          </div>
        ) : (
          <Button
            size="sm"
            className="h-8 w-full gap-1.5 rounded-lg text-[12px]"
            onClick={onApprove}
            disabled={!readyToApprove}
            title={readyToApprove ? "Record the human release approval" : "Locked until all mandatory gates PASS"}
          >
            {readyToApprove ? <ShieldCheck className="h-3.5 w-3.5" /> : <Lock className="h-3.5 w-3.5" />}
            {readyToApprove ? "Approve production release (human decision)" : "Release approval locked until all gates PASS"}
          </Button>
        )
      )}
    </div>
  );
}

/* ================= activity ================= */

const KIND_ICON: Record<string, React.ComponentType<{ className?: string }>> = {
  VERIFICATION: ShieldCheck,
  STATUS_CHANGE: CircleDot,
  RECONCILIATION: RefreshCcw,
  BLOCKER: TriangleAlert,
  GATE: Zap,
  NOTE: History,
  AUDIT_DETECTED: Radar,
};

function ActivityList({ items }: { items: DetailPayload["activity"] }) {
  if (items.length === 0) return <p className="text-[11.5px] text-muted-foreground">No activity yet.</p>;
  return (
    <div className="rounded-xl border bg-card px-3.5 py-2">
      {items.slice(0, 15).map((a, i) => {
        const Icon = KIND_ICON[a.kind] ?? History;
        return (
          <div key={i} className={cn("flex items-start gap-2.5 py-2", i > 0 && "border-t border-border/50")}>
            <Icon className="mt-0.5 h-3.5 w-3.5 shrink-0 text-muted-foreground" />
            <div className="min-w-0 flex-1">
              <p className="text-[11.5px] font-medium leading-snug">{a.title}</p>
              {a.detail && <p className="text-[10.5px] leading-relaxed text-muted-foreground">{a.detail}</p>}
              <p className="text-[9.5px] text-muted-foreground/70">{a.actor} · {timeAgo(a.createdAt)}</p>
            </div>
          </div>
        );
      })}
    </div>
  );
}
