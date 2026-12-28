import type { Claim } from "./claim.ts";
import { isMoneyUnit } from "./financials.ts";
import { samePeriod } from "./period.ts";
import type { FiscalPeriod } from "./period.ts";
import { isCalculationEvidence, validateEvidence } from "./source.ts";
import type { Evidence } from "./source.ts";

export type SectorMetric = "revenue" | "profit";
export type AccountingBasis = "consolidated" | "standalone";

export interface SectorObservation {
  issuerId: string;
  industry: string;
  basis: AccountingBasis;
  metric: SectorMetric;
  evidence: Evidence<number>;
}

export interface PeerUniverse {
  label: string;
  classification: string;
  version: string;
  industry: string;
  period: FiscalPeriod;
  sourceUrl: string;
  scope: "all_nse_industry" | "index" | "other";
  coverage: "complete" | "partial" | "unknown";
  /** All eligible issuers for the specified period, including the company. */
  issuerIds: readonly string[];
}

export interface SectorPeers {
  universe: PeerUniverse;
  observations: readonly SectorObservation[];
}

export type InsufficientReason =
  | "unverified_universe"
  | "missing_peer"
  | "duplicate_issuer"
  | "duplicate_evidence"
  | "unexpected_issuer"
  | "mixed_classification"
  | "mixed_basis"
  | "mixed_metric"
  | "mixed_periods"
  | "mixed_units"
  | "unusable_evidence"
  | "nonpositive_denominator"
  | "nonfinite_result";

export type SectorShare =
  | {
    status: "available";
    value: number;
    unit: "percent";
    numerator: Evidence<number>;
    denominator: Claim;
    denominatorEvidence: readonly Evidence<number>[];
    claim: Claim;
    universe: PeerUniverse;
    basis: AccountingBasis;
    metric: SectorMetric;
    period: FiscalPeriod;
  }
  | { status: "insufficient_coverage"; reason: InsufficientReason; issuerId?: string };

function insufficient(reason: InsufficientReason, issuerId?: string): SectorShare {
  return issuerId === undefined
    ? { status: "insufficient_coverage", reason }
    : { status: "insufficient_coverage", reason, issuerId };
}

function mismatch(
  observation: SectorObservation,
  company: SectorObservation,
  universe: PeerUniverse,
  metric: SectorMetric,
  period: FiscalPeriod,
): InsufficientReason | undefined {
  const { evidence } = observation;
  if (observation.industry !== universe.industry) return "mixed_classification";
  if (observation.basis !== company.basis) return "mixed_basis";
  if (observation.metric !== metric) return "mixed_metric";
  if (!samePeriod(evidence.period, period)) return "mixed_periods";
  if (!isMoneyUnit(evidence.unit) || evidence.unit !== company.evidence.unit) return "mixed_units";
  if (!isCalculationEvidence(evidence)) return "unusable_evidence";
  return undefined;
}

export function sectorShare(
  company: SectorObservation,
  peers: SectorPeers,
  metric: SectorMetric,
  period: FiscalPeriod,
): SectorShare {
  const { universe, observations } = peers;
  if (universe.scope !== "all_nse_industry" || universe.coverage !== "complete" ||
    !universe.version.trim() || !universe.classification.trim() || !universe.label.trim() ||
    !/^https?:\/\//.test(universe.sourceUrl)) {
    return insufficient("unverified_universe");
  }
  if (!samePeriod(universe.period, period)) return insufficient("mixed_periods");

  const members = new Set(universe.issuerIds);
  if (members.size !== universe.issuerIds.length) return insufficient("duplicate_issuer");
  const byIssuer = new Map<string, Evidence<number>>();
  const evidenceIds = new Set<string>();

  for (const observation of [company, ...observations]) {
    const { issuerId, evidence } = observation;
    if (!members.has(issuerId)) return insufficient("unexpected_issuer", issuerId);
    if (byIssuer.has(issuerId)) return insufficient("duplicate_issuer", issuerId);
    try {
      validateEvidence(evidence);
    } catch {
      return insufficient("unusable_evidence", issuerId);
    }
    const reason = mismatch(observation, company, universe, metric, period);
    if (reason) return insufficient(reason, issuerId);
    if (evidenceIds.has(evidence.id)) return insufficient("duplicate_evidence", issuerId);
    byIssuer.set(issuerId, evidence);
    evidenceIds.add(evidence.id);
  }

  const denominatorEvidence: Evidence<number>[] = [];
  for (const issuerId of [...members].sort()) {
    const evidence = byIssuer.get(issuerId);
    if (!evidence) return insufficient("missing_peer", issuerId);
    denominatorEvidence.push(evidence);
  }

  const total = denominatorEvidence.reduce((sum, evidence) => sum + evidence.value, 0);
  const value = (company.evidence.value / total) * 100;
  if (!Number.isFinite(total)) return insufficient("nonfinite_result");
  if (total <= 0) return insufficient("nonpositive_denominator");
  if (!Number.isFinite(value)) return insufficient("nonfinite_result");

  const inputEvidenceIds = denominatorEvidence.map((evidence) => evidence.id);
  const denominator: Claim = {
    id: JSON.stringify(["industry_total", universe.version, metric, inputEvidenceIds]),
    value: total,
    unit: company.evidence.unit,
    period,
    formula: "sum of matching observations across all eligible industry issuers",
    inputEvidenceIds,
  };
  return {
    status: "available",
    value,
    unit: "percent",
    numerator: company.evidence,
    denominator,
    denominatorEvidence,
    claim: {
      id: JSON.stringify(["industry_share", denominator.id, company.evidence.id]),
      value,
      unit: "percent",
      period,
      formula: "(company observation / industry total) × 100",
      inputEvidenceIds,
    },
    universe,
    basis: company.basis,
    metric,
    period,
  };
}
