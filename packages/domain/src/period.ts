export interface InstantPeriod {
  kind: "instant";
  date: string;
}

export interface FiscalPeriod {
  kind: "fiscal-year" | "fiscal-quarter";
  start: string;
  end: string;
}

export type Period = InstantPeriod | FiscalPeriod;

export function dateKey(value: unknown): string {
  if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value)) {
    throw new TypeError("Expected an ISO calendar date");
  }
  const date = new Date(value);
  if (!Number.isFinite(date.valueOf()) || date.toISOString().slice(0, 10) !== value) {
    throw new RangeError("Invalid calendar date");
  }
  return value;
}

export function timestamp(value: unknown): number {
  if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}T(?:[01]\d|2[0-3]):[0-5]\d:[0-5]\d(?:\.\d{1,3})?(?:Z|[+-]\d{2}:\d{2})$/.test(value)) {
    throw new TypeError("Expected an ISO timestamp with timezone");
  }
  dateKey(value.slice(0, 10));
  const parsed = Date.parse(value);
  if (!Number.isFinite(parsed)) throw new RangeError("Invalid timestamp");
  return parsed;
}

export function validatePeriod<P extends Period>(period: P): P;
export function validatePeriod(period: unknown): Period;
export function validatePeriod(period: unknown): Period {
  if (typeof period !== "object" || period === null) throw new TypeError("Missing period");
  const record = period as Record<string, unknown>;
  switch (record.kind) {
    case "instant":
      dateKey(record.date);
      break;
    case "fiscal-year":
    case "fiscal-quarter":
      if (dateKey(record.start) > dateKey(record.end)) throw new RangeError("Invalid fiscal period");
      break;
    default:
      throw new TypeError("Unknown period kind");
  }
  return period as Period;
}

export function samePeriod(left: Period, right: Period): boolean {
  validatePeriod(left);
  validatePeriod(right);
  if (left.kind !== right.kind) return false;
  if (left.kind === "instant" && right.kind === "instant") return left.date === right.date;
  if (left.kind === "instant" || right.kind === "instant") return false;
  return left.start === right.start && left.end === right.end;
}
