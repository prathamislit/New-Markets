import type { IssuerId } from "../../domain/src/issuer.ts";
import { dateKey } from "../../domain/src/period.ts";
import { probeOutcome, readMarketSource } from "./market-source.ts";
import type { MarketReading, MarketSource, ObservationProbe, PriceReading } from "./market-source.ts";

export const bhavcopyEndpoint = "https://mcp.nseindia.in/bhavcopy/cm/mcp";

export interface BhavcopySource extends MarketSource {
  /** Bind after verifying the remote tool's schema independently. */
  closeTool: {
    name: string;
    args: (symbol: string, tradingDay: string) => Record<string, unknown>;
    decode: (payload: unknown) => PriceReading;
  };
  /** Latest expected completed trading day from an exchange calendar. */
  tradingDay: string;
}

export async function readBhavcopyClose(
  issuer: IssuerId, now: Date, retrievedAt: Date, source?: BhavcopySource,
): Promise<MarketReading> {
  if (!source?.endpoint || !source.closeTool) {
    return { status: "unsupported", detail: "Bhavcopy endpoint or verified close tool is unconfigured" };
  }
  const { closeTool, tradingDay } = source;
  try {
    dateKey(tradingDay);
  } catch {
    return { status: "invalid", detail: "Bhavcopy requires a valid expected trading day" };
  }
  const reading = await readMarketSource(issuer, now, retrievedAt, source, "bhavcopy", Infinity, {
    name: closeTool.name,
    args: closeTool.args(issuer.symbol, tradingDay),
    decode: closeTool.decode,
  });
  if (!("evidence" in reading)) return reading;
  const period = reading.evidence.period;
  if (period.kind !== "instant" || period.date > tradingDay) {
    return { status: "invalid", detail: "Bhavcopy returned an unexpected observation date" };
  }
  if (period.date < tradingDay) {
    return {
      ...reading,
      status: source.synthetic ? "synthetic" : "stale",
      stale: true,
      evidence: { ...reading.evidence, quality: source.synthetic ? "synthetic" : "stale" },
    };
  }
  return reading;
}

export async function checkBhavcopyObservation(
  issuer: IssuerId, now: Date, source?: BhavcopySource,
): Promise<ObservationProbe> {
  return probeOutcome(await readBhavcopyClose(issuer, now, now, source));
}
