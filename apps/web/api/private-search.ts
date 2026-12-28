import {authorized, bhavcopy, bhavcopyEndpoint, input, privateHeaders, validSymbol} from "./private-mcp";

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
