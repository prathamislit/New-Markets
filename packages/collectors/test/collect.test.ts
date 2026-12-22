import assert from "node:assert/strict";
import { test } from "node:test";
import { checkBhavcopyObservation, checkCmObservation, classifyCmSession, collectCompany } from "../src/index.ts";
import { createRightsRegistry } from "../../rights/src/index.ts";

const issuer = {
  id: "synthetic-infy",
  symbol: "INFY",
  companyName: "Synthetic Infosys fixture",
  industry: "IT",
  effectiveFrom: "2026-01-01",
};
const retrievedAt = new Date("2026-11-23T05:04:00Z");
const quote = {
  updatedAt: "2026-11-23T05:03:30.012345678Z",
  stock: { symbol: "INFY", series: "EQ", lastTradedPrice: 1371, latestTimestamp: "2026-11-23 10:33:00" },
};
const rightsSource = { provider: "NSE", scope: "quote" } as const;
const rights = (collect: boolean) => createRightsRegistry([{
  source: rightsSource, termsUrl: "https://mock.example/terms",
  reviewedAt: "2026-11-01T00:00:00Z", expiresAt: "2026-12-01T00:00:00Z",
  permits: { collect },
}]);

function transport(payload: unknown): typeof fetch {
  return async (_, init) => {
    const request = JSON.parse(String(init?.body));
    switch (request.method) {
      case "initialize":
        return Response.json({
          jsonrpc: "2.0", id: request.id,
          result: { protocolVersion: "2025-11-25", capabilities: {}, serverInfo: { name: "mock", version: "1" } },
        });
      case "notifications/initialized":
        return new Response(null, { status: 202 });
      case "tools/list":
        return Response.json({ jsonrpc: "2.0", id: request.id,
          result: { tools: [{ name: "cm_get_stock_quote" }, { name: "fixture_close" }] } });
      case "tools/call":
        return Response.json({
          jsonrpc: "2.0", id: request.id,
          result: { content: [{ type: "text", text: JSON.stringify(payload) }] },
        });
      default:
        throw new Error("Unexpected method");
    }
  };
}
const cm = { endpoint: "https://mock.example/cm", rights: rights(false), rightsSource,
  synthetic: true, fetcher: transport(quote) } as const;

test("keeps holiday source dates and reports an absent Bhavcopy endpoint", async () => {
  const result = await collectCompany(issuer, new Date("2026-11-24T05:00:00Z"), {
    cm, marketDay: "holiday", retrievedAt,
  });
  assert.equal(result.freshness.marketDay, "holiday");
  assert.equal(result.freshness.cm, "synthetic");
  assert.equal(result.evidence[0].asOf, "2026-11-23T10:33:00+05:30");
  assert.equal(result.evidence[0].quality, "synthetic");
  assert.equal(result.failures.find(({ source }) => source === "bhavcopy")?.code, "unsupported");
});

test("fixed retrieval replay is byte-identical and ages seven days later", async () => {
  const options = { cm, retrievedAt };
  const first = await collectCompany(issuer, retrievedAt, options);
  const second = await collectCompany(issuer, retrievedAt, options);
  const aged = await collectCompany(issuer, new Date("2026-11-30T05:04:00Z"), options);
  assert.equal(JSON.stringify(first), JSON.stringify(second));
  assert.deepEqual(first.evidence, aged.evidence);
  assert.equal(first.freshness.cm, "synthetic");
  assert.equal(aged.freshness.cm, "synthetic");
  assert.equal(aged.evidence[0].asOf, first.evidence[0].asOf);
});

test("source outages preserve other valid evidence", async () => {
  const result = await collectCompany(issuer, retrievedAt, {
    cm, filings: async () => { throw new Error("unavailable"); },
  });
  assert.equal(result.evidence.length, 1);
  assert.equal(result.failures.find(({ source }) => source === "filings")?.code, "upstream");
});

test("observation canaries reject wrong symbols and separate historical support", async () => {
  const invalid = await checkCmObservation(issuer, retrievedAt, {
    ...cm, fetcher: transport({ ...quote, stock: { ...quote.stock, symbol: "TCS" } }),
  });
  assert.equal(invalid.status, "invalid");
  assert.equal((await checkCmObservation(issuer, retrievedAt, cm)).status, "synthetic");
  assert.equal((await checkBhavcopyObservation(issuer, retrievedAt)).status, "unsupported");
});

test("unknown collection permissions prevent traffic", async () => {
  const outcome = await checkCmObservation(issuer, retrievedAt, {
    ...cm, synthetic: false, fetcher: async () => assert.fail("unexpected fetch"),
  });
  assert.equal(outcome.status, "rights-unverified");
});

test("CM cache update cannot make an older exchange observation fresh", async () => {
  const current = new Date("2026-11-29T08:00:00Z");
  const observed = await checkCmObservation(issuer, current, {
    ...cm, synthetic: false, endpoint: "https://mcp.nseindia.in/cmmkt/mcp",
    rights: rights(true),
    fetcher: transport({ ...quote, updatedAt: "2026-11-29T07:59:00Z" }),
  });
  assert.deepEqual(observed, {
    status: "stale", asOf: "2026-11-23T10:33:00+05:30",
    cacheUpdatedAt: "2026-11-29T07:59:00Z", unit: "INR_per_share",
  });
});

test("Bhavcopy checks the requested completed session and strips prices from probe results", async () => {
  const source = {
    ...cm, synthetic: false, rights: rights(true),
    endpoint: "https://mcp.nseindia.in/bhavcopy/cm/mcp",
    tradingDay: "2026-11-24",
    closeTool: {
      name: "fixture_close",
      args: (symbol: string, date: string) => ({ symbol, date }),
      decode: () => ({
        symbol: "INFY", series: "EQ", asOf: "2026-11-23T15:30:00+05:30",
        cacheUpdatedAt: "2026-11-23T11:00:00Z", price: 1371,
      }),
    },
  };
  const current = new Date("2026-11-25T05:04:00Z");
  assert.equal((await checkBhavcopyObservation(issuer, current, source)).status, "stale");
  assert.deepEqual(await checkBhavcopyObservation(issuer, current, {
    ...source, tradingDay: "2026-11-23",
  }), {
    status: "fresh", asOf: "2026-11-23T15:30:00+05:30",
    cacheUpdatedAt: "2026-11-23T11:00:00Z", unit: "INR_per_share",
  });
});

test("a transient upstream failure retries once before returning evidence", async () => {
  const fallback = transport(quote);
  let requests = 0;
  const fetcher: typeof fetch = (input, init) => {
    requests++;
    if (requests === 1) return Promise.resolve(new Response(null, { status: 503 }));
    return fallback(input, init);
  };
  assert.equal((await checkCmObservation(issuer, retrievedAt, { ...cm, fetcher })).status, "synthetic");
  assert.equal(requests, 5);
});

test("rejects an unlisted tool before calling it", async () => {
  let called = false;
  const fetcher: typeof fetch = async (input, init) => {
    const method = JSON.parse(String(init?.body)).method;
    if (method === "tools/list") return Response.json({ jsonrpc: "2.0", id: 2,
      result: { tools: [{ name: "unrelated_tool" }] } });
    if (method === "tools/call") called = true;
    return transport(quote)(input, init);
  };
  const result = await checkCmObservation(issuer, retrievedAt, { ...cm, fetcher });
  assert.equal(result.status, "unavailable");
  assert.equal(called, false);
});

test("rejects an unreviewed destination without network traffic", async () => {
  const result = await checkCmObservation(issuer, retrievedAt, {
    ...cm, synthetic: false, rights: rights(true),
    endpoint: "https://mock.example/redirect", fetcher: async () => assert.fail("unexpected fetch"),
  });
  assert.equal(result.status, "invalid");
});

test("NSE collection rejects an unrelated provider grant", async () => {
  const unrelated = {provider: "Other", scope: "quote"} as const;
  const granted = createRightsRegistry([{source: unrelated, termsUrl: "https://other.example/terms",
    reviewedAt: "2026-11-01T00:00:00Z", expiresAt: "2026-12-01T00:00:00Z",
    permits: {collect: true}}]);
  const result = await checkCmObservation(issuer, retrievedAt, {
    ...cm, synthetic: false, endpoint: "https://mcp.nseindia.in/cmmkt/mcp",
    rights: granted, rightsSource: unrelated,
    fetcher: async () => assert.fail("unrelated grant must not fetch"),
  });
  assert.equal(result.status, "rights-unverified");
});

test("verified sessions distinguish intraday, close, holiday, and new opening", () => {
  const session = {quality: "verified", sourceUrl: "https://www.nseindia.in/calendar",
    verifiedAt: "2026-11-23T03:00:00Z", openAt: "2026-11-23T03:45:00Z",
    closeAt: "2026-11-23T10:00:00Z", nextOpenAt: "2026-11-25T03:45:00Z"} as const;
  const age = 15 * 60_000;
  assert.equal(classifyCmSession("2026-11-23T05:03:00Z", new Date("2026-11-23T05:04:00Z"), age, session), "fresh");
  assert.equal(classifyCmSession("2026-11-23T03:40:00Z", new Date("2026-11-23T03:42:00Z"), age, session), "stale");
  assert.equal(classifyCmSession("2026-11-23T09:59:00Z", new Date("2026-11-23T12:00:00Z"), age, session), "session-close");
  assert.equal(classifyCmSession("2026-11-23T09:59:00Z", new Date("2026-11-24T12:00:00Z"), age, session), "session-close");
  assert.equal(classifyCmSession("2026-11-23T09:59:00Z", new Date("2026-11-25T04:00:00Z"), age, session), "stale");
  assert.equal(classifyCmSession("2026-11-23T09:59:00Z", new Date("2026-11-24T12:00:00Z"), age), "stale");
  assert.equal(classifyCmSession("2026-11-23T10:30:00Z", new Date("2026-11-24T12:00:00Z"), age, session), "stale");
  assert.equal(classifyCmSession("2026-11-23T09:59:00Z", new Date("2026-11-24T12:00:00Z"), age,
    {...session, sourceUrl: "https://unrelated.example/calendar"}), "stale");
});

test("CM probe exposes dated session status without returning price", async () => {
  const current = new Date("2026-11-24T12:00:00Z");
  const source = {
    ...cm, synthetic: false, rights: rights(true), endpoint: "https://mcp.nseindia.in/cmmkt/mcp",
    session: {quality: "verified", sourceUrl: "https://www.nseindia.in/calendar",
      verifiedAt: "2026-11-23T03:00:00Z", openAt: "2026-11-23T03:45:00Z",
      closeAt: "2026-11-23T10:00:00Z", nextOpenAt: "2026-11-25T03:45:00Z"} as const,
    fetcher: transport({...quote, updatedAt: "2026-11-23T10:01:00Z",
      stock: {...quote.stock, latestTimestamp: "2026-11-23 15:29:00"}}),
  };
  const observed = await checkCmObservation(issuer, current, source);
  assert.deepEqual(observed, {status: "session-close", asOf: "2026-11-23T15:29:00+05:30",
    cacheUpdatedAt: "2026-11-23T10:01:00Z", unit: "INR_per_share"});
  assert.equal(JSON.stringify(observed).includes("1371"), false);
});
