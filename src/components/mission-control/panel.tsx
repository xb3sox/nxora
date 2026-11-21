"use client";

import * as React from "react";
import { cn } from "@/lib/utils";
import { api } from "@/lib/api-client";
import { useNexora } from "@/lib/store";
import { langMeta, localDigits } from "@/lib/i18n";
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
  productStatusLabel, mcEyebrowClass, arNoun,
} from "./shared";
import { MC_REFRESH_EVENT, useMissionControlDetail, useMissionControlErrors } from "./use-mission-control";
import type { McErrorsPayload } from "./use-mission-control";
import type { DetailPayload, MilestoneDetail, AreaDetail, BlockerDetail, VerifyResponse, ReconcileResponse } from "./types";

/* ---------------- bilingual chrome (D24 — MC is on the product surface) ----------------
   The delivery manifest itself (milestone/gate/blocker text) is authored
   English by design; every piece of chrome the user reads or presses is
   bilingual, and server-provided text renders through dir="auto". */

const L = {
  runVerification: { en: "Run verification", ar: "تشغيل التحقق" },
  reconcile: { en: "Reconcile", ar: "مطابقة" },
  retry: { en: "Retry", ar: "إعادة المحاولة" },
  somethingWrong: { en: "Something went wrong", ar: "حدث خطأ ما" },
  cancel: { en: "Cancel", ar: "إلغاء" },
  verifiedWord: { en: "verified", ar: "مُتحقَّق" },
  deliveryWord: { en: "delivery", ar: "التسليم" },
  codeWord: { en: "code", ar: "الكود" },
  reconciledWord: { en: "reconciled", ar: "آخر مطابقة" },
  driftBanner: {
    en: "Agent actions happened in the product since the last reconciliation. Run “Reconcile” to confirm Mission Control still reflects reality.",
    ar: "حدثت إجراءات وكيل في المنتج منذ آخر مطابقة. شغّل «مطابقة» للتأكد من أن مركز التحكم ما يزال يعكس الواقع.",
  },
  whereWeAre: { en: "Where we are — four independent dimensions", ar: "أين نحن — أربعة أبعاد مستقلة" },
  whatIsBlocking: { en: "What is blocking — ranked by impact", ar: "ما الذي يعيق — مرتّب حسب الأثر" },
  openCount: { en: "open", ar: "مفتوحة" },
  whatRemains: { en: "What remains — roadmap by area", ar: "ما تبقّى — خطة العمل حسب المجال" },
  whatsNext: { en: "What's next", ar: "الخطوة التالية" },
  oneAction: { en: "one action · highest impact", ar: "إجراء واحد · أعلى أثر" },
  readinessHeading: { en: "Production readiness — release gates", ar: "جاهزية الإنتاج — بوابات الإطلاق" },
  recentActivity: { en: "Recent activity", ar: "النشاط الأخير" },
  errorLog: { en: "Error log", ar: "سجل الأخطاء" },
  errorLogEmpty: { en: "No errors recorded — the ring buffer is empty.", ar: "لا أخطاء مسجّلة — المخزن المؤقت فارغ." },
  errorLogLoading: { en: "Loading error log…", ar: "جارٍ تحميل سجل الأخطاء…" },
  errorKindApi: { en: "server", ar: "خادم" },
  errorKindClient: { en: "browser", ar: "متصفح" },
  errorIn24h: { en: "in 24h", ar: "في ٢٤ ساعة" },
  errorKept: { en: "kept", ar: "محفوظة" },
  approveTitle: { en: "Record production release approval", ar: "تسجيل موافقة إطلاق الإنتاج" },
  approvePlaceholder: {
    en: "Optional note — e.g. approved for private deployment v1.0",
    ar: "ملاحظة اختيارية — مثلًا: اعتُمد للنشر الخاص v1.0",
  },
  approveNoteAria: { en: "Approval note (optional)", ar: "ملاحظة الموافقة (اختيارية)" },
  approveRelease: { en: "Approve release", ar: "اعتماد الإطلاق" },
  noOpenBlockersNext: {
    en: "No open blockers. Next: verify all mandatory release gates hold.",
    ar: "لا معطّلات مفتوحة. التالي: تحقّق من ثبات جميع بوابات الإطلاق الإلزامية.",
  },
  blocksProduction: { en: "blocks production", ar: "يعيق الإنتاج" },
  external: { en: "external", ar: "خارجي" },
  impact: { en: "impact", ar: "الأثر" },
  startWork: { en: "Start work", ar: "ابدأ العمل" },
  markResolved: { en: "Mark resolved", ar: "وضع كمحلول" },
  recommendedResolution: { en: "Recommended resolution", ar: "الحل المقترح" },
  businessImpact: { en: "Business impact", ar: "الأثر على الأعمال" },
  businessImpactWord: { en: "Business impact:", ar: "الأثر على الأعمال:" },
  owner: { en: "Owner:", ar: "المسؤول:" },
  milestoneWord: { en: "Milestone:", ar: "المرحلة:" },
  deliveryVsVerification: { en: "Delivery vs verification", ar: "التسليم مقابل التحقق" },
  milestones: { en: "milestones", ar: "مراحل" },
  notApplicableShort: { en: "n/a", ar: "غير منطبق" },
  legendVerified: { en: "Verified", ar: "مُتحقَّق" },
  legendUnverified: { en: "Unverified", ar: "غير مُتحقَّق" },
  legendInProgress: { en: "In progress", ar: "قيد التنفيذ" },
  legendBlocked: { en: "Blocked", ar: "معطَّل" },
  legendNotStarted: { en: "Not started / unknown", ar: "لم تبدأ / غير معروف" },
  metricDelivery: { en: "Delivery", ar: "التسليم" },
  metricVerification: { en: "Verification", ar: "التحقق" },
  metricReadiness: { en: "Readiness", ar: "الجاهزية" },
  hintDelivery: { en: "weighted scope implemented", ar: "النطاق المُنفَّذ موزونًا" },
  hintVerification: { en: "evidence-backed portion", ar: "الجزء المدعوم بالأدلة" },
  hintReadiness: { en: "mandatory gates passed", ar: "بوابات إلزامية مجتازة" },
  evidenceConfidence: { en: "Evidence confidence", ar: "الثقة في الأدلة" },
  noOpenBlockers: { en: "No open blockers.", ar: "لا معطّلات مفتوحة." },
  verifiedSuffix: { en: "verified", ar: "مُتحقَّق" },
  msSuffix: { en: "ms", ar: "مراحل" },
  human: { en: "human", ar: "بشري" },
  joint: { en: "joint", ar: "مشترك" },
  agentWord: { en: "agent", ar: "وكيل" },
  weight: { en: "weight", ar: "الوزن" },
  ownerWord: { en: "owner:", ar: "المسؤول:" },
  remainingWork: { en: "Remaining work:", ar: "العمل المتبقي:" },
  acceptanceCriteria: { en: "Acceptance criteria", ar: "معايير القبول" },
  tasks: { en: "Tasks", ar: "المهام" },
  notStartedLower: { en: "not started", ar: "لم تبدأ" },
  blockedLower: { en: "blocked", ar: "معطَّلة" },
  dependsOn: { en: "Depends on:", ar: "تعتمد على:" },
  blockersWord: { en: "Blockers:", ar: "المعطّلات:" },
  evidence: { en: "Evidence", ar: "الأدلة" },
  stale: { en: "stale", ar: "متقادم" },
  independentVerifications: { en: "Independent verifications", ar: "تحققات مستقلة" },
  statusHistory: { en: "Status history", ar: "سجل الحالة" },
  fromWord: { en: "from", ar: "من" },
  toWord: { en: "to", ar: "إلى" },
  optional: { en: "optional", ar: "اختيارية" },
  humanGate: { en: "human", ar: "بشري" },
  approvedBy: { en: "Approved by", ar: "اعتمدها" },
  releaseApprovedBy: { en: "Release approved by", ar: "اعتمد الإطلاق" },
  approveReadyBtn: { en: "Approve production release (human decision)", ar: "اعتماد إطلاق الإنتاج (قرار بشري)" },
  approveLockedBtn: { en: "Release approval locked until all gates PASS", ar: "موافقة الإطلاق مقفلة حتى اجتياز جميع البوابات" },
  approveReadyTitle: { en: "Record the human release approval", ar: "تسجيل الموافقة البشرية على الإطلاق" },
  approveLockedTitle: { en: "Locked until all mandatory gates PASS", ar: "مقفلة حتى اجتياز جميع البوابات الإلزامية" },
} as const;

function lt(map: (typeof L)[keyof typeof L], lang: Lang): string {
  return map[lang];
}

/** Localized percent — Arabic-Indic digits with the Arabic percent sign (٪),
 *  never a Latin % beside Arabic digits (same contract as deal-room/inbox). */
function pct(lang: Lang, n: number | string): string {
  return `${localDigits(lang, n)}${lang === "ar" ? "٪" : "%"}`;
}

const BLOCKER_STATUS: Record<string, { en: string; ar: string }> = {
  IN_PROGRESS: { en: "in progress", ar: "قيد العمل" },
  RESOLVED: { en: "resolved", ar: "محلول" },
  WAIVED: { en: "waived", ar: "متنازل عنه" },
};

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

  // Expand/collapse is driven from render-time adjustment (react-hooks v7
  // set-state-in-effect: no setState in the effect body): content lazy-mounts
  // the moment `open` first flips true, and the panel collapses in the same
  // commit when it flips false. The effect below only owns the double-rAF
  // expand timing.
  const [prevOpen, setPrevOpen] = React.useState(false);
  if (open !== prevOpen) {
    setPrevOpen(open);
    if (open) setMounted(true);
    else setShown(false);
  }

  React.useEffect(() => {
    if (!open) return;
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
  const errorFeed = useMissionControlErrors(open);
  const lang = useNexora((s) => s.lang);
  const ar = lang === "ar";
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
        title: ar
          ? `اكتمل التحقق — اجتاز ${localDigits(lang, s.passed)}/${localDigits(lang, s.total)} من الفحوص`
          : `Verification complete — ${s.passed}/${s.total} probes passed`,
        description: [
          s.failed > 0 ? (ar ? `${localDigits(lang, s.failed)} فشل` : `${s.failed} failed`) : null,
          s.regressions.length > 0 ? (ar ? `أُعيد فتح ${localDigits(lang, s.regressions.length)} تراجع` : `${s.regressions.length} regression(s) reopened`) : null,
          s.promotions.length > 0 ? (ar ? `${localDigits(lang, s.promotions.length)} مرحلة مُتحقَّقة حديثًا` : `${s.promotions.length} milestone(s) newly verified`) : null,
        ]
          .filter(Boolean)
          .join(" · "),
        variant: s.failed > 0 || s.regressions.length > 0 ? "destructive" : "default",
      });
      bump();
    } catch (e) {
      toast({ title: ar ? "فشل التحقق" : "Verification failed", description: e instanceof Error ? e.message : String(e), variant: "destructive" });
    } finally {
      setVerifying(false);
    }
  };

  const runReconcile = async () => {
    setReconciling(true);
    try {
      const res = await api<ReconcileResponse>("/api/mission-control/reconcile", { method: "POST" });
      toast({
        title: res.codeChanged
          ? ar ? "تمت المطابقة — تغيّر الكود منذ آخر جولة" : "Reconciled — code changed since last pass"
          : ar ? "تمت المطابقة — لا انحراف في الكود" : "Reconciled — no code drift",
        description: [
          res.codeChanged ? (ar ? `تغيّر ${localDigits(lang, res.changedFiles.length)} ملفًا مراقبًا` : `${res.changedFiles.length} watched file(s) changed`) : null,
          res.evidenceStaled > 0 ? (ar ? `أُشّر ${localDigits(lang, res.evidenceStaled)} دليلًا كمتقادم` : `${res.evidenceStaled} evidence marked stale`) : null,
          res.milestonesReopened.length > 0 ? (ar ? `أُعيد فتح: ${res.milestonesReopened.join("، ")}` : `reopened: ${res.milestonesReopened.join(", ")}`) : null,
          res.auditDrift > 0 ? (ar ? `رُصد ${localDigits(lang, res.auditDrift)} أحداثًا منتجية جديدة` : `${res.auditDrift} new product event(s) noted`) : null,
        ]
          .filter(Boolean)
          .join(" · "),
      });
      bump();
    } catch (e) {
      toast({ title: ar ? "فشلت المطابقة" : "Reconcile failed", description: e instanceof Error ? e.message : String(e), variant: "destructive" });
    } finally {
      setReconciling(false);
    }
  };

  const updateBlocker = async (b: BlockerDetail, status: string) => {
    setBlockerBusy(b.key);
    try {
      await api(`/api/mission-control/blockers/${b.key}`, { method: "PATCH", json: { status } });
      toast({
        title:
          status === "RESOLVED"
            ? ar ? "تم حل المعطّل" : "Blocker resolved"
            : ar
              ? `المعطّل وُضع كـ ${BLOCKER_STATUS[status]?.ar ?? status}`
              : `Blocker marked ${BLOCKER_STATUS[status]?.en ?? status.toLowerCase().replace("_", " ")}`,
      });
      bump();
    } catch (e) {
      toast({ title: ar ? "فشل التحديث" : "Update failed", description: e instanceof Error ? e.message : String(e), variant: "destructive" });
    } finally {
      setBlockerBusy(null);
    }
  };

  const approveRelease = async () => {
    const approvalGate = detail?.gates.find((g) => g.requiresHumanApproval);
    if (!approvalGate) return;
    try {
      await api(`/api/mission-control/gates/${approvalGate.key}/approve`, { method: "POST", json: { note: approveNote } });
      toast({
        title: ar ? "سُجّلت موافقة الإطلاق" : "Release approval recorded",
        description: ar ? "قرار إطلاق الإنتاج أصبح الآن مسجّلًا." : "The production release decision is now on record.",
      });
      setApproveOpen(false);
      setApproveNote("");
      bump();
    } catch (e) {
      toast({ title: ar ? "رُفضت الموافقة" : "Approval rejected", description: e instanceof Error ? e.message : String(e), variant: "destructive" });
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
        dir={rtl ? "rtl" : "ltr"}
        // RTL: side panels anchor to the visual left when reading right-to-left,
        // and the content column inherits the reading direction (D24).
        side={rtl ? "left" : "right"}
        className="w-full! gap-0 overflow-hidden p-0 sm:max-w-[560px]!"
        data-testid="mc-panel"
      >
        <SheetHeader className="shrink-0 border-b border-border bg-card/60 px-5 pb-4 pt-4">
          <SheetTitle className="flex items-center gap-2.5 text-start">
            <Radar className="h-4 w-4 text-foreground/60" aria-hidden="true" />
            <span dir="ltr" className="text-[14.5px] font-semibold tracking-[0.08em]">MISSION CONTROL</span>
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
                      {lt(L.verifiedWord, lang)} <span className="tabular-nums">{pct(lang, detail.dimensions.verification.percent)}</span>
                    </span>
                    <span className="text-border">·</span>
                    <span>{lt(L.deliveryWord, lang)} <span className="tabular-nums">{pct(lang, detail.dimensions.delivery.percent)}</span></span>
                    <span className="text-border">·</span>
                    <span>{lt(L.codeWord, lang)} <code dir="ltr" className="rounded bg-muted px-1 font-mono text-[10px]">{prod.codeVersion ?? "—"}</code></span>
                    <span className="text-border">·</span>
                    <span>{lt(L.reconciledWord, lang)} {timeAgo(prod.lastReconciledAt, lang)}</span>
                    {detail.auditDrift ? (
                      <>
                        <span className="text-border">·</span>
                        <span className="font-medium text-amber-600">
                          {ar
                            ? `${detail.auditDrift === 1 ? "حدث منتج جديد" : `${localDigits(lang, detail.auditDrift)} ${arNoun(detail.auditDrift, "حدث منتج جديد", "أحداث منتج جديدة", "حدثًا منتجًا")}`} منذ — يُنصح بالمراجعة`
                            : `${detail.auditDrift} new product event${detail.auditDrift === 1 ? "" : "s"} since — review suggested`}
                        </span>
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
              {lt(L.runVerification, lang)}
            </Button>
            <Button size="sm" variant="ghost" className="press h-8 gap-1.5 rounded-md text-[12px]" onClick={runReconcile} disabled={reconciling}>
              {reconciling ? <Loader2 className="h-3 w-3 motion-safe:animate-spin" aria-hidden="true" /> : <RefreshCcw className="h-3 w-3" aria-hidden="true" />}
              {lt(L.reconcile, lang)}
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
            {error && !detail && <ErrorState message={error} onRetry={refresh} retryLabel={lt(L.retry, lang)} title={lt(L.somethingWrong, lang)} />}
            {detail && (
              <>
                {detail.auditDrift > 0 && (
                  <div className="flex items-start gap-2 rounded-lg border border-amber-500/30 bg-amber-500/5 px-3 py-2.5 text-[11.5px] leading-relaxed text-amber-700 dark:text-amber-300">
                    <TriangleAlert className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                    {lt(L.driftBanner, lang)}
                  </div>
                )}

                {/* 1 — WHERE ARE WE */}
                <section className="space-y-3">
                  <SectionHeading>{lt(L.whereWeAre, lang)}</SectionHeading>
                  <ProgressBar detail={detail} />
                </section>

                {/* 2 — WHAT IS BLOCKING */}
                <section className="space-y-3">
                  <SectionHeading right={<span className="text-[10.5px] text-muted-foreground">{localDigits(lang, detail.blockers.filter((b) => b.status === "OPEN" || b.status === "IN_PROGRESS").length)} {lt(L.openCount, lang)}</span>}>
                    {lt(L.whatIsBlocking, lang)}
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
                  <SectionHeading>{lt(L.whatRemains, lang)}</SectionHeading>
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
                  <SectionHeading right={<span className="text-[10.5px] text-muted-foreground">{lt(L.oneAction, lang)}</span>}>
                    {lt(L.whatsNext, lang)}
                  </SectionHeading>
                  <NextActionCard
                    action={detail.nextAction}
                    blockers={detail.blockers}
                    busy={blockerBusy != null}
                    onStatus={(b, status) => updateBlocker(b, status)}
                  />
                </section>

                <section className="space-y-3">
                  <SectionHeading>{lt(L.readinessHeading, lang)}</SectionHeading>
                  <GatesSection
                    detail={detail}
                    readyToApprove={readyToApprove}
                    onApprove={() => setApproveOpen(true)}
                  />
                </section>

                <section className="space-y-3">
                  <SectionHeading>{lt(L.recentActivity, lang)}</SectionHeading>
                  <ActivityList items={detail.activity} />
                </section>

                <section className="space-y-3">
                  <SectionHeading
                    right={
                      errorFeed ? (
                        <span className="text-[10.5px] text-muted-foreground">
                          <span className={errorFeed.summary.last24h > 0 ? "font-semibold text-red-600 dark:text-red-400" : ""}>
                            {localDigits(lang, errorFeed.summary.last24h)} {lt(L.errorIn24h, lang)}
                          </span>
                          {" · "}{lt(L.errorKept, lang)} {localDigits(lang, errorFeed.summary.kept)}/{localDigits(lang, errorFeed.summary.cap)}
                        </span>
                      ) : undefined
                    }
                  >
                    {lt(L.errorLog, lang)}
                  </SectionHeading>
                  <ErrorFeed data={errorFeed} />
                </section>
              </>
            )}
          </div>
        </div>

        {/* Human approval dialog */}
        <Dialog open={approveOpen} onOpenChange={setApproveOpen}>
          <DialogContent className="sm:max-w-md" dir={rtl ? "rtl" : "ltr"}>
            <DialogHeader>
              <DialogTitle className="text-[15px]">{lt(L.approveTitle, lang)}</DialogTitle>
              <DialogDescription className="text-[12.5px]">
                {ar ? (
                  <>هذا يسجّل <strong>{prod ? "قرارك" : "قرار مالكي المنتج"}</strong> البشري بإطلاق المنتج إلى بيئة الإنتاج. يجب أن تكون جميع البوابات الإلزامية ناجحة مسبقًا. لا يمكن لوكيل البناء منح هذه الموافقة.</>
                ) : (
                  <>This records <strong>{prod ? "your" : "the product owners'"}</strong> human decision to release to production. All mandatory gates must already be PASS. The building agent cannot grant this approval.</>
                )}
              </DialogDescription>
            </DialogHeader>
            <Input
              value={approveNote}
              onChange={(e) => setApproveNote(e.target.value)}
              placeholder={lt(L.approvePlaceholder, lang)}
              aria-label={lt(L.approveNoteAria, lang)}
              dir="auto"
              className="h-9 text-[13px]"
            />
            <DialogFooter>
              <Button variant="ghost" size="sm" onClick={() => setApproveOpen(false)}>{lt(L.cancel, lang)}</Button>
              <Button size="sm" className="press" onClick={approveRelease} disabled={!readyToApprove}>
                <ShieldCheck className="h-3.5 w-3.5" aria-hidden="true" />
                {lt(L.approveRelease, lang)}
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
  const ar = lang === "ar";
  if (!action) {
    return (
      <div className="rounded-lg border border-emerald-500/30 bg-emerald-500/5 px-4 py-3 text-[12.5px] text-emerald-700 dark:text-emerald-300" dir="auto">
        {lt(L.noOpenBlockersNext, lang)}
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
  const primaryLabel = primary === "IN_PROGRESS" ? lt(L.startWork, lang) : lt(L.markResolved, lang);
  return (
    <div className={cn("rounded-xl border bg-card p-4", action.criticality === "CRITICAL" ? "border-red-500/40 ring-1 ring-red-500/20" : "border-border")}>
      <div className="flex flex-wrap items-center gap-2">
        <span className={cn("inline-flex items-center gap-1.5 rounded-full px-2 py-0.5 text-[10px] font-bold", ar ? "font-arabic" : "uppercase tracking-wide", crit?.chip)}>
          <span className={cn("h-1.5 w-1.5 rounded-full", crit?.dot)} aria-hidden="true" />
          {crit?.label[lang]}
        </span>
        {action.blocksProduction && (
          <span className="inline-flex items-center gap-1 rounded-full bg-red-500/10 px-2 py-0.5 text-[10px] font-semibold text-red-600 ring-1 ring-red-500/25">
            {lt(L.blocksProduction, lang)}
          </span>
        )}
        {external && (
          <span className="inline-flex items-center gap-1 rounded-full bg-muted px-2 py-0.5 text-[10px] font-semibold text-muted-foreground ring-1 ring-border">
            <ExternalLink className="h-2.5 w-2.5" aria-hidden="true" /> {lt(L.external, lang)}
          </span>
        )}
        <span className="ms-auto text-[10px] tabular-nums text-muted-foreground">{lt(L.impact, lang)} {localDigits(lang, action.impactScore)}</span>
      </div>
      <h4 className="pt-2 text-[14.5px] font-semibold leading-snug" dir="auto">{action.title}</h4>
      <p className="pt-1 text-[11.5px] italic leading-relaxed text-muted-foreground" dir="auto">{action.whyNow}</p>
      <div className="mt-3 space-y-1.5 rounded-lg bg-muted/60 p-3">
        <p className={mcEyebrowClass(lang)}>{lt(L.recommendedResolution, lang)}</p>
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
          {lt(L.businessImpactWord, lang)} <span dir="auto">{action.businessImpact}</span> · {lt(L.owner, lang)} <span className="font-medium text-foreground/80">{action.ownerName}</span>
        </p>
      </div>
    </div>
  );
}

/* ================= progress ================= */

function ProgressBar({ detail }: { detail: DetailPayload }) {
  const { lang } = useNexora();
  const ar = lang === "ar";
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
          <p className="text-[12px] font-medium">{lt(L.deliveryVsVerification, lang)}</p>
          <p className="text-[11px] text-muted-foreground tabular-nums">
            {localDigits(lang, verified + implemented + progressing + blocked + notStarted)} {ar ? arNoun(verified + implemented + progressing + blocked + notStarted, "مرحلة", "مراحل", "مرحلة") : lt(L.milestones, lang)}{na > 0 ? (ar ? ` · ${localDigits(lang, na)} ${lt(L.notApplicableShort, lang)}` : ` · ${na} n/a`) : ""}
          </p>
        </div>
        <SegmentedBar verified={verified} implemented={implemented} progressing={progressing} blocked={blocked} unknown={notStarted} height="h-2" />
        <div className="flex flex-wrap gap-x-4 gap-y-1 pt-2 text-[10.5px] text-muted-foreground">
          <Legend color="bg-emerald-500" label={lt(L.legendVerified, lang)} value={localDigits(lang, verified)} />
          <Legend color="bg-amber-500" label={lt(L.legendUnverified, lang)} value={localDigits(lang, implemented)} />
          <Legend color="bg-primary" label={lt(L.legendInProgress, lang)} value={localDigits(lang, progressing)} />
          <Legend color="bg-red-500" label={lt(L.legendBlocked, lang)} value={localDigits(lang, blocked)} />
          <Legend color="bg-border" label={lt(L.legendNotStarted, lang)} value={localDigits(lang, notStarted)} />
        </div>
      </div>
      <Separator />
      <div className="grid grid-cols-3 gap-3">
        <Metric label={lt(L.metricDelivery, lang)} value={pct(lang, d.delivery.percent)} hint={lt(L.hintDelivery, lang)} />
        <Metric label={lt(L.metricVerification, lang)} value={pct(lang, d.verification.percent)} hint={lt(L.hintVerification, lang)} />
        <Metric
          label={lt(L.metricReadiness, lang)}
          value={`${localDigits(lang, detail.gates.filter((g) => g.mandatory && g.status !== "NOT_APPLICABLE" && g.status === "PASS").length)}/${localDigits(lang, detail.gates.filter((g) => g.mandatory && g.status !== "NOT_APPLICABLE").length)}`}
          hint={lt(L.hintReadiness, lang)}
        />
      </div>
      <div className="flex items-center justify-between rounded-lg bg-muted/60 px-3 py-2">
        <div>
          <p className="text-[11px] font-medium text-muted-foreground">{lt(L.evidenceConfidence, lang)}</p>
          <p className="text-[10.5px] text-muted-foreground" dir="auto">{d.confidence.detail}</p>
        </div>
        <span className={cn(
          "text-[16px] font-semibold tabular-nums",
          d.confidence.percent >= 70 ? "text-emerald-600" : d.confidence.percent >= 40 ? "text-amber-600" : "text-red-600"
        )}>
          {pct(lang, d.confidence.percent)}
        </span>
      </div>
    </div>
  );
}

function Legend({ color, label, value }: { color: string; label: string; value: number | string }) {
  const { lang } = useNexora();
  return (
    <span className={cn("inline-flex items-center gap-1.5", lang === "ar" && "font-arabic")}>
      <span className={cn("h-2 w-2 rounded-sm", color)} aria-hidden="true" />
      {label} <span className="font-semibold text-foreground/80 tabular-nums">{value}</span>
    </span>
  );
}

function Metric({ label, value, hint }: { label: string; value: string; hint: string }) {
  const { lang } = useNexora();
  return (
    <div className="rounded-lg bg-muted/60 p-2.5">
      {/* AR drops uppercase + tracking (they break ligatures) — mcEyebrowClass. */}
      <p className={mcEyebrowClass(lang)}>{label}</p>
      <p className="text-[16px] font-semibold tabular-nums leading-tight">{value}</p>
      <p className="text-[10px] leading-tight text-muted-foreground">{hint}</p>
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
  const ar = lang === "ar";
  const active = blockers.filter((b) => b.status === "OPEN" || b.status === "IN_PROGRESS");
  const settled = blockers.filter((b) => b.status === "RESOLVED" || b.status === "WAIVED");
  if (active.length === 0) {
    return <p className="rounded-lg bg-emerald-500/5 px-3 py-2 text-[12px] text-emerald-700 dark:text-emerald-300">{lt(L.noOpenBlockers, lang)}</p>;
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
                    <span className={cn("rounded px-1.5 py-px text-[10px] font-bold", ar ? "font-arabic" : "uppercase tracking-wide", crit?.chip)}>{crit?.label[lang]}</span>
                    <span className="text-[10px] font-medium text-muted-foreground tabular-nums">{lt(L.impact, lang)} {localDigits(lang, b.impactScore)}</span>
                    {b.blocksProduction && (
                      <span className="rounded bg-red-500/10 px-1.5 py-px text-[10px] font-semibold text-red-600 ring-1 ring-red-500/25">{lt(L.blocksProduction, lang)}</span>
                    )}
                    {b.externalDependency && <span className="text-[10px] text-muted-foreground">· {lt(L.external, lang)}</span>}
                  </span>
                  <span className="block pt-0.5 text-[13.5px] font-medium leading-snug" dir="auto">{b.title}</span>
                </span>
                {isOpen ? <ChevronDown className="mt-1 h-3.5 w-3.5 shrink-0 text-muted-foreground" aria-hidden="true" /> : <ChevronRight className="mt-1 h-3.5 w-3.5 shrink-0 text-muted-foreground rtl:-scale-x-100" aria-hidden="true" />}
              </button>
              <Expandable open={isOpen}>
                <div className="space-y-2.5 border-t border-border/70 px-3 py-3">
                  <p className="text-[12px] leading-relaxed text-muted-foreground" dir="auto">{b.detail}</p>
                  <div className="space-y-1.5 rounded-lg bg-muted/60 p-2.5">
                    <p className={mcEyebrowClass(lang)}>{lt(L.businessImpact, lang)}</p>
                    <p className="text-[11.5px] leading-relaxed" dir="auto">{b.businessImpact}</p>
                  </div>
                  <div className="space-y-1.5 rounded-lg bg-muted/60 p-2.5">
                    <p className={mcEyebrowClass(lang)}>{lt(L.recommendedResolution, lang)}</p>
                    <p className="text-[11.5px] leading-relaxed" dir="auto">{b.recommendedResolution}</p>
                  </div>
                  <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[10.5px] text-muted-foreground">
                    <span>{lt(L.owner, lang)} <span className="font-medium text-foreground/80">{b.ownerName}</span></span>
                    {b.milestoneName && <span>{lt(L.milestoneWord, lang)} <span className="font-medium text-foreground/80">{b.milestoneName}</span></span>}
                    <span className="ms-auto flex gap-1.5">
                      {b.status === "OPEN" && !b.externalDependency && (
                        <Button size="sm" variant="outline" className="press h-7 rounded px-2 text-[11px]" disabled={busy != null} onClick={() => onUpdate(b, "IN_PROGRESS")}>
                          {busy === b.key ? <Loader2 className="h-3 w-3 motion-safe:animate-spin" aria-hidden="true" /> : null}
                          {lt(L.startWork, lang)}
                        </Button>
                      )}
                      <Button size="sm" variant="outline" className="press h-7 rounded px-2 text-[11px] text-emerald-600" disabled={busy != null} onClick={() => onUpdate(b, "RESOLVED")}>
                        {busy === b.key ? <Loader2 className="h-3 w-3 motion-safe:animate-spin" aria-hidden="true" /> : null}
                        {lt(L.markResolved, lang)}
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
            {ar
              ? `تم إخفاء ${localDigits(lang, settled.length)} من المعطّلات المحلولة أو المتنازل عنها.`
              : `${settled.length} resolved/waived blocker${settled.length === 1 ? "" : "s"} hidden.`}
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
  const { lang } = useNexora();
  const ar = lang === "ar";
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
                {isOpen ? <ChevronDown className="h-3.5 w-3.5 shrink-0 text-muted-foreground" aria-hidden="true" /> : <ChevronRight className="h-3.5 w-3.5 shrink-0 text-muted-foreground rtl:-scale-x-100" aria-hidden="true" />}
                <span className="min-w-0 flex-1 truncate text-[13.5px] font-medium" dir="auto">{area.name}</span>
                <span className="shrink-0 text-[10.5px] text-muted-foreground tabular-nums">{localDigits(lang, verified)}/{localDigits(lang, ms.filter((m) => m.status !== "NOT_APPLICABLE").length)} {lt(L.verifiedSuffix, lang)}</span>
              </div>
              <div className="flex items-center gap-2 ps-[22px] pt-1.5">
                <SegmentedBar verified={verified} implemented={implemented} progressing={progressing} blocked={blocked} unknown={other} className="flex-1" height="h-1" />
                <span className="shrink-0 text-[10px] text-muted-foreground tabular-nums">{localDigits(lang, ms.length)} {ar ? arNoun(ms.length, "مرحلة", "مراحل", "مرحلة") : lt(L.msSuffix, lang)}</span>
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
        <span className={cn("min-w-0 flex-1 truncate text-[13.5px]", m.status === "NOT_APPLICABLE" ? "text-muted-foreground line-through decoration-muted-foreground/40" : "font-medium")} dir="auto">
          {m.name}
        </span>
        <span className="hidden shrink-0 text-[10px] text-muted-foreground sm:block">{m.ownerType === "HUMAN" ? lt(L.human, lang) : m.ownerType === "JOINT" ? lt(L.joint, lang) : lt(L.agentWord, lang)}</span>
        {m.tasks.length > 0 && (
          <span className="shrink-0 text-[10px] text-muted-foreground tabular-nums">{localDigits(lang, doneTasks)}/{localDigits(lang, m.tasks.length)}</span>
        )}
        {expanded ? <ChevronDown className="h-3 w-3 shrink-0 text-muted-foreground" aria-hidden="true" /> : <ChevronRight className="h-3 w-3 shrink-0 text-muted-foreground rtl:-scale-x-100" aria-hidden="true" />}
      </button>
      <Expandable open={expanded} className="ps-3">
        <MilestoneDetailCard milestone={m} />
      </Expandable>
    </div>
  );
}

function MilestoneDetailCard({ milestone: m }: { milestone: MilestoneDetail }) {
  const { lang } = useNexora();
  const ar = lang === "ar";
  const meta = MILESTONE_STATUS_META[m.status];
  return (
    <div className="me-1 ms-3 space-y-3 border-s border-border/70 pb-3 pe-3 pt-1 ps-3">
      <div className="flex flex-wrap items-center gap-2">
        <span className={cn("rounded px-1.5 py-px text-[10px] font-semibold", meta?.chip)}>{meta?.label[lang]}</span>
        <span className="text-[10px] text-muted-foreground">{lt(L.weight, lang)} {localDigits(lang, m.weight)}</span>
        <span className="text-[10px] text-muted-foreground">{lt(L.ownerWord, lang)} {m.ownerName}</span>
      </div>

      <p className="text-[11.5px] leading-relaxed text-muted-foreground" dir="auto">{m.objective}</p>

      {m.remainingWork && (
        <div className="rounded-lg border border-amber-500/30 bg-amber-500/5 px-2.5 py-2 text-[11.5px] leading-relaxed text-amber-700 dark:text-amber-300">
          <span className="font-semibold">{lt(L.remainingWork, lang)} </span>{m.remainingWork}
        </div>
      )}

      {m.acceptanceCriteria.length > 0 && (
        <div>
          <p className={cn("pb-1", mcEyebrowClass(lang))}>{lt(L.acceptanceCriteria, lang)}</p>
          <ul className="space-y-0.5">
            {m.acceptanceCriteria.map((ac, i) => (
              <li key={i} className="flex items-start gap-1.5 text-[11.5px] leading-relaxed" dir="auto">
                <CircleDot className="mt-1 h-2.5 w-2.5 shrink-0 text-muted-foreground" aria-hidden="true" />
                {ac}
              </li>
            ))}
          </ul>
        </div>
      )}

      {m.tasks.length > 0 && (
        <div>
          <p className={cn("pb-1", mcEyebrowClass(lang))}>{lt(L.tasks, lang)}</p>
          <ul className="space-y-0.5">
            {m.tasks.map((t, i) => (
              <li key={i} className="flex items-center gap-1.5 text-[11.5px]">
                <span className={cn(
                  "h-1.5 w-1.5 shrink-0 rounded-full",
                  t.status === "DONE" ? "bg-emerald-500" : t.status === "IN_PROGRESS" ? "bg-primary" : t.status === "BLOCKED" ? "bg-red-500" : "bg-border"
                )} aria-hidden="true" />
                <span className={cn(t.status === "DONE" ? "text-muted-foreground" : "")} dir="auto">{t.title}</span>
                {t.status === "NOT_STARTED" && <span className="text-[10px] text-muted-foreground">· {lt(L.notStartedLower, lang)}</span>}
                {t.status === "BLOCKED" && <span className="text-[10px] text-red-500">· {lt(L.blockedLower, lang)}</span>}
              </li>
            ))}
          </ul>
        </div>
      )}

      {m.dependencies.length > 0 && (
        <div className="flex flex-wrap items-center gap-1">
          <span className={mcEyebrowClass(lang)}>{lt(L.dependsOn, lang)}</span>
          {m.dependencies.map((d) => (
            <code key={d} className="rounded bg-muted px-1 py-px font-mono text-[10px] text-muted-foreground">{d}</code>
          ))}
        </div>
      )}

      {m.blockers.length > 0 && (
        <div className="flex flex-wrap items-center gap-1.5">
          <span className={cn(mcEyebrowClass(lang), "text-red-500")}>{lt(L.blockersWord, lang)}</span>
          {m.blockers.map((b) => (
            <span key={b.key} className="rounded bg-red-500/10 px-1.5 py-px text-[10px] font-medium text-red-600 ring-1 ring-red-500/25">{b.title}</span>
          ))}
        </div>
      )}

      {m.evidence.length > 0 && (
        <div>
          <p className={cn("pb-1", mcEyebrowClass(lang))}>{lt(L.evidence, lang)}</p>
          <div className="space-y-1.5">
            {m.evidence.map((e, i) => (
              <div key={i} className={cn("rounded-lg border px-2.5 py-2", e.status === "OUTDATED" ? "border-dashed border-muted-foreground/40 bg-muted/30 opacity-75" : "border-border/70 bg-muted/40")}>
                <div className="flex flex-wrap items-center gap-1.5">
                  <span className={cn(
                    "rounded px-1 py-px text-[10px] font-bold",
                    ar ? "font-arabic" : "uppercase tracking-wide",
                    e.result === "PASS" ? "bg-emerald-500/10 text-emerald-700 dark:text-emerald-300" : e.result === "FAIL" ? "bg-red-500/10 text-red-600" : "bg-amber-500/10 text-amber-700 dark:text-amber-300"
                  )}>{resultLabel(e.result, lang)}</span>
                  <span className="text-[11px] font-medium" dir="auto">{e.title}</span>
                  {e.status === "OUTDATED" && <span className={cn("rounded bg-muted px-1 py-px text-[10px] font-semibold text-muted-foreground ring-1 ring-border", ar ? "font-arabic" : "uppercase")}>{lt(L.stale, lang)}</span>}
                  <span className="ms-auto text-[10px] text-muted-foreground" dir="auto">{e.environment} · {timeAgo(e.recordedAt, lang)}{e.commit ? ` · ${e.commit}` : ""}</span>
                </div>
                <p className="pt-0.5 text-[10.5px] leading-relaxed text-muted-foreground" dir="auto">{e.whatWasChecked}</p>
                {e.reference && <p className="pt-0.5 font-mono text-[10px] text-muted-foreground">{e.reference}</p>}
              </div>
            ))}
          </div>
        </div>
      )}

      {m.verifications.length > 0 && (
        <div>
          <p className={cn("pb-1", mcEyebrowClass(lang))}>{lt(L.independentVerifications, lang)}</p>
          <div className="space-y-1">
            {m.verifications.map((v, i) => (
              <div key={i} className="flex items-start gap-1.5 text-[11px] leading-relaxed">
                <ProbeChip result={v.result} />
                <span className="min-w-0 flex-1" dir="auto">
                  <span className="font-mono text-[10px] text-muted-foreground">{v.probeKey}</span> — {v.whatWasChecked}
                  {v.detail && <span className="block text-[10px] text-muted-foreground">{v.detail}</span>}
                </span>
                <span className="shrink-0 text-[10px] text-muted-foreground">{timeAgo(v.createdAt, lang)}</span>
              </div>
            ))}
          </div>
        </div>
      )}

      {m.history.length > 0 && (
        <div>
          <p className={cn("flex items-center gap-1 pb-1", mcEyebrowClass(lang))}>
            <History className="h-3 w-3" aria-hidden="true" /> {lt(L.statusHistory, lang)}
          </p>
          <div className="space-y-0.5">
            {m.history.map((h, i) => (
              <p key={i} dir="auto" className="text-[10.5px] leading-relaxed text-muted-foreground">
                {ar ? (
                  <>{lt(L.fromWord, lang)} <span className="font-medium text-foreground/75">{shortStatus(h.fromStatus, lang)}</span> {lt(L.toWord, lang)} <span className="font-medium text-foreground/75">{shortStatus(h.toStatus, lang)}</span> · {h.reason} <span className="text-muted-foreground">({h.actor}، {timeAgo(h.createdAt, lang)})</span></>
                ) : (
                  <><span className="font-medium text-foreground/75">{shortStatus(h.toStatus, lang)}</span> ← {shortStatus(h.fromStatus, lang)} · {h.reason} <span className="text-muted-foreground">({h.actor}, {timeAgo(h.createdAt, lang)})</span></>
                )}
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
  const ar = lang === "ar";
  const approvalGate = detail.gates.find((g) => g.requiresHumanApproval);
  const approved = approvalGate?.approvedAt != null;
  const unmet = detail.gates.filter((g) => g.mandatory && g.status !== "PASS" && g.status !== "NOT_APPLICABLE" && !g.requiresHumanApproval);

  return (
    <div className="space-y-2">
      {!approved && unmet.length > 0 && (
        <div className="rounded-lg border border-red-500/30 bg-red-500/5 px-3 py-3">
          <p className="flex items-center gap-1.5 text-[12px] font-semibold text-red-700 dark:text-red-300">
            <Lock className="h-3.5 w-3.5" aria-hidden="true" />{" "}
            {ar
              ? `غير جاهز للإنتاج — ${localDigits(lang, unmet.length)} ${arNoun(unmet.length, "بوابة إلزامية", "بوابات إلزامية", "بوابة إلزامية")} غير مستوفاة`
              : `Not production ready — ${unmet.length} mandatory gate${unmet.length === 1 ? "" : "s"} unmet`}
          </p>
          <p className="pt-1 text-[11px] leading-relaxed text-muted-foreground">
            {ar
              ? "لا يمكن للمنتج الحصول على حالة الجاهزية للإنتاج ما دامت البوابات غير مُتحقَّقة أو فاشلة. موافقة الإطلاق مقفلة."
              : "The product cannot receive production-ready status while gates remain unverified or failed. Release approval is locked."}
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
                  {!g.mandatory && <span className="text-[10px] text-muted-foreground">{lt(L.optional, lang)}</span>}
                  {g.requiresHumanApproval && <span className={cn("rounded bg-secondary px-1.5 py-px text-[10px] font-semibold text-secondary-foreground ring-1 ring-foreground/15", ar ? "font-arabic" : "uppercase tracking-wide")}>{lt(L.humanGate, lang)}</span>}
                </div>
                <p className="text-[10.5px] leading-relaxed text-muted-foreground" dir="auto">{g.description}</p>
                {g.note && <p className="pt-0.5 text-[10.5px] leading-relaxed text-muted-foreground" dir="auto">{g.note}</p>}
                {g.approvedBy && (
                  <p className="pt-0.5 text-[10.5px] font-medium text-emerald-600">{lt(L.approvedBy, lang)} {g.approvedBy} · {timeAgo(g.approvedAt, lang)}</p>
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
            {lt(L.releaseApprovedBy, lang)} <strong>{approvalGate.approvedBy}</strong> · {timeAgo(approvalGate.approvedAt, lang)}
          </div>
        ) : (
          <Button
            size="sm"
            className="press h-8 w-full gap-1.5 rounded-lg text-[12px]"
            onClick={onApprove}
            disabled={!readyToApprove}
            title={readyToApprove ? lt(L.approveReadyTitle, lang) : lt(L.approveLockedTitle, lang)}
          >
            {readyToApprove ? <ShieldCheck className="h-3.5 w-3.5" aria-hidden="true" /> : <Lock className="h-3.5 w-3.5" aria-hidden="true" />}
            {readyToApprove ? lt(L.approveReadyBtn, lang) : lt(L.approveLockedBtn, lang)}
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
              <p className="text-[10px] text-muted-foreground" dir="auto">{a.actor} · {timeAgo(a.createdAt, lang)}</p>
            </div>
          </div>
        );
      })}
    </div>
  );
}

/**
 * Error feed (D30) — the newest rows of the McErrorEvent ring buffer.
 * Same visual recipe as ActivityList (muted-inset list rows); messages are
 * server-provided so they render through dir="auto". Shows the 10 newest of
 * the fetched window — the full buffer lives in the API, the panel is a
 * health glance, not a log viewer.
 */
function ErrorFeed({ data }: { data: McErrorsPayload | null }) {
  const { lang } = useNexora();
  const ar = lang === "ar";
  if (!data) {
    return <EmptyState compact title={ar ? "جارٍ تحميل سجل الأخطاء…" : "Loading error log…"} />;
  }
  if (data.events.length === 0) {
    return (
      <EmptyState
        compact
        title={ar ? "لا أخطاء مسجّلة — المخزن المؤقت فارغ." : "No errors recorded — the ring buffer is empty."}
      />
    );
  }
  return (
    <div className="rounded-xl border bg-card px-3 py-2">
      {data.events.slice(0, 10).map((e, i) => {
        const isApi = e.kind === "API";
        return (
          <div key={e.id} className={cn("flex items-start gap-2.5 py-2.5", i > 0 && "border-t border-border/50")}>
            <TriangleAlert className="mt-0.5 h-3.5 w-3.5 shrink-0 text-red-500/80" aria-hidden="true" />
            <div className="min-w-0 flex-1">
              <p className="truncate text-[12.5px] font-medium leading-snug" dir="ltr">
                {e.method ? `${e.method} ` : ""}{e.path}
              </p>
              <p className="text-[10.5px] leading-relaxed text-muted-foreground" dir="auto">{e.message}</p>
              <p className="text-[10px] text-muted-foreground">
                {isApi ? (ar ? "خادم" : "server") : ar ? "متصفح" : "browser"}
                {e.status ? ` · ${localDigits(lang, e.status)}` : ""} · {timeAgo(e.createdAt, lang)}
              </p>
            </div>
          </div>
        );
      })}
    </div>
  );
}
