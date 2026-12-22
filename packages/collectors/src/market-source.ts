import type { IssuerId } from "../../domain/src/issuer.ts";
import { timestamp } from "../../domain/src/period.ts";
import type { Evidence } from "../../domain/src/source.ts";
import type { RightsRegistry, SourceReference } from "../../rights/src/index.ts";
import { NseRequestError, useNseSession } from "./nse-client.ts";
import { classifyCmSession, type VerifiedTradingSession } from "./session.ts";

export interface MarketSource {
  endpoint: string;
  rights: RightsRegistry;
  rightsSource: SourceReference;
  session?: VerifiedTradingSession;
  synthetic?: boolean;
  fetcher?: typeof fetch;
}

export type MarketStatus = "fresh" | "session-close" | "stale" | "synthetic" | "invalid" | "unavailable" | "unsupported" | "rights-unverified";
type FailureStatus = Exclude<MarketStatus, "fresh" | "session-close" | "stale" | "synthetic">;
export type MarketReading =
  | { status: "fresh" | "session-close" | "stale" | "synthetic"; evidence: Evidence<number>; stale: boolean; cacheUpdatedAt: string }
  | { status: FailureStatus; detail: string };

export type ObservationProbe =
  | { status: "fresh" | "session-close" | "stale" | "synthetic"; asOf: string; cacheUpdatedAt: string; unit: Evidence<number>["unit"] }
  | { status: FailureStatus; detail: string };

export function probeOutcome(reading: MarketReading): ObservationProbe {
  if (!("evidence" in reading)) return reading;
  return { status: reading.status, asOf: reading.evidence.asOf,
    cacheUpdatedAt: reading.cacheUpdatedAt, unit: reading.evidence.unit };
}

export interface PriceReading {
  symbol: string;
  series: string;
  price: number;
  asOf: string;
  cacheUpdatedAt: string;
}

function hasAccess(source: MarketSource, retrievedAt: Date): boolean {
  if (source.synthetic) return source.fetcher !== undefined;
  return source.rightsSource.provider === "NSE" && source.rightsSource.scope === "quote" &&
    source.rights.allows(source.rightsSource, "collect", retrievedAt);
}

export async function readMarketSource(
  issuer: IssuerId,
  now: Date,
  retrievedAt: Date,
  source: MarketSource,
  name: "cm" | "bhavcopy",
  maxAgeMs: number,
  call: { name: string; args: Record<string, unknown>; decode: (payload: unknown) => PriceReading },
): Promise<MarketReading> {
  const retrieval = retrievedAt.toISOString();
  if (!hasAccess(source, retrievedAt)) {
    return { status: "rights-unverified", detail: "Source access requires a current collection review" };
  }
  const expectedEndpoint = name === "cm"
    ? "https://mcp.nseindia.in/cmmkt/mcp"
    : "https://mcp.nseindia.in/bhavcopy/cm/mcp";
  if (!source.synthetic && source.endpoint !== expectedEndpoint) {
    return { status: "invalid", detail: "Source endpoint differs from reviewed NSE endpoint" };
  }

  let payload: unknown;
  try {
    const request = () => useNseSession(source.endpoint, 2500,
      (session) => session.callTool(call.name, call.args), source.fetcher);
    try {
      payload = await request();
    } catch (error) {
      if (!(error instanceof NseRequestError) || !error.retryable) throw error;
      await new Promise((resolve) => setTimeout(resolve, 250));
      payload = await request();
    }
  } catch (error) {
    return { status: "unavailable", detail: error instanceof NseRequestError ? error.message : "Invalid source endpoint" };
  }

  try {
    const observation = call.decode(payload);
    const observed = timestamp(observation.asOf);
    const published = timestamp(observation.cacheUpdatedAt);
    const marketDate = new Date(observed + 19_800_000).toISOString().slice(0, 10);
    if (observation.symbol !== issuer.symbol || observation.series !== "EQ" ||
        marketDate < issuer.effectiveFrom || (issuer.effectiveTo && marketDate >= issuer.effectiveTo) ||
        !Number.isFinite(observation.price) || observation.price <= 0 ||
        observed > published || published > retrievedAt.valueOf() || retrievedAt > now) {
      return { status: "invalid", detail: "Invalid issuer, series, price, or source timestamps" };
    }
    const sessionStatus = name === "cm"
      ? classifyCmSession(observation.asOf, now, maxAgeMs, source.session)
      : now.valueOf() - observed > maxAgeMs ? "stale" : "fresh";
    const stale = sessionStatus === "stale";
    const quality = source.synthetic ? "synthetic" : stale ? "stale" : "verified";
    const sourceUrl = new URL(source.endpoint);
    sourceUrl.search = "";
    sourceUrl.hash = "";
    return {
      status: source.synthetic ? "synthetic" : sessionStatus,
      stale,
      cacheUpdatedAt: observation.cacheUpdatedAt,
      evidence: {
        id: `${name}:${issuer.id}:${new Date(observed).toISOString()}`,
        value: observation.price,
        period: { kind: "instant", date: marketDate },
        unit: "INR_per_share",
        sourceUrl: sourceUrl.href,
        // The MCP cache timestamp is not the exchange observation time.
        publishedAt: observation.cacheUpdatedAt,
        retrievedAt: retrieval,
        asOf: observation.asOf,
        quality,
      },
    };
  } catch {
    return { status: "invalid", detail: "Source observation format is invalid" };
  }
}
