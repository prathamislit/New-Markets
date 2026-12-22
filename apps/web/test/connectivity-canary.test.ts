import {expect, test} from "vitest";
import {discoverEndpoint, handleCanaryRequest} from "../api/connectivity-canary.ts";

const request = new Request("https://preview.example/api/connectivity-canary");
let calls = 0;
const stub = (async (endpoint) => {
  calls++;
  return {endpoint:endpoint.name, discovery:{status:"available",toolCount:1,latencyMs:2},
    observation:{status:endpoint.name === "cm" ? "rights-unverified" : "unsupported", detail:"No observation attempted"}};
}) as typeof discoverEndpoint;

test("canary cannot execute outside the enabled preview", async () => {
  calls = 0;
  for (const env of [{}, {VERCEL_ENV: "production", CANARY_ENABLED: "1"}, {VERCEL_ENV: "preview"}]) {
    const response = await handleCanaryRequest(request, env, stub);
    expect(response.status).toBe(404);
  }
  expect(calls).toBe(0);
});

test("preview returns sanitized discovery and no cache", async () => {
  const response = await handleCanaryRequest(request, {VERCEL_ENV: "preview", CANARY_ENABLED: "1"}, stub);
  expect(response.status).toBe(200);
  expect(response.headers.get("Cache-Control")).toBe("no-store");
  expect((await response.json()).endpoints[0].observation.status).toBe("rights-unverified");
});

test("observation requires a separate preview switch", async () => {
  const requested = new Request("https://preview.example/api/connectivity-canary?observe=1");
  const observed: boolean[] = [];
  const probe = (async (_endpoint, _fetcher, _clock, observe) => {
    observed.push(Boolean(observe));
    return {endpoint:"cm", discovery:{status:"available",toolCount:1,latencyMs:0},
      observation:{status:"rights-unverified",detail:"No observation attempted"}};
  }) as typeof discoverEndpoint;
  await handleCanaryRequest(requested, {VERCEL_ENV:"preview", CANARY_ENABLED:"1"}, probe);
  expect(observed).toEqual([false,false]);
  observed.length = 0;
  await handleCanaryRequest(requested, {VERCEL_ENV:"preview", CANARY_ENABLED:"1", CANARY_OBSERVE_ENABLED:"1"}, probe);
  expect(observed).toEqual([true,true]);
});

test("dated observation uses exchange time and never returns prices", async () => {
  const now = Date.parse("2026-12-21T02:25:00Z");
  const fetcher = (async (_url: string, init?: RequestInit) => {
    const request = JSON.parse(String(init?.body));
    if (request.method === "notifications/initialized") return new Response(null, {status: 202});
    const result = request.method === "initialize"
      ? {protocolVersion: "2025-11-25", capabilities: {}, serverInfo: {name: "NSE", version: "1"}}
      : request.method === "tools/list" ? {tools: [{name: "cm_get_stock_quote"}]}
      : {content: [{type: "text", text: JSON.stringify({updatedAt: "2026-12-21T02:24:00Z",
        stock: {symbol: "RELIANCE", series: "EQ", lastTradedPrice: 1246,
          latestTimestamp: "2026-12-18 16:00:27"}})}]};
    return new Response(JSON.stringify({jsonrpc: "2.0", id: request.id, result}),
      {headers: {"Content-Type": "application/json"}});
  }) as typeof fetch;
  const result = await discoverEndpoint({name: "cm", url: "https://mcp.nseindia.in/cmmkt/mcp"}, fetcher, () => now, true);
  expect(result.discovery.status).toBe("available");
  expect(result.observation.status).toBe("stale");
  expect(result.observation.asOf).toBe("2026-12-18T10:30:27.000Z");
  expect(JSON.stringify(result)).not.toContain("1246");
});
