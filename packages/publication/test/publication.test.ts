import assert from "node:assert/strict";
import {generateKeyPairSync} from "node:crypto";
import test from "node:test";
import {createRightsRegistry} from "../../rights/src/index.ts";
import {draftDigest, publishApprovedReport, signLocalApproval, type ReportDraft} from "../src/index.ts";

const {privateKey, publicKey} = generateKeyPairSync("ed25519");
const now = new Date("2026-12-20T12:00:00.000Z");
const approvedAt = "2026-12-20T11:00:00.000Z";
const source = {provider: "exchange", scope: "fact"} as const;
const own = {provider: "research", scope: "original-analysis"} as const;
const entry = (s: typeof source | typeof own, permits: {publicDisplay?: boolean; publicDerivative?: boolean}) => ({
  source: s,
  termsUrl: "https://example.org/terms",
  publicSourceUrl: "https://example.org/source",
  reviewedAt: "2026-12-01T00:00:00.000Z",
  expiresAt: "2027-01-01T00:00:00.000Z",
  permits,
});
const rights = createRightsRegistry([
  entry(source, {publicDerivative: true, publicDisplay: true}), entry(own, {publicDisplay: true}),
]);

function draft(): ReportDraft {
  return {
    id: "report-1", issuerId: "issuer-1", createdAt: "2026-12-20T10:30:00.000Z",
    evidence: [{id: "revenue", value: 100, unit: "INR_crore", period: {kind: "fiscal-year", start: "2025-04-01", end: "2026-03-31"},
      sourceUrl: "https://example.org/filing", publishedAt: "2026-12-19T08:00:00Z",
      retrievedAt: "2026-12-20T10:00:00Z", asOf: "2026-03-31T00:00:00Z", quality: "verified", source}],
    claims: [{id: "revenue-growth", value: 100, unit: "INR_crore", formula: "direct evidence",
      inputEvidenceIds: ["revenue"]}],
    items: [{id: "summary", source: own, value: "Revenue was reported in the filing.",
      unit: "text", asOf: "2026-03-31T00:00:00Z", stale: false, claimIds: ["revenue-growth"]}],
  };
}

test("publishes exactly signed, sourced, permitted analysis", () => {
  const report = draft();
  const approval = signLocalApproval(report, approvedAt, true, privateKey);
  const published = publishApprovedReport(report, approval, publicKey, rights, now);
  assert.equal(published.digest, draftDigest(report));
  assert.equal(published.items.length, 1);
  assert.equal(published.items[0]?.value, "Revenue was reported in the filing.");
  assert.equal(JSON.stringify(published).includes("inputEvidenceIds"), false);
});

test("requires local confirmation and rejects missing or forged approvals", () => {
  const report = draft();
  assert.throws(() => signLocalApproval(report, approvedAt, false, privateKey), /approval required/);
  assert.throws(() => publishApprovedReport(report, undefined, publicKey, rights, now), /Missing local approval/);
  const signed = signLocalApproval(report, approvedAt, true, privateKey);
  assert.throws(() => publishApprovedReport(report, {...signed, signature: "AAAA"}, publicKey, rights, now), /signature/);
  const other = generateKeyPairSync("ed25519");
  assert.throws(() => publishApprovedReport(report, signed, other.publicKey, rights, now), /signature/);
});

test("altered report text, claim inputs, and new evidence invalidate approval", () => {
  const report = draft();
  const signed = signLocalApproval(report, approvedAt, true, privateKey);
  const modified = {...report, items: [{...report.items[0]!, value: "Buy this stock."}]};
  assert.throws(() => publishApprovedReport(modified, signed, publicKey, rights, now), /does not match/);
  const changedClaim = {...report, claims: [{...report.claims[0]!, inputEvidenceIds: ["missing"]}]};
  assert.throws(() => publishApprovedReport(changedClaim, signed, publicKey, rights, now), /does not match/);
  const changedEvidence = {...report, evidence: [{...report.evidence[0]!, value: 200}]};
  assert.throws(() => publishApprovedReport(changedEvidence, signed, publicKey, rights, now), /does not match/);
});

test("rejects missing lineage, denied inputs, synthetic sources, and unpublishable items", () => {
  const variants: ReportDraft[] = [
    {...draft(), claims: []},
    {...draft(), claims: [{...draft().claims[0]!, inputEvidenceIds: ["missing"]}]},
    {...draft(), evidence: [{...draft().evidence[0]!, quality: "synthetic"}]},
    {...draft(), items: [{...draft().items[0]!, value: 42}]},
  ];
  for (const report of variants) {
    const approval = signLocalApproval(report, approvedAt, true, privateKey);
    assert.throws(() => publishApprovedReport(report, approval, publicKey, rights, now));
  }
  const report = draft();
  const denied = createRightsRegistry([entry(source, {}), entry(own, {publicDisplay: true})]);
  assert.throws(() => publishApprovedReport(report, signLocalApproval(report, approvedAt, true, privateKey), publicKey, denied, now), /Denied input/);
});

test("numeric facts must match a direct evidence claim", () => {
  const report = draft();
  const item = {...report.items[0]!, source, value: 100, unit: "INR_crore"};
  const valid = {...report, items: [item]};
  const published = publishApprovedReport(valid, signLocalApproval(valid, approvedAt, true, privateKey), publicKey, rights, now);
  assert.equal(published.items[0]?.value, 100);
  assert.equal(published.items[0]?.sourceUrl, "https://example.org/filing");
  for (const altered of [
    {...valid, items: [{...item, value: 101}]},
    {...valid, items: [{...item, unit: "percent"}]},
    {...valid, items: [{...item, asOf: "2026-12-19T08:00:00Z"}]},
    {...valid, claims: [{...valid.claims[0]!, value: 101}]},
    {...valid, claims: [{...valid.claims[0]!, formula: "arbitrary expression"}]},
  ]) {
    assert.throws(() => publishApprovedReport(altered, signLocalApproval(altered, approvedAt, true, privateKey), publicKey, rights, now));
  }
});

test("narrative numerics fail closed despite a valid citation and approval", () => {
  const report = draft();
  for (const value of ["Revenue was ₹100 crore.", "Market share was 10%.", "Price was $5."]) {
    const altered = {...report, items: [{...report.items[0]!, value}]};
    assert.throws(() => publishApprovedReport(altered, signLocalApproval(altered, approvedAt, true, privateKey), publicKey, rights, now), /Unbound narrative numeric/);
  }
});
