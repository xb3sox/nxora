/** Mission Control — client-side types mirroring /api/mission-control payloads. */

export type MilestoneStatus =
  | "COMPLETE_VERIFIED"
  | "IMPLEMENTED_UNVERIFIED"
  | "IN_PROGRESS"
  | "BLOCKED"
  | "NOT_STARTED"
  | "UNKNOWN"
  | "NOT_APPLICABLE";

export type GateStatus = "PASS" | "FAIL" | "PARTIAL" | "UNVERIFIED" | "NOT_APPLICABLE";
export type Criticality = "CRITICAL" | "HIGH" | "MEDIUM" | "LOW";
export type ProductStatus = "IN_DEVELOPMENT" | "AWAITING_APPROVAL" | "PRODUCTION_READY";

export interface Dimension {
  percent: number;
  label: string;
  detail: string;
}

export interface OverviewPayload {
  product: {
    key: string;
    name: string;
    tagline: string;
    status: ProductStatus;
    statusLabel: string;
    currentActivity: string | null;
    lastReconciledAt: string | null;
  };
  dimensions: {
    delivery: Dimension;
    verification: Dimension;
    readiness: Dimension;
    confidence: Dimension;
  };
  statusCounts: Record<string, number>;
  totalMilestones: number;
  blockers: {
    critical: number;
    open: number;
    top: { key: string; title: string; criticality: string; blocksProduction: boolean }[];
  };
  gates: {
    mandatoryTotal: number;
    passed: number;
    unmet: string[];
  };
  nextAction: NextAction | null;
  activity: ActivityItem[];
  auditDrift: number;
  needsReview: boolean;
}

export interface NextAction {
  key: string;
  title: string;
  criticality: string;
  impactScore: number;
  businessImpact: string;
  recommendedResolution: string;
  ownerName: string;
  blocksProduction: boolean;
  externalDependency: boolean;
  whyNow: string;
}

export interface ActivityItem {
  kind: string;
  title: string;
  detail: string | null;
  actor: string;
  createdAt: string;
}

export interface MilestoneDetail {
  key: string;
  name: string;
  objective: string;
  acceptanceCriteria: string[];
  status: MilestoneStatus;
  weight: number;
  ownerType: string;
  ownerName: string;
  remainingWork: string | null;
  dependencies: string[];
  tasks: { title: string; status: string }[];
  evidence: {
    kind: string;
    title: string;
    whatWasChecked: string;
    result: string;
    commit: string | null;
    environment: string;
    reference: string | null;
    status: string;
    recordedAt: string;
  }[];
  verifications: {
    probeKey: string;
    whatWasChecked: string;
    result: string;
    detail: string | null;
    createdAt: string;
  }[];
  blockers: { key: string; title: string; criticality: string }[];
  history: {
    fromStatus: string;
    toStatus: string;
    reason: string;
    actor: string;
    createdAt: string;
  }[];
}

export interface AreaDetail {
  key: string;
  name: string;
  description: string;
  milestones: MilestoneDetail[];
}

export interface GateDetail {
  key: string;
  name: string;
  description: string;
  mandatory: boolean;
  status: GateStatus;
  requiresHumanApproval: boolean;
  approvedBy: string | null;
  approvedAt: string | null;
  note: string | null;
  lastCheckedAt: string | null;
}

export interface BlockerDetail {
  key: string;
  title: string;
  detail: string;
  criticality: Criticality;
  impactScore: number;
  businessImpact: string;
  ownerName: string;
  recommendedResolution: string;
  blocksProduction: boolean;
  externalDependency: boolean;
  status: string;
  milestoneKey: string | null;
  milestoneName: string | null;
}

export interface DetailPayload {
  product: {
    id: string;
    key: string;
    name: string;
    tagline: string;
    status: ProductStatus;
    statusLabel: string;
    currentActivity: string | null;
    codeVersion: string | null;
    lastReconciledAt: string | null;
  };
  dimensions: {
    delivery: Dimension;
    verification: Dimension;
    readiness: Dimension;
    confidence: Dimension;
  };
  areas: AreaDetail[];
  gates: GateDetail[];
  blockers: BlockerDetail[];
  nextAction: NextAction | null;
  activity: ActivityItem[];
  auditDrift: number;
  needsReview: boolean;
}

export interface VerifyResponse {
  codeVersion: string;
  summary: {
    total: number;
    passed: number;
    failed: number;
    skipped: number;
    regressions: string[];
    promotions: string[];
  };
  runs: {
    probeKey: string;
    label: string;
    result: string;
    detail?: string;
    regressions: string[];
    promotions: string[];
  }[];
}

export interface ReconcileResponse {
  codeChanged: boolean;
  changedFiles: string[];
  evidenceStaled: number;
  milestonesReopened: string[];
  auditDrift: number;
  codeVersion: string;
  reconciledBy: string;
}
