import {expect, test} from "vitest";
import {handleCanaryRequest, type discoverEndpoint} from "../api/connectivity-canary.ts";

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
