import { dateKey } from "./period.ts";

export interface IssuerId {
  id: string;
  symbol: string;
  companyName: string;
  industry: string;
  effectiveFrom: string;
  /** Exclusive. An omitted end date indicates an open interval. */
  effectiveTo?: string;
}

export function validateIssuer(issuer: unknown): IssuerId {
  if (typeof issuer !== "object" || issuer === null) throw new TypeError("Invalid issuer");
  const record = issuer as Record<string, unknown>;
  for (const field of ["id", "symbol", "companyName", "industry"]) {
    const value = record[field];
    if (typeof value !== "string" || !value.trim()) throw new TypeError(`Missing issuer ${field}`);
  }
  const start = dateKey(record.effectiveFrom);
  if (record.effectiveTo !== undefined && start >= dateKey(record.effectiveTo)) {
    throw new RangeError("Invalid issuer effective dates");
  }
  return issuer as IssuerId;
}

export type IssuerResolution =
  | { status: "resolved"; issuer: IssuerId }
  | { status: "ambiguous"; candidates: IssuerId[] }
  | { status: "not_found" };

function normalize(value: string): string {
  return value.trim().replace(/\s+/g, " ").toUpperCase();
}

export function resolveIssuer(records: readonly IssuerId[], query: string, asOf: string): IssuerResolution {
  const day = dateKey(asOf);
  const key = normalize(query);
  const candidates = records.filter((record) => {
    validateIssuer(record);
    return record.effectiveFrom <= day &&
      (record.effectiveTo === undefined || day < record.effectiveTo) &&
      (normalize(record.symbol) === key || normalize(record.companyName) === key);
  });
  const [issuer] = candidates;
  if (!issuer) return { status: "not_found" };
  if (candidates.length > 1) return { status: "ambiguous", candidates };
  return { status: "resolved", issuer };
}

export interface Security {
  securityId: string;
  issuerId: string;
}

/** A listing records the effective symbol separately from issuer identity. */
export interface SecurityListing {
  securityId: string;
  exchange: "NSE";
  symbol: string;
  effectiveFrom: string;
  effectiveTo?: string;
}

export function resolveNseSecurity(
  listings: readonly SecurityListing[],
  symbol: string,
  asOf: string,
):
  | { status: "resolved"; listing: SecurityListing }
  | { status: "ambiguous"; candidates: SecurityListing[] }
  | { status: "not_found" } {
  const day = dateKey(asOf);
  const key = normalize(symbol);
  const candidates = listings.filter((listing) => {
    if (listing.exchange !== "NSE" || !listing.securityId.trim() || !listing.symbol.trim()) {
      throw new TypeError("Invalid NSE security listing");
    }
    const start = dateKey(listing.effectiveFrom);
    const end = listing.effectiveTo === undefined ? undefined : dateKey(listing.effectiveTo);
    if (end !== undefined && end <= start) throw new RangeError("Invalid listing effective dates");
    return start <= day && (end === undefined || day < end) && normalize(listing.symbol) === key;
  });
  const [listing] = candidates;
  if (!listing) return { status: "not_found" };
  if (candidates.length > 1) return { status: "ambiguous", candidates };
  return { status: "resolved", listing };
}
