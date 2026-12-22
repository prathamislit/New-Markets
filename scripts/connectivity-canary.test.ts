import assert from "node:assert/strict";
import test from "node:test";
import {runConnectivityCanary} from "./connectivity-canary.ts";
import {cmMarketEndpoint} from "../packages/collectors/src/cm-market.ts";
import {bhavcopyEndpoint} from "../packages/collectors/src/bhavcopy.ts";
import {createRightsRegistry} from "../packages/rights/src/index.ts";

const now = new Date("2026-12-18T10:00:00Z");
const issuer = {id: "issuer-1", symbol: "RELIANCE", companyName: "Reliance Industries", industry: "Diversified", effectiveFrom: "2000-01-01"};
const negotiation = {protocolVersion: "2025-06-18", capabilities: {tools: {}}, serverInfo: {name: "nse", version: "1"}};
const rightsSource = {provider: "NSE", scope: "quote"} as const;
const rights = (collect: boolean) => createRightsRegistry([{
  source: rightsSource, termsUrl: "https://example.org/terms",
  reviewedAt: "2026-12-01T00:00:00Z", expiresAt: "2027-01-01T00:00:00Z",
  permits: {collect},
}]);

test("discovers two endpoints independently without unreviewed collection", async () => {
  const methods: string[] = [];
  const fetcher: typeof fetch = async (input, init) => {
    const url = String(input);
    const request = JSON.parse(String(init?.body));
    methods.push(`${url}:${request.method}`);
    if (url === bhavcopyEndpoint) throw new Error("upstream unavailable");
    if (request.method === "notifications/initialized") return new Response(null, {status: 202});
    return Response.json({jsonrpc: "2.0", id: request.id,
      result: request.method === "initialize" ? negotiation : {tools: [{name: "cm_get_stock_quote"}]}});
  };
  const result = await runConnectivityCanary({runtime: "vercel-preview", revision: "abc", timeoutMs: 1000,
    fetcher, issuer, cmSource: {endpoint: cmMarketEndpoint, fetcher,
      rights: rights(false), rightsSource}}, now);
  assert.equal(result.endpoints[0].discovery.status, "available");
  assert.equal(result.endpoints[0].observation.status, "rights-unverified");
  assert.equal(result.endpoints[1].discovery.status, "unavailable");
  assert.equal(result.endpoints[1].observation.status, "unsupported");
  assert.equal(methods.some(method => method.endsWith("tools/call")), false);
  assert.equal(JSON.stringify(result).includes("lastTradedPrice"), false);
});

test("returns metadata, never quote values, after authorized observation", async () => {
  let calls = 0;
  const fetcher: typeof fetch = async (_, init) => {
    const request = JSON.parse(String(init?.body));
    if (request.method === "notifications/initialized") return new Response(null, {status: 202});
    if (request.method === "tools/call") {
      calls++;
      return Response.json({jsonrpc: "2.0", id: request.id, result: {structuredContent: {
        updatedAt: "2026-12-18T09:55:00Z", stock: {symbol: "RELIANCE", series: "EQ",
          lastTradedPrice: 12345.67, latestTimestamp: "2026-12-18 15:20:00"}}}});
    }
    return Response.json({jsonrpc: "2.0", id: request.id,
      result: request.method === "initialize" ? negotiation : {tools: [{name: "cm_get_stock_quote"}]}});
  };
  const result = await runConnectivityCanary({runtime: "local", revision: "abc", timeoutMs: 1000,
    fetcher, issuer, cmSource: {endpoint: cmMarketEndpoint, fetcher,
      rights: rights(true), rightsSource,
      session: {quality: "verified", sourceUrl: "https://www.nseindia.in/calendar",
        verifiedAt: "2026-12-18T03:00:00Z", openAt: "2026-12-18T03:45:00Z",
        closeAt: "2026-12-18T10:00:00Z", nextOpenAt: "2026-12-21T03:45:00Z"}}}, now);
  assert.equal(calls, 1);
  assert.equal(result.endpoints[0].observation.status, "fresh");
  assert.equal(JSON.stringify(result).includes("12345.67"), false);
  assert.equal(JSON.stringify(result).includes("RELIANCE"), false);
});

test("bounds timeout and refuses missing runtime identity", async () => {
  await assert.rejects(runConnectivityCanary({runtime: "", revision: "abc", timeoutMs: 100}), /runtime/);
  await assert.rejects(runConnectivityCanary({runtime: "local", revision: "abc", timeoutMs: 10000}), /timeout/);
});
