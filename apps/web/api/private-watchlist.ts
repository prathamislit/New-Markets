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


import {BlobPreconditionFailedError, get, put} from "@vercel/blob";

const pathname = "owner/watchlist-v1.json";
type Read = {symbols: string[]; revision: string | null};
interface Store {
  read(): Promise<Read>;
  write(symbols: string[], revision: string | null): Promise<string>;
}

export const blobStore: Store = {
  async read() {
    const result = await get(pathname, {access: "private", useCache: false});
    if (!result) return {symbols: [], revision: null};
    if (result.statusCode !== 200 || result.blob.size > 4096) throw new Error("Invalid watchlist");
    const body = await new Response(result.stream).text();
    const parsed: unknown = JSON.parse(body);
    if (!parsed || typeof parsed !== "object" || !Array.isArray((parsed as Record<string, unknown>).symbols))
      throw new Error("Invalid watchlist");
    const symbols = (parsed as {symbols: unknown[]}).symbols;
    if (symbols.length > 50 || symbols.some(value => typeof value !== "string" || !validSymbol.test(value)))
      throw new Error("Invalid watchlist");
    return {symbols: symbols as string[], revision: result.blob.etag};
  },
  async write(symbols, revision) {
    const result = await put(pathname, JSON.stringify({symbols}), {access: "private", contentType: "application/json",
      ...(revision ? {ifMatch: revision} : {allowOverwrite: false})});
    return result.etag;
  }
};

/** Cloud stores symbols only. Prices and holdings never enter the watchlist store. */
export async function handlePrivateWatchlist(request: Request, env: Record<string, string | undefined>,
  store: Store = blobStore): Promise<Response> {
  if (new URL(request.url).pathname !== "/api/private-watchlist" || !["GET", "PUT"].includes(request.method))
    return Response.json({status: "not_found"}, {status: 404, headers: privateHeaders});
  if (!authorized(request, env)) return Response.json({status: "unauthorized"}, {status: 401, headers: privateHeaders});
  if (!env.BLOB_STORE_ID && !env.BLOB_READ_WRITE_TOKEN && store === blobStore)
    return Response.json({status: "storage_unavailable"}, {status: 503, headers: privateHeaders});
  try {
    if (request.method === "GET") {
      const value = await store.read();
      return Response.json({status: "ok", ...value}, {headers: privateHeaders});
    }
    const body = await input(request, 2048);
    const symbols = body?.symbols;
    const revision = body?.revision;
    if (!body || Object.keys(body).length !== 2 || !Array.isArray(symbols) || symbols.length > 50 ||
        symbols.some(value => typeof value !== "string" || !validSymbol.test(value)) ||
        new Set(symbols).size !== symbols.length ||
        !(revision === null || typeof revision === "string" && revision.length >= 5 && revision.length < 256))
      return Response.json({status: "invalid_watchlist"}, {status: 400, headers: privateHeaders});
    const current = await store.read();
    if (current.revision !== revision)
      return Response.json({status: "conflict", ...current}, {status: 409, headers: privateHeaders});
    try {
      const next = await store.write(symbols, revision);
      return Response.json({status: "ok", symbols, revision: next}, {headers: privateHeaders});
    } catch (error) {
      if (error instanceof BlobPreconditionFailedError)
        return Response.json({status: "conflict"}, {status: 409, headers: privateHeaders});
      throw error;
    }
  } catch { return Response.json({status: "storage_unavailable"}, {status: 503, headers: privateHeaders}); }
}

export default {fetch(request: Request) { return handlePrivateWatchlist(request, process.env); }};
