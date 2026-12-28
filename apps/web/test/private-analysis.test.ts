import {expect, it, vi} from "vitest";
import {handlePrivateSearch} from "../api/private-search";
import {handlePrivateTechnicals} from "../api/private-technicals";
import {handlePrivateWatchlist} from "../api/private-watchlist";

const token = "a".repeat(48);
const env = {OWNER_QUERY_TOKEN: token, NSE_PERSONAL_QUERY_ENABLED: "1"};
const request = (path: string, body: object, auth = true) => new Request(`https://example.com/api/${path}`, {
  method: "POST", headers: {"Content-Type": "application/json", ...(auth ? {Authorization: `Bearer ${token}`} : {})},
  body: JSON.stringify(body)
});

it("maps a company name without exposing quotes publicly", async () => {
  const tool = vi.fn().mockResolvedValue({results: []});
  expect((await handlePrivateSearch(request("private-search", {query: "State Bank of India"}, false), env, tool)).status).toBe(401);
  const response = await handlePrivateSearch(request("private-search", {query: "State Bank of India"}), env, tool);
  expect(response.status).toBe(200);
  expect((await response.json()).matches).toContainEqual({symbol: "SBIN", name: "State Bank of India"});
  expect(response.headers.get("Cache-Control")).toContain("no-store");
});

it("rejects malformed symbol and mismatched technical dates", async () => {
  expect((await handlePrivateTechnicals(request("private-technicals", {symbol: "RELIANCE;"}), env)).status).toBe(400);
  const tool = vi.fn().mockImplementation((name: string) => name === "get_price_performance" ?
    {symbol: "RELIANCE", last_date: "2026-12-28", last_close: 100, performance: {"1W": {return_pct: 1}}} :
    name === "get_volume_analysis" ? {symbol: "RELIANCE", recent_5_days: [{date: "2026-12-27"}]} : 90);
  expect((await handlePrivateTechnicals(request("private-technicals", {symbol: "RELIANCE"}), env, tool)).status).toBe(503);
});

it("syncs only symbols and rejects stale device revisions", async () => {
  let symbols: string[] = [];
  let revision: string | null = null;
  const store = {
    async read() {return {symbols, revision};},
    async write(next: string[], current: string | null) {
      if (current !== revision) throw new Error("conflict");
      symbols = next; revision = "revision-2"; return revision;
    }
  };
  const url = "https://example.com/api/private-watchlist";
  const headers = {Authorization: `Bearer ${token}`, "Content-Type": "application/json"};
  const initial = await handlePrivateWatchlist(new Request(url, {headers}), env, store);
  expect((await initial.json()).symbols).toEqual([]);
  const save = await handlePrivateWatchlist(new Request(url, {method: "PUT", headers,
    body: JSON.stringify({symbols: ["RELIANCE"], revision: null})}), env, store);
  expect((await save.json()).revision).toBe("revision-2");
  const conflict = await handlePrivateWatchlist(new Request(url, {method: "PUT", headers,
    body: JSON.stringify({symbols: ["TCS"], revision: null})}), env, store);
  expect(conflict.status).toBe(409);
  expect(symbols).toEqual(["RELIANCE"]);
  expect((await handlePrivateWatchlist(new Request(url), env, store)).status).toBe(401);
});
