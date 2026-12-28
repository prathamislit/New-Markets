export interface Position {
  issuerId: string;
  symbol: string;
  industry: string;
  quantity: number;
  averageCostInr: number;
}

export interface PortfolioSnapshot {
  schemaVersion: 1;
  updatedAt: string;
  positions: Position[];
}

const idPattern = /^[a-zA-Z0-9][a-zA-Z0-9._:-]{0,99}$/;
const symbolPattern = /^[A-Z0-9][A-Z0-9&.-]{0,29}$/;

export function validatePosition(value: unknown): Position {
  if (!value || typeof value !== "object") throw new TypeError("Invalid position");
  const p = value as Record<string, unknown>;
  if (typeof p.issuerId !== "string" || !idPattern.test(p.issuerId)) throw new TypeError("Invalid issuer ID");
  if (typeof p.symbol !== "string" || !symbolPattern.test(p.symbol)) throw new TypeError("Invalid NSE symbol");
  if (typeof p.industry !== "string" || !p.industry.trim() || p.industry.length > 100) throw new TypeError("Invalid industry");
  if (typeof p.quantity !== "number" || !Number.isSafeInteger(p.quantity) || p.quantity <= 0) throw new TypeError("Invalid share quantity");
  if (typeof p.averageCostInr !== "number" || !Number.isFinite(p.averageCostInr) || p.averageCostInr < 0 || Math.abs(Math.round(p.averageCostInr * 100)-p.averageCostInr * 100)>1e-8) throw new TypeError("Invalid INR cost");
  return {issuerId:p.issuerId, symbol:p.symbol, industry:p.industry.trim(), quantity:p.quantity, averageCostInr:p.averageCostInr};
}

export function validateSnapshot(value: unknown): PortfolioSnapshot {
  if (!value || typeof value !== "object") throw new TypeError("Invalid portfolio snapshot");
  const s = value as Record<string, unknown>;
  if (s.schemaVersion !== 1 || !Array.isArray(s.positions)) throw new TypeError("Unsupported portfolio schema");
  if (typeof s.updatedAt !== "string" || !/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d\.\d{3}Z$/.test(s.updatedAt) || new Date(s.updatedAt).toISOString() !== s.updatedAt) throw new TypeError("Invalid portfolio timestamp");
  if (s.positions.length > 10000) throw new RangeError("Portfolio exceeds position limit");
  const positions = s.positions.map(validatePosition);
  const keys = new Set(positions.map(p => p.issuerId));
  if (keys.size !== positions.length) throw new TypeError("Duplicate issuer position");
  return {schemaVersion:1, updatedAt:s.updatedAt, positions};
}

export function setPosition(snapshot: PortfolioSnapshot, position: Position, at: Date): PortfolioSnapshot {
  const prior = validateSnapshot(snapshot);
  const next = validatePosition(position);
  if (!Number.isFinite(at.getTime())) throw new TypeError("Invalid update time");
  return validateSnapshot({schemaVersion:1, updatedAt:at.toISOString(), positions:[...prior.positions.filter(p=>p.issuerId!==next.issuerId), next]});
}
