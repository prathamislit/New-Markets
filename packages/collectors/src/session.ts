/** A reviewed trading session, including the next scheduled opening. */
export interface VerifiedTradingSession {
  readonly quality: "verified";
  readonly sourceUrl: string;
  readonly verifiedAt: string;
  readonly openAt: string;
  readonly closeAt: string;
  readonly nextOpenAt: string;
}

function instant(value: string): number {
  const time = Date.parse(value);
  if (!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{3})?(?:Z|[+-]\d{2}:\d{2})$/.test(value) || !Number.isFinite(time)) {
    throw new TypeError("Invalid session instant");
  }
  return time;
}

/** Missing, expired, or conflicting calendar evidence never upgrades freshness. */
export function classifyCmSession(
  observedAt: string, now: Date, maxAgeMs: number, session?: VerifiedTradingSession,
): "fresh" | "session-close" | "stale" {
  if (!session || session.quality !== "verified") return "stale";
  try {
    const url = new URL(session.sourceUrl);
    if (url.protocol !== "https:" || url.username || url.password ||
      !["nseindia.in", "www.nseindia.in"].includes(url.hostname)) return "stale";
    const observed = instant(observedAt);
    const open = instant(session.openAt);
    const close = instant(session.closeAt);
    const next = instant(session.nextOpenAt);
    const verified = instant(session.verifiedAt);
    const evaluation = now.valueOf();
    if (!(open < close && close < next) || next - close > 7 * 86_400_000 ||
      verified > evaluation || evaluation - verified > 7 * 86_400_000 ||
      evaluation < open || evaluation >= next || observed < open || observed > close || observed > evaluation) {
      return "stale";
    }
    if (evaluation <= close) return evaluation - observed <= maxAgeMs ? "fresh" : "stale";
    return close - observed <= maxAgeMs ? "session-close" : "stale";
  } catch {
    return "stale";
  }
}
