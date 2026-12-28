import {createHash, timingSafeEqual} from "node:crypto";

const privateHeaders = {"Cache-Control": "private, no-store, max-age=0", Vary: "Authorization"};
const bhavcopyEndpoint = "https://mcp.nseindia.in/bhavcopy/cm/mcp";
const validSymbol = /^[A-Z0-9][A-Z0-9&.-]{0,24}$/;

function authorized(request: Request, env: Record<string, string | undefined>): boolean {
  if (env.NSE_PERSONAL_QUERY_ENABLED !== "1" || !env.OWNER_QUERY_TOKEN || env.OWNER_QUERY_TOKEN.length < 32) return false;
  const header = request.headers.get("Authorization");
  if (!header?.startsWith("Bearer ")) return false;
  const actual = createHash("sha256").update(header.slice(7)).digest();
  const expected = createHash("sha256").update(env.OWNER_QUERY_TOKEN).digest();
  return timingSafeEqual(actual, expected);
}

async function input(request: Request, limit = 256): Promise<Record<string, unknown> | null> {
  if (Number(request.headers.get("Content-Length") ?? 0) > limit) return null;
  try {
    const reader = request.body?.getReader();
    if (!reader) return null;
    const chunks: Uint8Array[] = [];
    let length = 0;
    try {
      while (true) {
        const chunk = await reader.read();
        if (chunk.done) break;
        length += chunk.value.length;
        if (length > limit) return null;
        chunks.push(chunk.value);
      }
    } finally {void reader.cancel().catch(() => {});}
    const body = Buffer.concat(chunks).toString("utf8");
    const value: unknown = JSON.parse(body);
    return value !== null && typeof value === "object" && !Array.isArray(value) ? value as Record<string, unknown> : null;
  } catch { return null; }
}

async function jsonRpc(response: Response, id: number): Promise<Record<string, unknown>> {
  if (!response.ok) throw new Error("MCP HTTP error");
  const media = response.headers.get("Content-Type")?.split(";")[0].trim();
  if (media !== "application/json" && media !== "text/event-stream") throw new Error("MCP media invalid");
  const body = await response.text();
  if (body.length > 1_048_576) throw new Error("MCP body too large");
  let payload: Record<string, unknown> | undefined;
  if (media === "application/json") payload = JSON.parse(body) as Record<string, unknown>;
  else for (const event of body.split(/\r?\n\r?\n/)) {
    const data = event.split(/\r?\n/).filter(line => line.startsWith("data:"))
      .map(line => line.slice(5).trimStart()).join("\n");
    if (!data) continue;
    const item = JSON.parse(data) as Record<string, unknown>;
    if (item.id === id) { payload = item; break; }
  }
  if (payload?.jsonrpc !== "2.0" || payload.id !== id || payload.error || !payload.result ||
      typeof payload.result !== "object") throw new Error("MCP result invalid");
  return payload.result as Record<string, unknown>;
}

/** One authenticated, on-demand MCP invocation. Never schedule or persist the response. */
async function bhavcopy(name: string, args: Record<string, unknown>, fetcher: typeof fetch = fetch): Promise<unknown> {
  const headers = new Headers({Accept: "application/json, text/event-stream", "Content-Type": "application/json"});
  const signal = AbortSignal.timeout(8_000);
  async function call(id: number, method: string, params?: Record<string, unknown>) {
    const response = await fetcher(bhavcopyEndpoint, {method: "POST", headers, signal, redirect: "error",
      body: JSON.stringify({jsonrpc: "2.0", id, method, params})});
    return {result: await jsonRpc(response, id), response};
  }
  const initial = await call(1, "initialize", {protocolVersion: "2025-11-25", capabilities: {},
    clientInfo: {name: "nse-personal-workspace", version: "0.1.0"}});
  const version = initial.result.protocolVersion;
  if (!["2025-11-25", "2025-06-18", "2025-03-26"].includes(String(version))) throw new Error("MCP version invalid");
  headers.set("MCP-Protocol-Version", String(version));
  const session = initial.response.headers.get("Mcp-Session-Id");
  if (session) headers.set("Mcp-Session-Id", session);
  const initialized = await fetcher(bhavcopyEndpoint, {method: "POST", headers, signal, redirect: "error",
    body: JSON.stringify({jsonrpc: "2.0", method: "notifications/initialized"})});
  void initialized.body?.cancel().catch(() => {});
  if (initialized.status !== 202) throw new Error("MCP initialization failed");
  const result = (await call(2, "tools/call", {name, arguments: args})).result;
  if (result.isError === true) throw new Error("MCP tool error");
  const block = Array.isArray(result.content) ? result.content[0] : undefined;
  if (!block || block.type !== "text" || typeof block.text !== "string") throw new Error("MCP content invalid");
  return JSON.parse(block.text) as unknown;
}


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
    const toDate = new Date().toISOString().slice(0, 10);
    const fromDate = new Date(Date.now() - 365 * 86_400_000).toISOString().slice(0, 10);
    const [performance, volume, average20, average50, corporate] = await Promise.all([
      tool("get_price_performance", {symbol}), tool("get_volume_analysis", {symbol, days: 30}),
      tool("moving_average", {symbol, days: 20}), tool("moving_average", {symbol, days: 50}),
      tool("get_corporate_actions", {symbol, fromDate, toDate}).catch(() => null)
    ]) as [Record<string, unknown>, Record<string, unknown>, unknown, unknown, Record<string, unknown> | null];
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
    const actions = corporate?.symbol === symbol && Array.isArray(corporate.actions) ?
      corporate.actions.filter(item => item && typeof item === "object")
        .map(item => item as Record<string, unknown>)
        .filter(item => typeof item.exDate === "string" && date(item.exDate) &&
          item.exDate >= fromDate && item.exDate <= toDate &&
          typeof item.actionType === "string" && /^[A-Z_ ]{1,40}$/.test(item.actionType) &&
          typeof item.purpose === "string" && item.purpose.length <= 250)
        .slice(0, 20).map(item => ({exDate: item.exDate, type: item.actionType, purpose: item.purpose})) : null;
    return Response.json({status: "informational", symbol, asOf, sourceUrl: bhavcopyEndpoint,
      lastClose, sma20: finite(average20), sma50: finite(average50),
      volume: finite(volume.last_volume), averageVolume30: finite(volume.avg_volume),
      volumeVsAveragePercent: finite(volume.last_vs_avg_pct), returns, corporateActions: actions,
      method: "NSE Bhavcopy closing prices and trading volume; source trading date shown."},
      {headers: privateHeaders});
  } catch { return Response.json({status: "unavailable"}, {status: 503, headers: privateHeaders}); }
}

export default {fetch(request: Request) { return handlePrivateTechnicals(request, process.env); }};
