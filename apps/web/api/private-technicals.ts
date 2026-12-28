import {authorized, bhavcopy, bhavcopyEndpoint, input, privateHeaders, validSymbol} from "./private-mcp";

const finite = (value: unknown): number | null =>
  typeof value === "number" && Number.isFinite(value) ? value : null;
const date = (value: unknown): string | null =>
  typeof value === "string" && /^\d{4}-\d\d-\d\d$/.test(value) && Number.isFinite(Date.parse(value)) ? value : null;

export async function handlePrivateTechnicals(request: Request, env: Record<string, string | undefined>,
  tool: typeof bhavcopy = bhavcopy): Promise<Response> {
  if (request.method !== "POST" || new URL(request.url).pathname !== "/api/private-technicals")
    return Response.json({status: "not_found"}, {status: 404, headers: privateHeaders});
  if (!authorized(request, env)) return Response.json({status: "unauthorized"}, {status: 401, headers: privateHeaders});
  const body = await input(request, 128);
  const symbol = body?.symbol;
  if (!body || Object.keys(body).length !== 1 || typeof symbol !== "string" || !validSymbol.test(symbol))
    return Response.json({status: "invalid_symbol"}, {status: 400, headers: privateHeaders});
  try {
    const [performance, volume, average20, average50] = await Promise.all([
      tool("get_price_performance", {symbol}), tool("get_volume_analysis", {symbol, days: 30}),
      tool("moving_average", {symbol, days: 20}), tool("moving_average", {symbol, days: 50})
    ]) as [Record<string, unknown>, Record<string, unknown>, unknown, unknown];
    const asOf = date(performance.last_date);
    const lastClose = finite(performance.last_close);
    const recent = Array.isArray(volume.recent_5_days) ? volume.recent_5_days.at(-1) as Record<string, unknown> : null;
    if (performance.symbol !== symbol || volume.symbol !== symbol || !asOf || !lastClose || lastClose <= 0 ||
        !recent || date(recent.date) !== asOf || date(asOf)! > new Date().toISOString().slice(0, 10))
      throw new Error("Unmatched source dates");
    const rawReturns = performance.performance && typeof performance.performance === "object" ?
      performance.performance as Record<string, unknown> : {};
    const returns: Record<string, number | null> = {};
    for (const period of ["1W", "1M", "3M", "6M", "1Y"]) {
      const item = rawReturns[period];
      returns[period] = item && typeof item === "object" ? finite((item as Record<string, unknown>).return_pct) : null;
    }
    return Response.json({status: "informational", symbol, asOf, sourceUrl: bhavcopyEndpoint,
      lastClose, sma20: finite(average20), sma50: finite(average50),
      volume: finite(volume.last_volume), averageVolume30: finite(volume.avg_volume),
      volumeVsAveragePercent: finite(volume.last_vs_avg_pct), returns,
      method: "NSE Bhavcopy closing prices and trading volume; source trading date shown."},
      {headers: privateHeaders});
  } catch { return Response.json({status: "unavailable"}, {status: 503, headers: privateHeaders}); }
}

export default {fetch(request: Request) { return handlePrivateTechnicals(request, process.env); }};
