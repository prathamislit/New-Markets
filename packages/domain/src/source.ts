import { timestamp, validatePeriod } from "./period.ts";
import type { Period } from "./period.ts";

const numericUnits = [
  "INR", "INR_lakh", "INR_crore", "INR_per_share", "percent", "count", "shares", "ratio",
] as const;

export type Unit = (typeof numericUnits)[number] | "text" | "boolean";
export type Quality = "verified" | "estimated" | "stale" | "synthetic";

export interface Evidence<T> {
  id: string;
  value: T;
  unit: Unit;
  period: Period;
  sourceUrl: string;
  publishedAt: string;
  retrievedAt: string;
  asOf: string;
  quality: Quality;
}

export function validateValue(value: unknown, unit: unknown): void {
  if (unit === "text" || unit === "boolean") {
    const expected = unit === "text" ? "string" : "boolean";
    if (typeof value !== expected) throw new TypeError(`Invalid ${unit} value`);
    return;
  }
  if (!(numericUnits as readonly unknown[]).includes(unit)) throw new TypeError("Unknown unit");
  if (typeof value !== "number" || !Number.isFinite(value)) throw new TypeError("Invalid numeric value");
  if ((unit === "count" || unit === "shares") && (!Number.isSafeInteger(value) || value < 0)) {
    throw new RangeError("Expected a nonnegative safe integer value");
  }
}

export function validateEvidence<E extends Evidence<unknown>>(evidence: E): E;
export function validateEvidence(evidence: unknown): Evidence<unknown>;
export function validateEvidence(evidence: unknown): Evidence<unknown> {
  if (typeof evidence !== "object" || evidence === null) throw new TypeError("Invalid evidence");
  const record = evidence as Record<string, unknown>;
  if (typeof record.id !== "string" || !record.id.trim()) throw new TypeError("Missing evidence ID");
  validateValue(record.value, record.unit);
  validatePeriod(record.period);
  if (typeof record.sourceUrl !== "string") throw new TypeError("Missing source URL");
  const url = new URL(record.sourceUrl);
  if (!["https:", "http:"].includes(url.protocol) || url.username || url.password) {
    throw new TypeError("Invalid source URL");
  }
  const published = timestamp(record.publishedAt);
  const retrieved = timestamp(record.retrievedAt);
  const asOf = timestamp(record.asOf);
  if (published > retrieved || asOf > retrieved) throw new RangeError("Invalid evidence timestamp order");
  if (typeof record.quality !== "string" || !["verified", "estimated", "stale", "synthetic"].includes(record.quality)) {
    throw new TypeError("Unknown evidence quality");
  }
  return evidence as Evidence<unknown>;
}

export function indexEvidence<E extends Evidence<unknown>>(records: readonly E[]): ReadonlyMap<string, E> {
  const indexed = new Map<string, E>();
  for (const record of records) {
    validateEvidence(record);
    if (indexed.has(record.id)) throw new Error(`Duplicate evidence ID: ${record.id}`);
    indexed.set(record.id, record);
  }
  return indexed;
}

export function isCalculationEvidence(evidence: Evidence<unknown>): boolean {
  return evidence.quality === "verified" || evidence.quality === "synthetic";
}
