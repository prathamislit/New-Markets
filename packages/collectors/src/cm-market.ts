import type { IssuerId } from "../../domain/src/issuer.ts";
import { object } from "./nse-client.ts";
import { probeOutcome, readMarketSource } from "./market-source.ts";
import type { MarketReading, MarketSource, ObservationProbe, PriceReading } from "./market-source.ts";

export const cmMarketEndpoint = "https://mcp.nseindia.in/cmmkt/mcp";

function decodeCm(payload: unknown): PriceReading {
  const document = object(payload);
  const stock = object(document?.stock);
  const updatedAt = document?.updatedAt;
  if (typeof stock?.symbol !== "string" || typeof stock.series !== "string" ||
      typeof stock.lastTradedPrice !== "number" ||
      typeof stock.latestTimestamp !== "string" ||
      !/^\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}$/.test(stock.latestTimestamp) ||
      typeof updatedAt !== "string") {
    throw new Error("Unexpected CM quote format");
  }
  return {
    symbol: stock.symbol,
    series: stock.series,
    price: stock.lastTradedPrice,
    asOf: stock.latestTimestamp.replace(" ", "T") + "+05:30",
    cacheUpdatedAt: updatedAt.replace(/(\.\d{3})\d+(?=Z|[+-])/, "$1"),
  };
}

export async function readCmQuote(
  issuer: IssuerId, now: Date, retrievedAt: Date, source?: MarketSource,
): Promise<MarketReading> {
  if (!source) return { status: "unsupported", detail: "CM Market source is unconfigured" };
  return readMarketSource(issuer, now, retrievedAt, source, "cm", 15 * 60_000, {
    name: "cm_get_stock_quote", args: { symbol: issuer.symbol }, decode: decodeCm,
  });
}

export async function checkCmObservation(
  issuer: IssuerId, now: Date, source?: MarketSource,
): Promise<ObservationProbe> {
  return probeOutcome(await readCmQuote(issuer, now, now, source));
}
