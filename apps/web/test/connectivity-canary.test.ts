import {expect, test} from "vitest";
import {handleCanaryRequest} from "../api/connectivity-canary.ts";
import type {runConnectivityCanary} from "../../../scripts/connectivity-canary.ts";

const request = new Request("https://preview.example/api/connectivity-canary");
let calls = 0;
const stub = (async () => {
  calls++;
  return {runtime: "vercel-preview", revision: "abc", checkedAt: "2026-12-20T00:00:00Z", endpoints: [
    {endpoint: "cm", discovery: {status: "available", toolCount: 1, latencyMs: 2}, observation: {status: "rights-unverified", detail: "No grant"}},
    {endpoint: "bhavcopy", discovery: {status: "available", toolCount: 1, latencyMs: 3}, observation: {status: "unsupported", detail: "Schema unavailable"}},
  ]};
}) as typeof runConnectivityCanary;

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
