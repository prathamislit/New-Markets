import { createHash, timingSafeEqual } from "node:crypto";

// Standalone Vercel function. No cloud persistence or public quote endpoint.
const endpoint = "https://mcp.nseindia.in/cmmkt/mcp";
const noStore = {"Cache-Control": "private, no-store, max-age=0", "Vary": "Authorization"};
const symbolPattern = /^[A-Z0-9][A-Z0-9&.-]{0,24}$/;

function owner(request: Request, secret: string | undefined): boolean {
  if (!secret || secret.length < 32) return false;
  const token = request.headers.get("Authorization");
  if (!token?.startsWith("Bearer ")) return false;
  const actual = createHash("sha256").update(token.slice(7)).digest();
  const expected = createHash("sha256").update(secret).digest();
  return timingSafeEqual(actual, expected);
}

async function smallBody(request: Request): Promise<string | undefined> {
  const reader = request.body?.getReader();
  if (!reader) return;
  const chunks: Uint8Array[] = [];
  let length = 0;
  try {
    while (true) {
      const chunk = await reader.read();
      if (chunk.done) break;
      length += chunk.value.length;
      if (length > 128) return;
      chunks.push(chunk.value);
    }
    return Buffer.concat(chunks).toString("utf8");
  } finally { void reader.cancel().catch(() => {}); }
}

async function rpc(response: Response, id: number): Promise<Record<string, unknown>> {
  if (!response.ok) throw new Error("MCP response failed");
  const media = response.headers.get("Content-Type")?.split(";")[0].trim();
  if (media !== "application/json" && media !== "text/event-stream") throw new Error("MCP media type invalid");
  const reader = response.body?.getReader();
  if (!reader) throw new Error("MCP body missing");
  let data = "";
  const decoder = new TextDecoder();
  try {
    while (true) {
      const chunk = await reader.read();
      if (chunk.done) break;
      data += decoder.decode(chunk.value, {stream: true});
      if (data.length > 1_048_576) throw new Error("MCP response too large");
      if (media === "text/event-stream") {
        const events = data.split(/\r?\n\r?\n/);
        for (const event of events.slice(0, -1)) {
          const text = event.split(/\r?\n/).filter(line => line.startsWith("data:"))
            .map(line => line.slice(5).trimStart()).join("\n");
          if (!text) continue;
          const payload = JSON.parse(text) as Record<string, unknown>;
          if (payload.jsonrpc === "2.0" && payload.id === id && !payload.error && payload.result &&
              typeof payload.result === "object") return payload.result as Record<string, unknown>;
        }
        data = events.at(-1)!;
      }
    }
    if (media !== "application/json") throw new Error("Incomplete MCP event");
    const payload = JSON.parse(data + decoder.decode()) as Record<string, unknown>;
    if (payload.jsonrpc !== "2.0" || payload.id !== id || payload.error || !payload.result ||
        typeof payload.result !== "object") throw new Error("Invalid MCP result");
    return payload.result as Record<string, unknown>;
  } finally { void reader.cancel().catch(() => {}); }
}

async function quote(symbol: string, fetcher: typeof fetch): Promise<Record<string, unknown>> {
  const headers = new Headers({Accept: "application/json, text/event-stream", "Content-Type": "application/json"});
  const signal = AbortSignal.timeout(4_000);
  async function call(id: number, method: string, params?: Record<string, unknown>) {
    const response = await fetcher(endpoint, {method: "POST", headers, signal, redirect: "error",
      body: JSON.stringify({jsonrpc: "2.0", id, method, params})});
    return {result: await rpc(response, id), response};
  }
  const init = await call(1, "initialize", {protocolVersion: "2025-11-25", capabilities: {},
    clientInfo: {name: "nse-personal-workspace", version: "0.1.0"}});
  const version = init.result.protocolVersion;
  if (!(["2025-11-25", "2025-06-18", "2025-03-26"] as unknown[]).includes(version)) throw new Error("MCP version invalid");
  headers.set("MCP-Protocol-Version", version as string);
  const session = init.response.headers.get("Mcp-Session-Id");
  if (session) headers.set("Mcp-Session-Id", session);
  const notification = await fetcher(endpoint, {method: "POST", headers, signal, redirect: "error",
    body: JSON.stringify({jsonrpc: "2.0", method: "notifications/initialized"})});
  void notification.body?.cancel().catch(() => {});
  if (notification.status !== 202) throw new Error("MCP initialization failed");
  return (await call(2, "tools/call", {name: "cm_get_stock_quote", arguments: {symbol}})).result;
}

/** Single-owner, one-symbol, on-demand informational query. */
export async function handlePrivateQuote(request: Request, env: Record<string, string | undefined>,
  fetcher: typeof fetch = fetch, now: Date = new Date()): Promise<Response> {
  const url = new URL(request.url);
  if (request.method !== "POST" || url.pathname !== "/api/private-quote") {
    return Response.json({status: "not_found"}, {status: 404, headers: noStore});
  }
  if (env.NSE_PERSONAL_QUERY_ENABLED !== "1" || !env.OWNER_QUERY_TOKEN || env.OWNER_QUERY_TOKEN.length < 32) {
    return Response.json({status: "disabled"}, {status: 503, headers: noStore});
  }
  if (!owner(request, env.OWNER_QUERY_TOKEN)) {
    return Response.json({status: "unauthorized"}, {status: 401, headers: noStore});
  }
  if (Number(request.headers.get("Content-Length") ?? 0) > 128) {
    return Response.json({status: "invalid_symbol"}, {status: 400, headers: noStore});
  }
  let symbol: unknown;
  try {
    const body = await smallBody(request);
    if (body === undefined) throw new Error("Body too large");
    const parsed = JSON.parse(body) as Record<string, unknown>;
    if (Object.keys(parsed).length !== 1) throw new Error("Unexpected fields");
    symbol = parsed.symbol;
  } catch { return Response.json({status: "invalid_symbol"}, {status: 400, headers: noStore}); }
  if (typeof symbol !== "string" || !symbolPattern.test(symbol)) {
    return Response.json({status: "invalid_symbol"}, {status: 400, headers: noStore});
  }
  try {
    const result = await quote(symbol, fetcher);
    const block = Array.isArray(result.content) ? result.content[0] : undefined;
    const data = (result.structuredContent ?? (block?.type === "text" ? JSON.parse(block.text) : null)) as Record<string, unknown> | null;
    const stock = data?.stock as Record<string, unknown> | undefined;
    const asOf = typeof stock?.latestTimestamp === "string" && /^\d{4}-\d\d-\d\d \d\d:\d\d:\d\d$/.test(stock.latestTimestamp)
      ? Date.parse(stock.latestTimestamp.replace(" ", "T") + "+05:30") : NaN;
    const cacheAt = Date.parse(String(data?.updatedAt));
    if (stock?.symbol !== symbol || stock.series !== "EQ" || typeof stock.lastTradedPrice !== "number" ||
        !Number.isFinite(stock.lastTradedPrice) || stock.lastTradedPrice <= 0 || !Number.isFinite(asOf) ||
        !Number.isFinite(cacheAt) || asOf > cacheAt || cacheAt > now.getTime()) throw new Error("Invalid quote");
    const optional = (field: string): number | null => {
      const value = stock[field];
      return typeof value === "number" && Number.isFinite(value) && value >= 0 ? value : null;
    };
    const percent = stock.perChange;
    return Response.json({status: "informational", symbol, price: stock.lastTradedPrice,
      asOf: new Date(asOf).toISOString(), cacheUpdatedAt: new Date(cacheAt).toISOString(),
      stale: now.getTime() - asOf > 15 * 60_000, unit: "INR_per_share", sourceUrl: endpoint,
      open: optional("openPrice"), high: optional("highPrice"), low: optional("lowPrice"),
      previousClose: optional("preClosePrice"),
      changePercent: typeof percent === "number" && Number.isFinite(percent) ? percent : null,
      volume: optional("volume"), fiftyTwoWeekHigh: optional("fiftyTwoWeekHigh"),
      fiftyTwoWeekLow: optional("fiftyTwoWeekLow")},
      {status: 200, headers: noStore});
  } catch { return Response.json({status: "unavailable"}, {status: 503, headers: noStore}); }
}

export default {fetch(request: Request) { return handlePrivateQuote(request, process.env); }};
