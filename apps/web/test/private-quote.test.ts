import {describe, expect, it} from "vitest";
import {handlePrivateQuote} from "../api/private-quote.ts";

const token = "owner-token-of-at-least-thirty-two-characters";
const env = {NSE_PERSONAL_QUERY_ENABLED: "1", OWNER_QUERY_TOKEN: token};
const now = new Date("2026-12-28T10:00:00Z");
const request = (value: unknown, authorization = `Bearer ${token}`) => new Request("https://workspace.test/api/private-quote", {
  method: "POST", headers: {Authorization: authorization}, body: JSON.stringify(value),
});

describe("private personal quote boundary", () => {
  it("rejects public, disabled, and malformed requests before contacting NSE", async () => {
    let calls = 0;
    const fetcher = (async () => { calls++; throw new Error("unexpected"); }) as typeof fetch;
    expect((await handlePrivateQuote(request({symbol: "RELIANCE"}), {}, fetcher, now)).status).toBe(503);
    expect((await handlePrivateQuote(request({symbol: "RELIANCE"}, "Bearer wrong"), env, fetcher, now)).status).toBe(401);
    expect((await handlePrivateQuote(request({symbol: "reliance"}), env, fetcher, now)).status).toBe(400);
    expect((await handlePrivateQuote(request({symbol: "RELIANCE", extra: "value"}), env, fetcher, now)).status).toBe(400);
    expect(calls).toBe(0);
  });

  it("returns one dated quote only to the owner", async () => {
    const calls: string[] = [];
    const fetcher = (async (_url: string | URL | Request, init?: RequestInit) => {
      const body = JSON.parse(String(init?.body));
      calls.push(body.method);
      if (body.method === "notifications/initialized") return new Response(null, {status: 202});
      const result = body.method === "initialize" ? {protocolVersion: "2025-11-25"} : {
        structuredContent: {updatedAt: "2026-12-28T09:58:00Z", stock: {
          symbol: "RELIANCE", series: "EQ", lastTradedPrice: 100, perChange: -1.5,
          latestTimestamp: "2026-12-28 15:27:00",
        }},
      };
      return Response.json({jsonrpc: "2.0", id: body.id, result});
    }) as typeof fetch;
    const response = await handlePrivateQuote(request({symbol: "RELIANCE"}), env, fetcher, now);
    expect(response.status).toBe(200);
    expect(response.headers.get("Cache-Control")).toContain("no-store");
    expect(await response.json()).toMatchObject({status: "informational", symbol: "RELIANCE", price: 100,
      stale: false, asOf: "2026-12-28T09:57:00.000Z", changePercent: -1.5});
    expect(calls).toEqual(["initialize", "notifications/initialized", "tools/call"]);
  });
});
