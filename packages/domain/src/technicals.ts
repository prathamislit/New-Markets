import type { Claim } from "./claim.ts";
import { dateKey, timestamp } from "./period.ts";
import type { InstantPeriod } from "./period.ts";
import { indexEvidence, isCalculationEvidence } from "./source.ts";
import type { Evidence } from "./source.ts";

type DailyObservation = Evidence<number> & { period: InstantPeriod };

export interface CorporateAction {
  kind: "split" | "bonus";
  /** The effective session and share count multiplier (new shares / old shares). */
  evidence: DailyObservation;
}

export interface ActionCoverage {
  securityId: string;
  sourceUrl: string;
  version: string;
  from: string;
  through: string;
}

export interface TechnicalOptions {
  actionCoverage: ActionCoverage;
  now: string;
  maxAgeMs: number;
}

export type AdjustmentOptions = TechnicalOptions & (
  | { inputAdjustment: "raw" }
  | { inputAdjustment: "split_bonus_adjusted"; adjustedThrough: string }
);

export type TechnicalResult =
  | { status: "available"; value: number; adjustment: "split_bonus_adjusted"; actionCoverage: ActionCoverage; claim: Claim }
  | { status: "unavailable"; reason: (
    "insufficient_observations" | "stale_inputs" | "invalid_inputs" | "unknown_adjustment"
  ) };

export function movingAverage(
  closes: readonly DailyObservation[],
  actions: readonly CorporateAction[],
  window: number,
  options: AdjustmentOptions,
): TechnicalResult {
  if (!Number.isSafeInteger(window) || window < 1 ||
    !Number.isFinite(options.maxAgeMs) || options.maxAgeMs < 0) {
    throw new RangeError("Invalid moving-average window or freshness limit");
  }
  if (closes.length < window) return { status: "unavailable", reason: "insufficient_observations" };

  const now = timestamp(options.now);
  const coverage = options.actionCoverage;
  const knownFrom = dateKey(coverage.from);
  const knownThrough = dateKey(coverage.through);
  if (knownFrom > knownThrough || !coverage.securityId.trim() || !coverage.version.trim() ||
    !/^https?:\/\//.test(coverage.sourceUrl) ||
    !["raw", "split_bonus_adjusted"].includes(options.inputAdjustment)) {
    return { status: "unavailable", reason: "unknown_adjustment" };
  }
  try {
    indexEvidence([...closes, ...actions.map(({ evidence }) => evidence)]);
  } catch {
    return { status: "unavailable", reason: "invalid_inputs" };
  }
  const dailyDates = new Set<string>();
  for (const close of closes) {
    if (close.period.kind !== "instant" || close.unit !== "INR_per_share" ||
      close.value <= 0 || dailyDates.has(close.period.date)) {
      return { status: "unavailable", reason: "invalid_inputs" };
    }
    dailyDates.add(close.period.date);
  }

  const series = [...closes].sort((left, right) => left.period.date.localeCompare(right.period.date)).slice(-window);
  const [first] = series;
  const last = series.at(-1);
  if (!first || !last) return { status: "unavailable", reason: "insufficient_observations" };
  const lastAsOf = timestamp(last.asOf);
  if (series.some((close) => timestamp(close.asOf) > now || timestamp(close.publishedAt) > now)) {
    return { status: "unavailable", reason: "invalid_inputs" };
  }
  if (now - lastAsOf > options.maxAgeMs || series.some((close) => !isCalculationEvidence(close))) {
    return { status: "unavailable", reason: "stale_inputs" };
  }
  if (first.period.date < knownFrom || last.period.date > knownThrough ||
    (options.inputAdjustment === "split_bonus_adjusted" && options.adjustedThrough !== last.period.date)) {
    return { status: "unavailable", reason: "unknown_adjustment" };
  }

  if (actions.some(({ kind, evidence }) => (kind !== "split" && kind !== "bonus") ||
    evidence.period.kind !== "instant" || evidence.unit !== "ratio" || evidence.value <= 0 ||
    (kind === "bonus" && evidence.value <= 1))) {
    return { status: "unavailable", reason: "unknown_adjustment" };
  }
  const relevant = actions.filter(({ evidence }) =>
    evidence.period.date > first.period.date && evidence.period.date <= last.period.date
  ).sort((left, right) => left.evidence.id.localeCompare(right.evidence.id));
  if (relevant.some(({ evidence }) => !isCalculationEvidence(evidence) ||
    timestamp(evidence.publishedAt) > now || timestamp(evidence.asOf) > now)) {
    return { status: "unavailable", reason: "unknown_adjustment" };
  }
  let value = 0;
  for (const close of series) {
    let adjusted = close.value;
    if (options.inputAdjustment === "raw") {
      for (const { evidence } of relevant) {
        if (close.period.date < evidence.period.date) adjusted /= evidence.value;
      }
    }
    value += adjusted / window;
  }
  if (!Number.isFinite(value) || value <= 0) return { status: "unavailable", reason: "invalid_inputs" };

  const inputEvidenceIds = [
    ...series.map((close) => close.id),
    ...relevant.map(({ evidence }) => evidence.id),
  ];
  return {
    status: "available",
    value,
    adjustment: "split_bonus_adjusted",
    actionCoverage: coverage,
    claim: {
      id: JSON.stringify(["simple_moving_average", coverage.securityId, coverage.version, window, options.inputAdjustment, inputEvidenceIds]),
      value,
      unit: "INR_per_share",
      period: last.period,
      formula: options.inputAdjustment === "raw"
        ? "mean of closes divided by subsequent split and bonus share multipliers through the last close"
        : "mean of source-adjusted closes",
      inputEvidenceIds,
    },
  };
}
