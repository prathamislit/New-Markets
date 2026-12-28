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


// Names from the NSE company information hub. This initial alias set is not a full issuer directory.
const names: Record<string, string> = {
  RELIANCE: "Reliance Industries Limited", HDFCBANK: "HDFC Bank Limited",
  BHARTIARTL: "Bharti Airtel Limited", ICICIBANK: "ICICI Bank Limited",
  SBIN: "State Bank of India", TCS: "Tata Consultancy Services Limited",
  BAJFINANCE: "Bajaj Finance Limited", LT: "Larsen & Toubro Limited",
  HINDUNILVR: "Hindustan Unilever Limited", KOTAKBANK: "Kotak Mahindra Bank Limited",
  INFY: "Infosys Limited", SUNPHARMA: "Sun Pharmaceutical Industries Limited",
  AXISBANK: "Axis Bank Limited", ADANIPORTS: "Adani Ports and Special Economic Zone Limited",
  MARUTI: "Maruti Suzuki India Limited", TITAN: "Titan Company Limited",
  "M&M": "Mahindra & Mahindra Limited", HCLTECH: "HCL Technologies Limited",
  ETERNAL: "Eternal Limited", ITC: "ITC Limited", HAL: "Hindustan Aeronautics Limited",
  ADANIPOWER: "Adani Power Limited", ULTRACEMCO: "UltraTech Cement Limited",
  ADANIENT: "Adani Enterprises Limited"
};
const normalize = (value: string) => value.toUpperCase().replace(/[^A-Z0-9]+/g, " ").trim();

export async function handlePrivateSearch(request: Request, env: Record<string, string | undefined>,
  queryTool: typeof bhavcopy = bhavcopy): Promise<Response> {
  if (request.method !== "POST" || new URL(request.url).pathname !== "/api/private-search")
    return Response.json({status: "not_found"}, {status: 404, headers: privateHeaders});
  if (!authorized(request, env)) return Response.json({status: "unauthorized"}, {status: 401, headers: privateHeaders});
  const body = await input(request);
  const query = body?.query;
  if (!body || Object.keys(body).length !== 1 || typeof query !== "string" || query.length < 2 ||
      query.length > 60 || !/^[\p{L}\p{N} .&-]+$/u.test(query))
    return Response.json({status: "invalid_query"}, {status: 400, headers: privateHeaders});
  try {
    const text = normalize(query);
    const aliases = Object.entries(names).filter(([symbol, name]) =>
      normalize(symbol).includes(text) || normalize(name).includes(text)).map(([symbol]) => symbol);
    const result = await queryTool("search_symbols", {query: query.trim()}) as Record<string, unknown>;
    const fromMcp = Array.isArray(result.results) ? result.results : [];
    const symbols = [...new Set([...aliases, ...fromMcp.map(item =>
      item && typeof item === "object" ? (item as Record<string, unknown>).symbol : undefined)])]
      .filter((symbol): symbol is string => typeof symbol === "string" && validSymbol.test(symbol)).slice(0, 25);
    return Response.json({status: "informational", query, matches: symbols.map(symbol =>
      ({symbol, name: names[symbol] ?? null})), sourceUrl: bhavcopyEndpoint,
      aliasCoverage: "selected_companies"}, {headers: privateHeaders});
  } catch { return Response.json({status: "unavailable"}, {status: 503, headers: privateHeaders}); }
}

export default {fetch(request: Request) { return handlePrivateSearch(request, process.env); }};
