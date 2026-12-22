import type { IssuerId } from "../../domain/src/issuer.ts";
import { validateEvidence } from "../../domain/src/source.ts";
import type { Evidence } from "../../domain/src/source.ts";
import { readBhavcopyClose } from "./bhavcopy.ts";
import type { BhavcopySource } from "./bhavcopy.ts";
import { readCmQuote } from "./cm-market.ts";
import type { MarketSource, MarketStatus } from "./market-source.ts";

type Source = "cm" | "bhavcopy" | "filings";
type MarketDay = "trading" | "holiday" | "unknown";

export interface CollectionOptions {
  cm?: MarketSource;
  bhavcopy?: BhavcopySource;
  marketDay?: MarketDay;
  retrievedAt?: Date;
  filings?: (issuer: IssuerId, now: Date, signal: AbortSignal) => Promise<readonly Evidence<unknown>[]>;
}

export interface CollectionResult {
  /** Private research input. Public serializations must omit these records. */
  evidence: Evidence<unknown>[];
  failures: { source: Source; code: MarketStatus | "upstream"; detail: string }[];
  freshness: { marketDay: MarketDay; cm: MarketStatus; bhavcopy: MarketStatus };
}

export async function collectCompany(
  issuer: IssuerId, now: Date, options: CollectionOptions = {},
): Promise<CollectionResult> {
  const { retrievedAt = now, marketDay = "unknown" } = options;
  const [cm, bhavcopy] = await Promise.all([
    readCmQuote(issuer, now, retrievedAt, options.cm),
    readBhavcopyClose(issuer, now, retrievedAt, options.bhavcopy),
  ]);
  const evidence: Evidence<unknown>[] = [];
  const failures: CollectionResult["failures"] = [];
  for (const [source, reading] of [["cm", cm], ["bhavcopy", bhavcopy]] as const) {
    if ("evidence" in reading) evidence.push(reading.evidence);
    else failures.push({ source, code: reading.status, detail: reading.detail });
  }

  if (options.filings) {
    const signal = AbortSignal.timeout(2500);
    let onAbort: (() => void) | undefined;
    try {
      const deadline = new Promise<never>((_, reject) => {
        onAbort = () => reject(signal.reason);
        signal.addEventListener("abort", onAbort, { once: true });
      });
      const filings = await Promise.race([options.filings(issuer, now, signal), deadline]);
      evidence.push(...filings.map((filing) => validateEvidence(filing)));
    } catch {
      failures.push({ source: "filings", code: "upstream", detail: "Filing source unavailable or invalid" });
    } finally {
      if (onAbort) signal.removeEventListener("abort", onAbort);
    }
  }

  return {
    evidence, failures,
    freshness: {
      marketDay,
      cm: cm.status === "synthetic" ? "synthetic" : "stale" in cm && cm.stale ? "stale" : cm.status,
      bhavcopy: bhavcopy.status === "synthetic" ? "synthetic" : "stale" in bhavcopy && bhavcopy.stale ? "stale" : bhavcopy.status,
    },
  };
}
