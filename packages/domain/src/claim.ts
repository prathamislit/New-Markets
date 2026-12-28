import { validateValue } from "./source.ts";
import type { Evidence, Unit } from "./source.ts";
import { validatePeriod } from "./period.ts";
import type { Period } from "./period.ts";

export interface Claim<T = number> {
  id: string;
  value: T;
  unit: Unit;
  formula: string;
  inputEvidenceIds: readonly string[];
  period?: Period;
}

export function validateClaim<C extends Claim<unknown>>(
  claim: C,
  evidenceById: ReadonlyMap<string, Evidence<unknown>>,
): C {
  if (!claim.id.trim() || !claim.formula.trim()) throw new TypeError("Expected claim ID and formula");
  validateValue(claim.value, claim.unit);
  if (claim.period !== undefined) validatePeriod(claim.period);
  if (!claim.inputEvidenceIds.length) throw new TypeError("Missing claim evidence IDs");
  if (new Set(claim.inputEvidenceIds).size !== claim.inputEvidenceIds.length) {
    throw new TypeError("Duplicate claim evidence IDs");
  }
  for (const id of claim.inputEvidenceIds) {
    if (!evidenceById.has(id)) throw new TypeError(`Missing claim evidence: ${id}`);
  }
  return claim;
}
