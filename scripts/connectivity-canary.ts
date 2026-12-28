import {pathToFileURL} from "node:url";
import {connectNse} from "../packages/collectors/src/nse-client.ts";
import {cmMarketEndpoint, checkCmObservation} from "../packages/collectors/src/cm-market.ts";
import {bhavcopyEndpoint} from "../packages/collectors/src/bhavcopy.ts";
import type {MarketSource, ObservationProbe} from "../packages/collectors/src/market-source.ts";
import type {IssuerId} from "../packages/domain/src/issuer.ts";

export interface CanaryConfiguration {
  runtime: string;
  revision: string;
  timeoutMs: number;
  /** No collection call is made without a dated, reviewed grant. */
  cmSource?: MarketSource;
  issuer?: IssuerId;
  fetcher?: typeof fetch;
}

interface Discovery {
  status: "available" | "unavailable";
  toolCount: number;
  latencyMs: number;
  detail?: string;
}

export interface EndpointCanary {
  endpoint: "cm" | "bhavcopy";
  discovery: Discovery;
  observation: ObservationProbe;
}

export interface CanaryResult {
  runtime: string;
  revision: string;
  checkedAt: string;
  endpoints: readonly EndpointCanary[];
}

/** Returns metadata only. Never return raw MCP payloads or quote values. */
export async function runConnectivityCanary(
  config: CanaryConfiguration,
  now: Date = new Date(),
  clock: () => number = Date.now,
): Promise<CanaryResult> {
  if (!Number.isInteger(config.timeoutMs) || config.timeoutMs < 100 || config.timeoutMs > 5000) {
    throw new RangeError("Canary timeout must be 100-5000ms");
  }
  if (!Number.isFinite(now.getTime()) || !config.runtime.trim() || !config.revision.trim()) {
    throw new TypeError("Canary runtime, revision and clock are required");
  }
  const probe = async (endpoint: "cm" | "bhavcopy", url: string): Promise<EndpointCanary> => {
    const started = clock();
    const result = await connectNse(url, config.timeoutMs, config.fetcher);
    const discovery: Discovery = result.ok
      ? {status: "available", toolCount: result.toolCount, latencyMs: Math.max(0, clock() - started)}
      : {status: "unavailable", toolCount: 0, latencyMs: Math.max(0, clock() - started), detail: result.error};
    let observation: ObservationProbe = {status: "rights-unverified", detail: "Collection permission not configured"};
    if (result.ok && endpoint === "cm" && config.cmSource && config.issuer) {
      observation = await checkCmObservation(config.issuer, now, config.cmSource);
    } else if (endpoint === "bhavcopy") {
      observation = {status: "unsupported", detail: "Verified Bhavcopy close-tool schema unavailable"};
    }
    return {endpoint, discovery, observation};
  };
  const endpoints = await Promise.all([
    probe("cm", cmMarketEndpoint),
    probe("bhavcopy", bhavcopyEndpoint),
  ]);
  return {runtime: config.runtime, revision: config.revision, checkedAt: now.toISOString(), endpoints};
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const timeoutMs = Number(process.env.CANARY_TIMEOUT_MS ?? "2500");
  runConnectivityCanary({runtime: process.env.CANARY_RUNTIME ?? "local",
    revision: process.env.VERCEL_GIT_COMMIT_SHA ?? process.env.GITHUB_SHA ?? "unknown",
    timeoutMs}).then(result => {
    process.stdout.write(`${JSON.stringify(result)}\n`);
    if (result.endpoints.some(endpoint => endpoint.discovery.status === "unavailable")) process.exitCode = 2;
  }, error => {
    process.stderr.write(`${error instanceof Error ? error.message : "Canary failed"}\n`);
    process.exitCode = 1;
  });
}
