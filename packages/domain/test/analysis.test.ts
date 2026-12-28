import assert from "node:assert/strict";
import test from "node:test";
import { freeCashFlow, convertMoney } from "../src/financials.ts";
import { sectorShare } from "../src/sector-share.ts";
import { movingAverage } from "../src/technicals.ts";
import type { Evidence } from "../src/source.ts";
import type { FiscalPeriod, InstantPeriod } from "../src/period.ts";

const period = { kind: "fiscal-year", start: "2024-04-01", end: "2025-03-31" } as const;
function evidence<P extends FiscalPeriod | InstantPeriod>(id: string, value: number, period: P, unit: Evidence<number>["unit"] = "INR_crore") {
  const date = period.kind === "instant" ? period.date : period.end;
  return {
    id, value, unit, period, asOf: date + "T10:00:00Z", publishedAt: date + "T11:00:00Z",
    retrievedAt: date + "T12:00:00Z", sourceUrl: "https://example.com/source", quality: "verified",
  } as const;
}
function observation(issuerId: string, value: number) {
  return { issuerId, industry: "Banks", basis: "consolidated", metric: "revenue", evidence: evidence(issuerId, value, period) } as const;
}

test("normalizes scale and consistently subtracts capital expenditure", () => {
  assert.equal(convertMoney(200, "INR_lakh", "INR_crore"), 2);
  const operating = evidence("operating", 10, period);
  const capex = evidence("capex", -200, period, "INR_lakh");
  const result = freeCashFlow(operating, capex, "signed_cash_flow");
  assert.equal(result.value, 8);
  assert.deepEqual(result.inputEvidenceIds, ["operating", "capex"]);
  assert.equal(freeCashFlow(operating, { ...capex, value: 200 }, "positive_outflow").value, 8);
  assert.throws(() => freeCashFlow(operating, capex, "positive_outflow"), /sign/i);
  assert.throws(() => freeCashFlow(operating, { ...capex, period: { ...period, start: "2024-01-01" } }, "signed_cash_flow"), /period/i);
});

const company = observation("company", 30);
const peer = observation("peer", 70);
const universe = {
  label: "NSE-listed banks", classification: "NSE industry taxonomy", industry: "Banks",
  issuerIds: ["company", "peer"], version: "2025-03-31", period,
  scope: "all_nse_industry", coverage: "complete", sourceUrl: "https://example.com/industry-membership",
} as const;

test("requires complete peers and records a denominator including the company once", () => {
  const result = sectorShare(company, { universe, observations: [peer] }, "revenue", period);
  assert.equal(result.status, "available");
  if (result.status !== "available") return;
  assert.equal(result.value, 30);
  assert.equal(result.denominator.value, 100);
  assert.deepEqual(result.denominator.inputEvidenceIds, ["company", "peer"]);
  const incomplete = sectorShare(
    company, { universe: { ...universe, scope: "index" }, observations: [peer] }, "revenue", period,
  );
  assert.equal(incomplete.status, "insufficient_coverage");
  if (incomplete.status === "insufficient_coverage") assert.equal(incomplete.reason, "unverified_universe");
  const failures = [
    { peers: [], reason: "missing_peer" },
    { peers: [{ ...peer, evidence: { ...peer.evidence, value: -30 } }], reason: "nonpositive_denominator" },
    { peers: [{ ...peer, evidence: { ...peer.evidence, unit: "INR_lakh" as const } }], reason: "mixed_units" },
    { peers: [{ ...peer, evidence: { ...peer.evidence, quality: "stale" as const } }], reason: "unusable_evidence" },
    { peers: [{ ...peer, evidence: { ...peer.evidence, period: { ...period, start: "2024-01-01" } } }], reason: "mixed_periods" },
  ];
  for (const { peers, reason } of failures) {
    const result = sectorShare(company, { universe, observations: peers }, "revenue", period);
    assert.equal(result.status, "insufficient_coverage");
    if (result.status === "insufficient_coverage") assert.equal(result.reason, reason);
  }
});

test("adjusts pre-split closes and rejects stale or insufficient observations", () => {
  const closes = [
    evidence("old", 100, { kind: "instant", date: "2025-03-27" }, "INR_per_share"),
    evidence("new", 52, { kind: "instant", date: "2025-03-28" }, "INR_per_share"),
  ];
  const action = evidence("split", 2, { kind: "instant", date: "2025-03-28" }, "ratio");
  const options = {
    actionCoverage: {
      securityId: "example-security", sourceUrl: "https://example.com/splits", version: "1",
      from: "2025-03-27", through: "2025-03-28",
    },
    inputAdjustment: "raw",
    now: "2025-03-28T13:00:00Z", maxAgeMs: 86_400_000,
  } as const;
  const result = movingAverage(closes, [{ kind: "split", evidence: action }], 2, options);
  assert.equal(result.status, "available");
  if (result.status !== "available") return;
  assert.equal(result.value, 51);
  assert.equal(result.adjustment, "split_bonus_adjusted");
  assert.deepEqual(result.claim.inputEvidenceIds, ["old", "new", "split"]);
  assert.deepEqual(movingAverage(closes, [], 2, {
    ...options, actionCoverage: { ...options.actionCoverage, through: "2025-03-27" },
  }), { status: "unavailable", reason: "unknown_adjustment" });
  assert.deepEqual(movingAverage(closes, [], 2, {
    ...options, inputAdjustment: "split_bonus_adjusted", adjustedThrough: "2025-04-01",
  }), { status: "unavailable", reason: "unknown_adjustment" });
  assert.deepEqual(movingAverage(closes, [], 3, options), { status: "unavailable", reason: "insufficient_observations" });
  assert.deepEqual(movingAverage(closes, [], 2, { ...options, now: "2025-03-31T13:00:00Z" }), { status: "unavailable", reason: "stale_inputs" });
});

test("rejects incompatible accounting and duplicate sector inputs", () => {
  const alternatives = [
    { observations: [{ ...peer, basis: "standalone" as const }], reason: "mixed_basis" },
    { observations: [peer, peer], reason: "duplicate_issuer" },
    { observations: [{ ...peer, evidence: { ...peer.evidence, id: company.evidence.id } }], reason: "duplicate_evidence" },
  ];
  for (const { observations, reason } of alternatives) {
    const result = sectorShare(company, { universe, observations }, "revenue", period);
    assert.equal(result.status, "insufficient_coverage");
    if (result.status === "insufficient_coverage") assert.equal(result.reason, reason);
  }
});

test("applies cumulative split and bonus factors exactly once", () => {
  const closes = [
    evidence("close-1", 120, { kind: "instant", date: "2025-03-26" }, "INR_per_share"),
    evidence("close-2", 66, { kind: "instant", date: "2025-03-27" }, "INR_per_share"),
    evidence("close-3", 50, { kind: "instant", date: "2025-03-28" }, "INR_per_share"),
  ];
  const actions = [
    { kind: "split", evidence: evidence("split", 2, { kind: "instant", date: "2025-03-27" }, "ratio") },
    { kind: "bonus", evidence: evidence("bonus", 1.5, { kind: "instant", date: "2025-03-28" }, "ratio") },
  ] as const;
  const options = {
    actionCoverage: {
      securityId: "example-security", sourceUrl: "https://example.com/actions", version: "1",
      from: "2025-03-26", through: "2025-03-28",
    },
    now: "2025-03-28T13:00:00Z",
    maxAgeMs: 86_400_000,
  };
  const raw = movingAverage(closes, actions, 3, { ...options, inputAdjustment: "raw" });
  const adjusted = movingAverage([
    { ...closes[0]!, id: "adjusted-1", value: 40 },
    { ...closes[1]!, id: "adjusted-2", value: 44 },
    { ...closes[2]!, id: "adjusted-3" },
  ], actions, 3, {
    ...options, inputAdjustment: "split_bonus_adjusted", adjustedThrough: "2025-03-28",
  });
  assert.equal(raw.status, "available");
  assert.equal(adjusted.status, "available");
  if (raw.status !== "available" || adjusted.status !== "available") return;
  assert.ok(Math.abs(raw.value - (40 + 44 + 50) / 3) < 1e-12);
  assert.equal(raw.value, adjusted.value);
});
