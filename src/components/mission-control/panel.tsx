"use client";

import * as React from "react";
import { cn } from "@/lib/utils";
import { api } from "@/lib/api-client";
import { useNexora } from "@/lib/store";
import { langMeta } from "@/lib/i18n";
import type { Lang } from "@/lib/i18n";
import { useToast } from "@/hooks/use-toast";
import { Sheet, SheetContent, SheetHeader, SheetTitle, SheetDescription } from "@/components/ui/sheet";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Separator } from "@/components/ui/separator";
import { Input } from "@/components/ui/input";
import {
  Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription, DialogFooter,
} from "@/components/ui/dialog";
import {
  ChevronDown, ChevronRight, RefreshCcw, ShieldCheck, Radar, Loader2,
  TriangleAlert, ExternalLink, Lock, History, Zap, CircleCheck, CircleDot, CirclePlay,
} from "lucide-react";
import { EmptyState, ErrorState, LoadingRows } from "@/components/nexora/shared";
import {
  MILESTONE_STATUS_META, GATE_STATUS_META, CRITICALITY_META,
  SegmentedBar, SectionHeading, ProbeChip, timeAgo, milestoneStatusIcon, resultLabel,
} from "./shared";
import { MC_REFRESH_EVENT, useMissionControlDetail } from "./use-mission-control";
import type { DetailPayload, MilestoneDetail, AreaDetail, BlockerDetail, VerifyResponse, ReconcileResponse, ProductStatus } from "./types";

/**
 * Expandable region — smooth height transition via the grid-template-rows
 * 0fr → 1fr technique (240ms). Content is lazy-mounted on first open and kept
 * mounted afterwards (so closing animates too); while collapsed it is inert
 * and aria-hidden, so hidden controls are never focusable.
 * Respects prefers-reduced-motion (snaps instantly).
 */
function Expandable({
  open,
  children,
  className,
}: {
  open: boolean;
  children: React.ReactNode;
  className?: string;
}) {
  const [mounted, setMounted] = React.useState(false);
  const [shown, setShown] = React.useState(false);

  React.useEffect(() => {
    if (!open) {
      setShown(false);
      return;
    }
    setMounted(true);
    // Double rAF guarantees the collapsed frame paints before expanding,
    // so the grid-template-rows transition actually plays on first open.
    let raf2 = 0;
    const raf1 = requestAnimationFrame(() => {
      raf2 = requestAnimationFrame(() => setShown(true));
    });
    return () => {
      cancelAnimationFrame(raf1);
      cancelAnimationFrame(raf2);
    };
  }, [open]);

  return (
    <div
      aria-hidden={!open}
      inert={!open}
      className={cn(
        "grid transition-[grid-template-rows] duration-[240ms] ease-out motion-reduce:transition-none",
        shown ? "[grid-template-rows:1fr]" : "[grid-template-rows:0fr]",
        className
      )}
    >
      <div className="min-h-0 overflow-hidden">
        {mounted ? children : null}
      </div>
    </div>
  );
}

export function MissionControlPanel({ open, onOpenChange }: { open: boolean; onOpenChange: (v: boolean) => void }) {
  const { toast } = useToast();
  const { detail, loading, error, refresh } = useMissionControlDetail(open);
  const lang = useNexora((s) => s.lang);
  const rtl = langMeta[lang].dir === "rtl";
  const [verifying, setVerifying] = React.useState(false);
  const [reconciling, setReconciling] = React.useState(false);
  const [expandedBlockers, setExpandedBlockers] = React.useState<Set<string>>(new Set());
  const [expandedAreas, setExpandedAreas] = React.useState<Set<string>>(new Set());
  const [expandedMilestones, setExpandedMilestones] = React.useState<Set<string>>(new Set());
  const [approveOpen, setApproveOpen] = React.useState(false);
  const [approveNote, setApproveNote] = React.useState("");
  const [blockerBusy, setBlockerBusy] = React.useState<string | null>(null);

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
    setBlockerBusy(b.key);
    try {
      await api(`/api/mission-control/blockers/${b.key}`, { method: "PATCH", json: { status } });
      toast({ title: status === "RESOLVED" ? "Blocker resolved" : `Blocker marked ${status.toLowerCase().replace("_", " ")}` });
      bump();
    } catch (e) {
      toast({ title: "Update failed", description: e instanceof Error ? e.message : String(e), variant: "destructive" });
    } finally {
      setBlockerBusy(null);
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
        // RTL: side panels anchor to the visual left when reading right-to-left.
        side={rtl ? "left" : "right"}
        className="w-full! gap-0 overflow-hidden p-0 sm:max-w-[560px]!"
        data-testid="mc-panel"
      >
        <SheetHeader className="shrink-0 border-b border-border bg-card/60 px-5 pb-4 pt-4">
          <SheetTitle className="flex items-center gap-2.5 text-start">
            <Radar className="h-4 w-4 text-foreground/60" aria-hidden="true" />
            <span className="text-[14.5px] font-semibold tracking-[0.08em]">MISSION CONTROL</span>
            {prod && (
              <Badge variant="outline" className={cn("ms-auto me-7 shrink-0 rounded-full text-[10.5px] font-medium", statusChipClass(prod.status))}>
                {productStatusLabel(prod.status, lang)}
              </Badge>
            )}
          </SheetTitle>
          <SheetDescription asChild>
            <div className="space-y-2 pt-1">
              {prod && detail && (
                <>
                  <p className="text-[12.5px] leading-relaxed text-muted-foreground" dir="auto">
                    {prod.name} — {prod.tagline}
                  </p>
                  <p className="flex flex-wrap items-center gap-x-2 gap-y-1 text-[11px] text-muted-foreground">
                    {/* WHERE ARE WE, answered in the first line */}
                    <span className="font-medium text-foreground/80">
                      verified <span className="tabular-nums">{detail.dimensions.verification.percent}%</span>
                    </span>
                    <span className="text-border">·</span>
                    <span>delivery <span className="tabular-nums">{detail.dimensions.delivery.percent}%</span></span>
                    <span className="text-border">·</span>
                    <span>code <code className="rounded bg-muted px-1 font-mono text-[10px]">{prod.codeVersion ?? "—"}</code></span>
                    <span className="text-border">·</span>
                    <span>reconciled {timeAgo(prod.lastReconciledAt, lang)}</span>
                    {detail.auditDrift ? (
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
            <Button size="sm" variant="outline" className="press h-8 gap-1.5 rounded-md text-[12px]" onClick={runVerify} disabled={verifying}>
              {verifying ? <Loader2 className="h-3 w-3 motion-safe:animate-spin" aria-hidden="true" /> : <ShieldCheck className="h-3 w-3" aria-hidden="true" />}
              Run verification
            </Button>
            <Button size="sm" variant="ghost" className="press h-8 gap-1.5 rounded-md text-[12px]" onClick={runReconcile} disabled={reconciling}>
              {reconciling ? <Loader2 className="h-3 w-3 motion-safe:animate-spin" aria-hidden="true" /> : <RefreshCcw className="h-3 w-3" aria-hidden="true" />}
              Reconcile
            </Button>
          </div>
        </SheetHeader>

        <div className="nexora-scroll min-h-0 flex-1 overflow-y-auto overscroll-contain">
          <div className="space-y-6 px-5 pb-[calc(2.5rem+env(safe-area-inset-bottom))] pt-4">
            {loading && !detail && (
              <div className="pt-2">
                <LoadingRows rows={6} />
              </div>
            )}
            {error && !detail && <ErrorState message={error} onRetry={refresh} retryLabel="Retry" />}
            {detail && (
              <>
                {detail.auditDrift > 0 && (
                  <div className="flex items-start gap-2 rounded-lg border border-amber-500/30 bg-amber-500/5 px-3 py-2.5 text-[11.5px] leading-relaxed text-amber-700 dark:text-amber-300">
                    <TriangleAlert className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                    Agent actions happened in the product since the last reconciliation. Run “Reconcile” to confirm Mission Control still reflects reality.
                  </div>
                )}

                {/* 1 — WHERE ARE WE */}
                <section className="space-y-3">
                  <SectionHeading>Where we are — four independent dimensions</SectionHeading>
                  <ProgressBar detail={detail} />
                </section>

                {/* 2 — WHAT IS BLOCKING */}
                <section className="space-y-3">
                  <SectionHeading right={<span className="text-[10.5px] text-muted-foreground">{detail.blockers.filter((b) => b.status === "OPEN" || b.status === "IN_PROGRESS").length} open</span>}>
                    What is blocking — ranked by impact
                  </SectionHeading>
                  <BlockerList
                    blockers={detail.blockers}
                    expanded={expandedBlockers}
                    busy={blockerBusy}
                    onToggle={(k) => toggle(setExpandedBlockers, k)}
                    onUpdate={updateBlocker}
                  />
                </section>

                {/* 3 — WHAT REMAINS */}
                <section className="space-y-3">
                  <SectionHeading>What remains — roadmap by area</SectionHeading>
                  <RoadmapList
                    areas={detail.areas}
                    expandedAreas={expandedAreas}
                    expandedMilestones={expandedMilestones}
                    onToggleArea={(k) => toggle(setExpandedAreas, k)}
                    onToggleMilestone={(k) => toggle(setExpandedMilestones, k)}
                  />
                </section>

                {/* 4 — WHAT'S NEXT */}
                <section className="space-y-3">
                  <SectionHeading right={<span className="text-[10.5px] text-muted-foreground">one action · highest impact</span>}>
                    What&apos;s next
                  </SectionHeading>
                  <NextActionCard
                    action={detail.nextAction}
                    blockers={detail.blockers}
                    busy={blockerBusy != null}
                    onStatus={(b, status) => updateBlocker(b, status)}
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
        </div>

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
              aria-label="Approval note (optional)"
              dir="auto"
              className="h-9 text-[13px]"
            />
            <DialogFooter>
              <Button variant="ghost" size="sm" onClick={() => setApproveOpen(false)}>Cancel</Button>
              <Button size="sm" className="press" onClick={approveRelease} disabled={!readyToApprove}>
                <ShieldCheck className="h-3.5 w-3.5" aria-hidden="true" />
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
  // Color system: emerald = production ready, amber = awaiting human decision,
  // neutral = normal development. Red is reserved for blockers/failures.
  if (status === "PRODUCTION_READY") return "text-emerald-700 dark:text-emerald-300 border-emerald-500/40";
  if (status === "AWAITING_APPROVAL") return "text-amber-700 dark:text-amber-300 border-amber-500/40";
  return "text-muted-foreground border-foreground/25";
}

function productStatusLabel(status: ProductStatus, lang: Lang): string {
  if (status === "PRODUCTION_READY") return lang === "ar" ? "جاهز للإنتاج" : "Production ready";
  if (status === "AWAITING_APPROVAL") return lang === "ar" ? "بانتظار الموافقة" : "Awaiting approval";
  return lang === "ar" ? "غير جاهز للإنتاج" : "Not production ready";
}

/* ================= next best action ================= */

function NextActionCard({
  action,
  blockers,
  busy,
  onStatus,
}: {
  action: DetailPayload["nextAction"];
  blockers: BlockerDetail[];
  busy: boolean;
  onStatus: (b: BlockerDetail, status: string) => void;
}) {
  const { lang } = useNexora();
  if (!action) {
    return (
      <div className="rounded-lg border border-emerald-500/30 bg-emerald-500/5 px-4 py-3 text-[12.5px] text-emerald-700 dark:text-emerald-300" dir="auto">
        No open blockers. Next: verify all mandatory release gates hold.
      </div>
    );
  }
  const crit = CRITICALITY_META[action.criticality as keyof typeof CRITICALITY_META];
  const record = blockers.find((b) => b.key === action.key);
  const status = record?.status ?? "OPEN";
  const external = action.externalDependency;
  // One clear primary action: start local work, or record resolution once
  // started (external dependencies cannot be "started" in-app, so the only
  // honest action is recording that they cleared).
  const primary = status === "OPEN" && !external ? "IN_PROGRESS" : "RESOLVED";
  const primaryLabel = primary === "IN_PROGRESS" ? "Start work" : "Mark resolved";
  return (
    <div className={cn("rounded-xl border bg-card p-4", action.criticality === "CRITICAL" ? "border-red-500/40 ring-1 ring-red-500/20" : "border-border")}>
      <div className="flex flex-wrap items-center gap-2">
        <span className={cn("inline-flex items-center gap-1.5 rounded-full px-2 py-0.5 text-[10px] font-bold uppercase tracking-wide", crit?.chip)}>
          <span className={cn("h-1.5 w-1.5 rounded-full", crit?.dot)} aria-hidden="true" />
          {crit?.label[lang]}
        </span>
        {action.blocksProduction && (
          <span className="inline-flex items-center gap-1 rounded-full bg-red-500/10 px-2 py-0.5 text-[10px] font-semibold text-red-600 ring-1 ring-red-500/25">
            blocks production
          </span>
        )}
        {external && (
          <span className="inline-flex items-center gap-1 rounded-full bg-muted px-2 py-0.5 text-[10px] font-semibold text-muted-foreground ring-1 ring-border">
            <ExternalLink className="h-2.5 w-2.5" aria-hidden="true" /> external
          </span>
        )}
        <span className="ms-auto text-[10px] tabular-nums text-muted-foreground">impact {action.impactScore}</span>
      </div>
      <h4 className="pt-2 text-[14.5px] font-semibold leading-snug" dir="auto">{action.title}</h4>
      <p className="pt-1 text-[11.5px] italic leading-relaxed text-muted-foreground" dir="auto">{action.whyNow}</p>
      <div className="mt-3 space-y-1.5 rounded-lg bg-muted/60 p-3">
        <p className="text-[11px] font-semibold uppercase tracking-[0.08em] text-muted-foreground">Recommended resolution</p>
        <p className="text-[12.5px] leading-relaxed" dir="auto">{action.recommendedResolution}</p>
      </div>
      <div className="mt-3 flex flex-wrap items-center gap-3">
        <Button
          size="sm"
          className="press h-8 min-w-[44px] gap-1.5 rounded-lg text-[12px]"
          onClick={() => record && onStatus(record, primary)}
          disabled={busy || !record}
        >
          {primary === "IN_PROGRESS" ? <CirclePlay className="h-3.5 w-3.5" aria-hidden="true" /> : <CircleCheck className="h-3.5 w-3.5" aria-hidden="true" />}
          {primaryLabel}
        </Button>
        <p className="text-[11px] text-muted-foreground">
          Business impact: {action.businessImpact} · Owner: <span className="font-medium text-foreground/80">{action.ownerName}</span>
        </p>
      </div>
    </div>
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
          <Legend color="bg-primary" label="In progress" value={progressing} />
          <Legend color="bg-red-500" label="Blocked" value={blocked} />
          <Legend color="bg-border" label="Not started / unknown" value={notStarted} />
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
      <span className={cn("h-2 w-2 rounded-sm", color)} aria-hidden="true" />
      {label} <span className="font-semibold text-foreground/80 tabular-nums">{value}</span>
    </span>
  );
}

function Metric({ label, value, hint }: { label: string; value: string; hint: string }) {
  return (
    <div className="rounded-lg bg-muted/60 p-2.5">
      <p className="text-[11px] font-medium uppercase tracking-[0.08em] text-muted-foreground">{label}</p>
      <p className="text-[16px] font-semibold tabular-nums leading-tight">{value}</p>
      <p className="text-[10px] leading-tight text-muted-foreground/70">{hint}</p>
    </div>
  );
}

/* ================= blockers ================= */

function BlockerList({
  blockers,
  expanded,
  busy,
  onToggle,
  onUpdate,
}: {
  blockers: BlockerDetail[];
  expanded: Set<string>;
  busy: string | null;
  onToggle: (k: string) => void;
  onUpdate: (b: BlockerDetail, status: string) => void;
}) {
  const { lang } = useNexora();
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
                className="flex w-full items-start gap-2.5 px-3 py-2.5 text-start transition-colors hover:bg-muted/50 motion-reduce:transition-none"
              >
                <span className={cn("mt-1.5 h-2 w-2 shrink-0 rounded-full", crit?.dot)} aria-hidden="true" />
                <span className="min-w-0 flex-1">
                  <span className="flex flex-wrap items-center gap-1.5">
                    <span className={cn("rounded px-1.5 py-px text-[10px] font-bold uppercase tracking-wide", crit?.chip)}>{crit?.label[lang]}</span>
                    <span className="text-[10px] font-medium text-muted-foreground tabular-nums">impact {b.impactScore}</span>
                    {b.blocksProduction && (
                      <span className="rounded bg-red-500/10 px-1.5 py-px text-[10px] font-semibold text-red-600 ring-1 ring-red-500/25">blocks production</span>
                    )}
                    {b.externalDependency && <span className="text-[10px] text-muted-foreground">· external</span>}
                  </span>
                  <span className="block pt-0.5 text-[13.5px] font-medium leading-snug" dir="auto">{b.title}</span>
                </span>
                {isOpen ? <ChevronDown className="mt-1 h-3.5 w-3.5 shrink-0 text-muted-foreground" aria-hidden="true" /> : <ChevronRight className="mt-1 h-3.5 w-3.5 shrink-0 text-muted-foreground" aria-hidden="true" />}
              </button>
              <Expandable open={isOpen}>
                <div className="space-y-2.5 border-t border-border/70 px-3 py-3">
                  <p className="text-[12px] leading-relaxed text-muted-foreground" dir="auto">{b.detail}</p>
                  <div className="space-y-1.5 rounded-lg bg-muted/60 p-2.5">
                    <p className="text-[11px] font-semibold uppercase tracking-[0.08em] text-muted-foreground">Business impact</p>
                    <p className="text-[11.5px] leading-relaxed" dir="auto">{b.businessImpact}</p>
                  </div>
                  <div className="space-y-1.5 rounded-lg bg-muted/60 p-2.5">
                    <p className="text-[11px] font-semibold uppercase tracking-[0.08em] text-muted-foreground">Recommended resolution</p>
                    <p className="text-[11.5px] leading-relaxed" dir="auto">{b.recommendedResolution}</p>
                  </div>
                  <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[10.5px] text-muted-foreground">
                    <span>Owner: <span className="font-medium text-foreground/80">{b.ownerName}</span></span>
                    {b.milestoneName && <span>Milestone: <span className="font-medium text-foreground/80">{b.milestoneName}</span></span>}
                    <span className="ms-auto flex gap-1.5">
                      {b.status === "OPEN" && !b.externalDependency && (
                        <Button size="sm" variant="outline" className="press h-7 rounded px-2 text-[11px]" disabled={busy != null} onClick={() => onUpdate(b, "IN_PROGRESS")}>
                          {busy === b.key ? <Loader2 className="h-3 w-3 motion-safe:animate-spin" aria-hidden="true" /> : null}
                          Start work
                        </Button>
                      )}
                      <Button size="sm" variant="outline" className="press h-7 rounded px-2 text-[11px] text-emerald-600" disabled={busy != null} onClick={() => onUpdate(b, "RESOLVED")}>
                        {busy === b.key ? <Loader2 className="h-3 w-3 motion-safe:animate-spin" aria-hidden="true" /> : null}
                        Mark resolved
                      </Button>
                    </span>
                  </div>
                </div>
              </Expandable>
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
              className="w-full px-3 py-2.5 text-start transition-colors hover:bg-muted/50 motion-reduce:transition-none"
            >
              <div className="flex items-center gap-2">
                {isOpen ? <ChevronDown className="h-3.5 w-3.5 shrink-0 text-muted-foreground" aria-hidden="true" /> : <ChevronRight className="h-3.5 w-3.5 shrink-0 text-muted-foreground" aria-hidden="true" />}
                <span className="min-w-0 flex-1 truncate text-[13.5px] font-medium" dir="auto">{area.name}</span>
                <span className="shrink-0 text-[10.5px] text-muted-foreground tabular-nums">{verified}/{ms.filter((m) => m.status !== "NOT_APPLICABLE").length} verified</span>
              </div>
              <div className="flex items-center gap-2 ps-[22px] pt-1.5">
                <SegmentedBar verified={verified} implemented={implemented} progressing={progressing} blocked={blocked} unknown={other} className="flex-1" height="h-1" />
                <span className="shrink-0 text-[10px] text-muted-foreground tabular-nums">{ms.length} ms</span>
              </div>
            </button>
            <Expandable open={isOpen}>
              <div className="border-t border-border/70 py-1.5">
                <p className="px-3 pb-1.5 pt-1 text-[10.5px] leading-relaxed text-muted-foreground" dir="auto">{area.description}</p>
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
            </Expandable>
          </div>
        );
      })}
    </div>
  );
}

function MilestoneRow({ milestone: m, expanded, onToggle }: { milestone: MilestoneDetail; expanded: boolean; onToggle: () => void }) {
  const { lang } = useNexora();
  const meta = MILESTONE_STATUS_META[m.status];
  const doneTasks = m.tasks.filter((t) => t.status === "DONE").length;
  return (
    <div className="rounded-lg">
      <button
        type="button"
        onClick={onToggle}
        aria-expanded={expanded}
        className="flex w-full items-center gap-2 rounded-lg px-3 py-2.5 text-start transition-colors hover:bg-muted/50 motion-reduce:transition-none"
      >
        <span className="shrink-0" aria-hidden="true">{milestoneStatusIcon(m.status, "h-3.5 w-3.5")}</span>
        <span className="sr-only">{meta?.label[lang] ?? m.status}</span>
        <span className={cn("min-w-0 flex-1 truncate text-[13.5px]", m.status === "NOT_APPLICABLE" ? "text-muted-foreground/60 line-through decoration-muted-foreground/40" : "font-medium")} dir="auto">
          {m.name}
        </span>
        <span className="hidden shrink-0 text-[10px] text-muted-foreground sm:block">{m.ownerType === "HUMAN" ? "human" : m.ownerType === "JOINT" ? "joint" : "agent"}</span>
        {m.tasks.length > 0 && (
          <span className="shrink-0 text-[10px] text-muted-foreground tabular-nums">{doneTasks}/{m.tasks.length}</span>
        )}
        {expanded ? <ChevronDown className="h-3 w-3 shrink-0 text-muted-foreground" aria-hidden="true" /> : <ChevronRight className="h-3 w-3 shrink-0 text-muted-foreground" aria-hidden="true" />}
      </button>
      <Expandable open={expanded} className="ps-3">
        <MilestoneDetailCard milestone={m} />
      </Expandable>
    </div>
  );
}

function MilestoneDetailCard({ milestone: m }: { milestone: MilestoneDetail }) {
  const { lang } = useNexora();
  const meta = MILESTONE_STATUS_META[m.status];
  return (
    <div className="me-1 ms-3 space-y-3 border-s border-border/70 pb-3 pe-3 pt-1 ps-3">
      <div className="flex flex-wrap items-center gap-2">
        <span className={cn("rounded px-1.5 py-px text-[10px] font-semibold", meta?.chip)}>{meta?.label[lang]}</span>
        <span className="text-[10px] text-muted-foreground">weight {m.weight}</span>
        <span className="text-[10px] text-muted-foreground">owner: {m.ownerName}</span>
      </div>

      <p className="text-[11.5px] leading-relaxed text-muted-foreground" dir="auto">{m.objective}</p>

      {m.remainingWork && (
        <div className="rounded-lg border border-amber-500/30 bg-amber-500/5 px-2.5 py-2 text-[11.5px] leading-relaxed text-amber-700 dark:text-amber-300">
          <span className="font-semibold">Remaining work: </span>{m.remainingWork}
        </div>
      )}

      {m.acceptanceCriteria.length > 0 && (
        <div>
          <p className="pb-1 text-[11px] font-semibold uppercase tracking-[0.08em] text-muted-foreground">Acceptance criteria</p>
          <ul className="space-y-0.5">
            {m.acceptanceCriteria.map((ac, i) => (
              <li key={i} className="flex items-start gap-1.5 text-[11.5px] leading-relaxed" dir="auto">
                <CircleDot className="mt-1 h-2.5 w-2.5 shrink-0 text-muted-foreground/60" aria-hidden="true" />
                {ac}
              </li>
            ))}
          </ul>
        </div>
      )}

      {m.tasks.length > 0 && (
        <div>
          <p className="pb-1 text-[11px] font-semibold uppercase tracking-[0.08em] text-muted-foreground">Tasks</p>
          <ul className="space-y-0.5">
            {m.tasks.map((t, i) => (
              <li key={i} className="flex items-center gap-1.5 text-[11.5px]">
                <span className={cn(
                  "h-1.5 w-1.5 shrink-0 rounded-full",
                  t.status === "DONE" ? "bg-emerald-500" : t.status === "IN_PROGRESS" ? "bg-primary" : t.status === "BLOCKED" ? "bg-red-500" : "bg-border"
                )} aria-hidden="true" />
                <span className={cn(t.status === "DONE" ? "text-muted-foreground" : "")} dir="auto">{t.title}</span>
                {t.status === "NOT_STARTED" && <span className="text-[10px] text-muted-foreground/60">· not started</span>}
                {t.status === "BLOCKED" && <span className="text-[10px] text-red-500">· blocked</span>}
              </li>
            ))}
          </ul>
        </div>
      )}

      {m.dependencies.length > 0 && (
        <div className="flex flex-wrap items-center gap-1">
          <span className="text-[11px] font-semibold uppercase tracking-[0.08em] text-muted-foreground">Depends on:</span>
          {m.dependencies.map((d) => (
            <code key={d} className="rounded bg-muted px-1 py-px font-mono text-[10px] text-muted-foreground">{d}</code>
          ))}
        </div>
      )}

      {m.blockers.length > 0 && (
        <div className="flex flex-wrap items-center gap-1.5">
          <span className="text-[11px] font-semibold uppercase tracking-[0.08em] text-red-500">Blockers:</span>
          {m.blockers.map((b) => (
            <span key={b.key} className="rounded bg-red-500/10 px-1.5 py-px text-[10px] font-medium text-red-600 ring-1 ring-red-500/25">{b.title}</span>
          ))}
        </div>
      )}

      {m.evidence.length > 0 && (
        <div>
          <p className="pb-1 text-[11px] font-semibold uppercase tracking-[0.08em] text-muted-foreground">Evidence</p>
          <div className="space-y-1.5">
            {m.evidence.map((e, i) => (
              <div key={i} className={cn("rounded-lg border px-2.5 py-2", e.status === "OUTDATED" ? "border-dashed border-muted-foreground/40 bg-muted/30 opacity-75" : "border-border/70 bg-muted/40")}>
                <div className="flex flex-wrap items-center gap-1.5">
                  <span className={cn(
                    "rounded px-1 py-px text-[10px] font-bold uppercase tracking-wide",
                    e.result === "PASS" ? "bg-emerald-500/10 text-emerald-700 dark:text-emerald-300" : e.result === "FAIL" ? "bg-red-500/10 text-red-600" : "bg-amber-500/10 text-amber-700 dark:text-amber-300"
                  )}>{resultLabel(e.result, lang)}</span>
                  <span className="text-[11px] font-medium" dir="auto">{e.title}</span>
                  {e.status === "OUTDATED" && <span className="rounded bg-muted px-1 py-px text-[10px] font-semibold uppercase text-muted-foreground ring-1 ring-border">stale</span>}
                  <span className="ms-auto text-[10px] text-muted-foreground/70">{e.environment} · {timeAgo(e.recordedAt, lang)}{e.commit ? ` · ${e.commit}` : ""}</span>
                </div>
                <p className="pt-0.5 text-[10.5px] leading-relaxed text-muted-foreground">{e.whatWasChecked}</p>
                {e.reference && <p className="pt-0.5 font-mono text-[10px] text-muted-foreground/70">{e.reference}</p>}
              </div>
            ))}
          </div>
        </div>
      )}

      {m.verifications.length > 0 && (
        <div>
          <p className="pb-1 text-[11px] font-semibold uppercase tracking-[0.08em] text-muted-foreground">Independent verifications</p>
          <div className="space-y-1">
            {m.verifications.map((v, i) => (
              <div key={i} className="flex items-start gap-1.5 text-[11px] leading-relaxed">
                <ProbeChip result={v.result} />
                <span className="min-w-0 flex-1" dir="auto">
                  <span className="font-mono text-[10px] text-muted-foreground">{v.probeKey}</span> — {v.whatWasChecked}
                  {v.detail && <span className="block text-[10px] text-muted-foreground/70">{v.detail}</span>}
                </span>
                <span className="shrink-0 text-[10px] text-muted-foreground/60">{timeAgo(v.createdAt, lang)}</span>
              </div>
            ))}
          </div>
        </div>
      )}

      {m.history.length > 0 && (
        <div>
          <p className="flex items-center gap-1 pb-1 text-[11px] font-semibold uppercase tracking-[0.08em] text-muted-foreground">
            <History className="h-3 w-3" aria-hidden="true" /> Status history
          </p>
          <div className="space-y-0.5">
            {m.history.map((h, i) => (
              <p key={i} className="text-[10.5px] leading-relaxed text-muted-foreground">
                <span className="font-medium text-foreground/75">{shortStatus(h.toStatus, lang)}</span> ← {shortStatus(h.fromStatus, lang)} · {h.reason} <span className="text-muted-foreground/60">({h.actor}, {timeAgo(h.createdAt, lang)})</span>
              </p>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}

function shortStatus(s: string, lang: Lang) {
  return MILESTONE_STATUS_META[s as keyof typeof MILESTONE_STATUS_META]?.label[lang] ?? s;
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
  const { lang } = useNexora();
  const approvalGate = detail.gates.find((g) => g.requiresHumanApproval);
  const approved = approvalGate?.approvedAt != null;
  const unmet = detail.gates.filter((g) => g.mandatory && g.status !== "PASS" && g.status !== "NOT_APPLICABLE" && !g.requiresHumanApproval);

  return (
    <div className="space-y-2">
      {!approved && unmet.length > 0 && (
        <div className="rounded-lg border border-red-500/30 bg-red-500/5 px-3 py-3">
          <p className="flex items-center gap-1.5 text-[12px] font-semibold text-red-700 dark:text-red-300">
            <Lock className="h-3.5 w-3.5" aria-hidden="true" /> Not production ready — {unmet.length} mandatory gate{unmet.length === 1 ? "" : "s"} unmet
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
            <div key={g.key} className={cn("flex items-start gap-2.5 px-3 py-2.5", i > 0 && "border-t border-border/60")}>
              <Icon className={cn("mt-0.5 h-3.5 w-3.5 shrink-0", meta?.text)} aria-hidden="true" />
              <div className="min-w-0 flex-1">
                <div className="flex flex-wrap items-center gap-1.5">
                  <span className="text-[13.5px] font-medium" dir="auto">{g.name}</span>
                  {!g.mandatory && <span className="text-[10px] text-muted-foreground">optional</span>}
                  {g.requiresHumanApproval && <span className="rounded bg-secondary px-1.5 py-px text-[10px] font-semibold uppercase tracking-wide text-secondary-foreground ring-1 ring-foreground/15">human</span>}
                </div>
                <p className="text-[10.5px] leading-relaxed text-muted-foreground">{g.description}</p>
                {g.note && <p className="pt-0.5 text-[10.5px] leading-relaxed text-muted-foreground/80">{g.note}</p>}
                {g.approvedBy && (
                  <p className="pt-0.5 text-[10.5px] font-medium text-emerald-600">Approved by {g.approvedBy} · {timeAgo(g.approvedAt, lang)}</p>
                )}
              </div>
              <span className={cn("shrink-0 rounded px-1.5 py-0.5 text-[10px] font-semibold", meta?.chip)}>{meta?.label[lang]}</span>
            </div>
          );
        })}
      </div>

      {approvalGate && (
        approved ? (
          <div className="flex items-center gap-2 rounded-lg border border-emerald-500/40 bg-emerald-500/5 px-3 py-3 text-[12px] text-emerald-700 dark:text-emerald-300">
            <CircleCheck className="h-4 w-4" aria-hidden="true" />
            Release approved by <strong>{approvalGate.approvedBy}</strong> · {timeAgo(approvalGate.approvedAt, lang)}
          </div>
        ) : (
          <Button
            size="sm"
            className="press h-8 w-full gap-1.5 rounded-lg text-[12px]"
            onClick={onApprove}
            disabled={!readyToApprove}
            title={readyToApprove ? "Record the human release approval" : "Locked until all mandatory gates PASS"}
          >
            {readyToApprove ? <ShieldCheck className="h-3.5 w-3.5" aria-hidden="true" /> : <Lock className="h-3.5 w-3.5" aria-hidden="true" />}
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
  const { lang } = useNexora();
  if (items.length === 0) {
    return <EmptyState compact title={lang === "ar" ? "لا يوجد نشاط بعد" : "No activity yet"} />;
  }
  return (
    <div className="rounded-xl border bg-card px-3 py-2">
      {items.slice(0, 15).map((a, i) => {
        const Icon = KIND_ICON[a.kind] ?? History;
        return (
          <div key={i} className={cn("flex items-start gap-2.5 py-2.5", i > 0 && "border-t border-border/50")}>
            <Icon className="mt-0.5 h-3.5 w-3.5 shrink-0 text-muted-foreground" aria-hidden="true" />
            <div className="min-w-0 flex-1">
              <p className="text-[13.5px] font-medium leading-snug" dir="auto">{a.title}</p>
              {a.detail && <p className="text-[10.5px] leading-relaxed text-muted-foreground" dir="auto">{a.detail}</p>}
              <p className="text-[10px] text-muted-foreground/70">{a.actor} · {timeAgo(a.createdAt, lang)}</p>
            </div>
          </div>
        );
      })}
    </div>
  );
}
