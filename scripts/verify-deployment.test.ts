import assert from "node:assert/strict";
import test from "node:test";
import { parseReleaseManifest, verifyDeployment } from "./verify-deployment.ts";
import { verifyHeartbeat } from "./verify-heartbeat.ts";

const expected = parseReleaseManifest({
  commitSha: "a".repeat(40),
  artifactDigest: "b".repeat(64),
  deploymentId: "dpl_test",
  schemaVersion: 1,
  dataDate: "2026-11-23",
});

const company = {
  issuerId: "test-issuer",
  evidence: [{ asOf: "2026-11-23T23:50:00.000Z", sourceUrl: "https://source.example/report" }],
};
const baseUrl = "https://site.example";
const now = new Date("2026-11-30T07:00:00Z");

function transport(manifest: unknown, payload: unknown = company): typeof fetch {
  return async (resource, options) => {
    assert.equal(options?.redirect, "error");
    const url = new URL(resource as URL);
    assert.equal(url.origin, baseUrl);
    if (url.pathname === "/api/release-manifest") return Response.json(manifest);
    assert.equal(url.pathname, "/api/company/test-issuer");
    return Response.json(payload);
  };
}

test("checks deployed provenance and a dated company evidence response", async () => {
  await verifyDeployment(expected, baseUrl, company.issuerId, now, transport(expected));
});

test("rejects all five provenance mismatches", async () => {
  const alterations = {
    commitSha: "c".repeat(40),
    artifactDigest: "d".repeat(64),
    deploymentId: "dpl_wrong",
    schemaVersion: 2,
    dataDate: "2026-11-22",
  };
  for (const [key, value] of Object.entries(alterations)) {
    const wrong = transport({ ...expected, [key]: value });
    await assert.rejects(verifyDeployment(expected, baseUrl, company.issuerId, now, wrong), new RegExp(key));
  }
});

test("rejects eight-day-old evidence, impossible dates and the wrong issuer", async () => {
  const staleClock = new Date("2026-12-01T00:00:00Z");
  await assert.rejects(
    verifyDeployment(expected, baseUrl, company.issuerId, staleClock, transport(expected)),
    /older than seven days/,
  );
  assert.throws(() => parseReleaseManifest({ ...expected, dataDate: "2026-02-30" }), /Invalid source data date/);
  const wrongIssuer = transport(expected, { ...company, issuerId: "different" });
  await assert.rejects(verifyDeployment(expected, baseUrl, company.issuerId, now, wrongIssuer), /wrong issuer/);
});

test("rejects absent, unsecured or mismatched evidence timestamps", async () => {
  for (const item of [
    { sourceUrl: "https://source.example/report" },
    { asOf: "2026-11-23T23:59:00Z", sourceUrl: "http://source.example/report" },
    { asOf: "2026-11-22T23:59:00Z", sourceUrl: "https://source.example/report" },
  ]) {
    const missingDates = transport(expected, { ...company, evidence: [item] });
    await assert.rejects(verifyDeployment(expected, baseUrl, company.issuerId, now, missingDates));
  }
});

test("the independent watchdog reports missed and previously recovered failures", async () => {
  const heartbeatUrl = "https://worker.example/health";
  const mockWatchdog = (payload: unknown, status: number): typeof fetch => async (resource, options) => {
    assert.equal(String(resource), heartbeatUrl);
    assert.equal(new Headers(options?.headers).get("Authorization"), "Bearer synthetic-token");
    return Response.json(payload, { status });
  };

  const missing = mockWatchdog({ status: "unhealthy", issues: ["missing_heartbeat"] }, 503);
  await assert.rejects(verifyHeartbeat(heartbeatUrl, "synthetic-token", missing), /missing_heartbeat/);

  const counters = { missedTicks: 1, failedAttempts: 2 };
  const recovered = mockWatchdog({ status: "healthy", issues: [], heartbeat: counters }, 200);
  await assert.rejects(verifyHeartbeat(heartbeatUrl, "synthetic-token", recovered), /reviewed baseline/);
  await verifyHeartbeat(heartbeatUrl, "synthetic-token", recovered, counters);
});
