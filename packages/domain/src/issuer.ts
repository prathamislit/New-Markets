import { dateKey, timestamp } from "./period.ts";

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

function overlaps(left: { effectiveFrom: string; effectiveTo?: string }, right: { effectiveFrom: string; effectiveTo?: string }): boolean {
  return left.effectiveFrom < (right.effectiveTo ?? "9999-12-31") &&
    right.effectiveFrom < (left.effectiveTo ?? "9999-12-31");
}

/** Reject conflicting historical identities before exposing a searchable catalog. */
export function validateIssuerCatalog(records: readonly IssuerId[]): readonly IssuerId[] {
  for (const [index, record] of records.entries()) {
    validateIssuer(record);
    for (const prior of records.slice(0, index)) {
      if (!overlaps(record, prior)) continue;
      if (record.id === prior.id || normalize(record.symbol) === normalize(prior.symbol) ||
        normalize(record.companyName) === normalize(prior.companyName)) {
        throw new RangeError("Overlapping issuer identity or symbol history");
      }
    }
  }
  return records;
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

export function validateSecurityListings(listings: readonly SecurityListing[]): readonly SecurityListing[] {
  for (const [index, listing] of listings.entries()) {
    if (listing.exchange !== "NSE" || !listing.securityId?.trim() || !listing.symbol?.trim()) {
      throw new TypeError("Invalid NSE security listing");
    }
    dateKey(listing.effectiveFrom);
    if (listing.effectiveTo !== undefined && dateKey(listing.effectiveTo) <= listing.effectiveFrom) {
      throw new RangeError("Invalid listing effective dates");
    }
    for (const prior of listings.slice(0, index)) {
      if (overlaps(listing, prior) &&
        (listing.securityId === prior.securityId || normalize(listing.symbol) === normalize(prior.symbol))) {
        throw new RangeError("Overlapping NSE security listing");
      }
    }
  }
  return listings;
}

export interface DatedMembership {
  securityId: string;
  effectiveFrom: string;
  effectiveTo?: string;
  sourceUrl: string;
  publishedAt: string;
  retrievedAt: string;
  quality: "verified" | "synthetic";
}

export interface Nifty50Membership extends DatedMembership {
  index: "NIFTY 50";
}

/** Industry classification is independent of index membership. */
export interface IndustryMembership extends DatedMembership {
  industry: string;
}

function validateMembership(record: DatedMembership): void {
  if (!record.securityId?.trim()) throw new TypeError("Missing membership security ID");
  dateKey(record.effectiveFrom);
  if (record.effectiveTo !== undefined && dateKey(record.effectiveTo) <= record.effectiveFrom) {
    throw new RangeError("Invalid membership effective dates");
  }
  const url = new URL(record.sourceUrl);
  if (url.protocol !== "https:" || url.username || url.password) throw new TypeError("Invalid membership source URL");
  if (timestamp(record.publishedAt) > timestamp(record.retrievedAt)) {
    throw new RangeError("Invalid membership source timestamps");
  }
  if (record.quality !== "verified" && record.quality !== "synthetic") {
    throw new TypeError("Invalid membership quality");
  }
}

export function validateNifty50Membership(records: readonly Nifty50Membership[]): readonly Nifty50Membership[] {
  for (const [index, record] of records.entries()) {
    validateMembership(record);
    if (record.index !== "NIFTY 50") throw new TypeError("Invalid index membership");
    if (records.slice(0, index).some((prior) => prior.securityId === record.securityId && overlaps(prior, record))) {
      throw new RangeError("Overlapping index membership");
    }
  }
  return records;
}

export function validateIndustryMembership(records: readonly IndustryMembership[]): readonly IndustryMembership[] {
  for (const [index, record] of records.entries()) {
    validateMembership(record);
    if (!record.industry?.trim()) throw new TypeError("Missing industry");
    if (records.slice(0, index).some((prior) => prior.securityId === record.securityId && overlaps(prior, record))) {
      throw new RangeError("Overlapping industry membership");
    }
  }
  return records;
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
