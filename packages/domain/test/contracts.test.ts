import assert from "node:assert/strict";
import test from "node:test";
import {
  resolveIssuer, resolveNseSecurity, validateIssuer, validateIssuerCatalog,
  validateSecurityListings, validateNifty50Membership, validateIndustryMembership,
} from "../src/issuer.ts";
import { validateEvidence, indexEvidence } from "../src/source.ts";
import { validatePeriod } from "../src/period.ts";
import { validateClaim } from "../src/claim.ts";

const issuer = {
  id: "issuer-1", symbol: "AAA", companyName: "Old Name",
  industry: "Banks", effectiveFrom: "2010-01-01", effectiveTo: "2020-01-01",
};
const renamed = {
  id: "issuer-1", symbol: "BBB", companyName: "New Name",
  industry: "Banks", effectiveFrom: "2020-01-01",
};
const reused = { ...renamed, id: "issuer-2", symbol: "AAA", companyName: "Other Name" };

test("uses effective dates when a symbol changes or is reused", () => {
  const issuers = [issuer, renamed, reused];
  assert.deepEqual(resolveIssuer(issuers, " aaa ", "2019-12-31"), { status: "resolved", issuer });
  assert.deepEqual(resolveIssuer(issuers, "AAA", "2020-01-01"), { status: "resolved", issuer: reused });
  assert.deepEqual(resolveIssuer(issuers, "NEW NAME", "2020-01-01"), { status: "resolved", issuer: renamed });
  assert.deepEqual(resolveIssuer(issuers, "Old Name", "2020-01-01"), { status: "not_found" });
});

test("rejects ambiguous exact names and invalid effective dates", () => {
  assert.equal(resolveIssuer([issuer, { ...issuer, id: "issuer-2" }], "Old Name", "2019-01-01").status, "ambiguous");
  assert.throws(() => validateIssuer({ ...issuer, effectiveFrom: "" }), /date/i);
  assert.throws(() => resolveIssuer([issuer], "AAA", "2020-02-30"), /date/i);
});

const evidence = {
  id: "source-1", value: 1, unit: "INR_crore", period: { kind: "instant", date: "2025-02-28" },
  sourceUrl: "https://example.com/filing", publishedAt: "2025-03-01T08:00:00Z",
  retrievedAt: "2025-03-01T09:00:00Z", asOf: "2025-02-28T10:00:00Z", quality: "verified",
} as const;

test("validates evidence values, timestamps, units and uniqueness", () => {
  assert.equal(validateEvidence(evidence), evidence);
  assert.throws(() => validateEvidence({ ...evidence, unit: "unknown" }), /unit/i);
  assert.throws(() => validateEvidence({ ...evidence, value: NaN }), /value/i);
  assert.throws(() => validateEvidence({ ...evidence, publishedAt: "" }), /timestamp/i);
  assert.throws(() => indexEvidence([evidence, evidence]), /duplicate/i);
});

test("validates fiscal period endpoints and claim lineage", () => {
  assert.throws(() => validatePeriod({ kind: "fiscal-year", start: "2025-04-01", end: "2025-03-31" }), /period/i);
  assert.throws(() => validatePeriod({ kind: "fiscal-quarter", start: "2025-02-29", end: "2025-04-30" }), /date/i);
  const claim = { id: "claim", value: 2, unit: "INR_crore", formula: "x * 2", inputEvidenceIds: ["source-1"] } as const;
  assert.equal(validateClaim(claim, indexEvidence([evidence])), claim);
  assert.throws(() => validateClaim({ ...claim, inputEvidenceIds: ["missing"] }, indexEvidence([evidence])), /missing/i);
});

test("keeps security identity independent of an issuer or its symbol", () => {
  const first = { securityId: "security-1", exchange: "NSE", symbol: "AAA", effectiveFrom: "2010-01-01", effectiveTo: "2020-01-01" } as const;
  const second = { ...first, securityId: "security-2", effectiveFrom: "2020-01-01", effectiveTo: undefined };
  assert.deepEqual(resolveNseSecurity([first, second], "AAA", "2019-12-31"), { status: "resolved", listing: first });
  assert.deepEqual(resolveNseSecurity([first, second], "AAA", "2020-01-01"), { status: "resolved", listing: second });
});

test("rejects overlapping issuer and listing identities at ingestion", () => {
  assert.equal(validateIssuerCatalog([issuer, renamed, reused]).length, 3);
  assert.throws(() => validateIssuerCatalog([issuer, { ...issuer, id: "issuer-2" }]), /overlapping/i);
  assert.throws(() => validateIssuerCatalog([issuer, { ...issuer, symbol: "CCC" }]), /overlapping/i);
  const listing = { securityId: "s1", exchange: "NSE", symbol: "AAA", effectiveFrom: "2020-01-01" } as const;
  assert.throws(() => validateSecurityListings([listing, { ...listing, securityId: "s2" }]), /overlapping/i);
  assert.equal(validateSecurityListings([listing, { ...listing, securityId: "s2", effectiveFrom: "2010-01-01", effectiveTo: "2020-01-01" }]).length, 2);
});

test("versions Nifty 50 and industry membership with independent provenance", () => {
  const membership = {
    securityId: "s1", index: "NIFTY 50", effectiveFrom: "2025-01-01",
    sourceUrl: "https://www.niftyindices.com/example", publishedAt: "2025-01-01T10:00:00Z",
    retrievedAt: "2025-01-02T10:00:00Z", quality: "synthetic",
  } as const;
  assert.deepEqual(validateNifty50Membership([membership]), [membership]);
  assert.throws(() => validateNifty50Membership([membership, membership]), /overlapping/i);
  assert.throws(() => validateNifty50Membership([{ ...membership, retrievedAt: "2024-12-31T10:00:00Z" }]), /timestamp/i);
  assert.throws(() => validateNifty50Membership([{ ...membership, sourceUrl: "http://example.com" }]), /source/i);
  const industry = { ...membership, index: undefined, industry: "Banking" };
  assert.deepEqual(validateIndustryMembership([industry]), [industry]);
  assert.throws(() => validateIndustryMembership([{ ...industry, industry: "" }]), /industry/i);
});
