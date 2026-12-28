import type { Claim } from "./claim.ts";
import { samePeriod } from "./period.ts";
import { indexEvidence, isCalculationEvidence, validateValue } from "./source.ts";
import type { Evidence, Unit } from "./source.ts";

const rupees = { INR: 1, INR_lakh: 100_000, INR_crore: 10_000_000 };
export type MoneyUnit = keyof typeof rupees;

export function isMoneyUnit(unit: Unit): unit is MoneyUnit {
  return Object.hasOwn(rupees, unit);
}

export function convertMoney(value: number, from: Unit, to: Unit): number {
  if (!isMoneyUnit(from) || !isMoneyUnit(to)) throw new TypeError("Incompatible currency unit");
  validateValue(value, from);
  const converted = value * (rupees[from] / rupees[to]);
  validateValue(converted, to);
  return converted;
}

export type CapexConvention = "signed_cash_flow" | "positive_outflow";

export function freeCashFlow(
  operating: Evidence<number>,
  capex: Evidence<number>,
  convention: CapexConvention,
): Claim {
  indexEvidence([operating, capex]);
  if (!isCalculationEvidence(operating) || !isCalculationEvidence(capex)) {
    throw new TypeError("Unusable cash-flow evidence quality");
  }
  if (operating.period.kind === "instant" || !samePeriod(operating.period, capex.period)) {
    throw new TypeError("Cash flows require matching fiscal periods");
  }
  const capexValue = convertMoney(capex.value, capex.unit, operating.unit);
  if (convention !== "signed_cash_flow" && convention !== "positive_outflow") {
    throw new TypeError("Unknown cash-flow convention");
  }
  const signed = convention === "signed_cash_flow";
  if (signed ? capexValue > 0 : capexValue < 0) throw new RangeError("Unexpected capex sign");
  const value = operating.value + (signed ? capexValue : -capexValue);
  validateValue(value, operating.unit);
  return {
    id: JSON.stringify(["free_cash_flow", operating.id, capex.id, convention]),
    value,
    unit: operating.unit,
    period: operating.period,
    formula: signed ? "operating cash flow + signed capex cash flow" : "operating cash flow - capex outflow",
    inputEvidenceIds: [operating.id, capex.id],
  };
}
