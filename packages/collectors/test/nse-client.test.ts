import assert from "node:assert/strict";
import { test } from "node:test";
import { connectNse } from "../src/nse-client.ts";

const endpoint = "https://mock.example/mcp";
const initialize = {
  protocolVersion: "2025-06-18",
  capabilities: { tools: {} },
  serverInfo: { name: "mock", version: "1" },
};

test("initializes and verifies the catalog over SSE and JSON", async () => {
  const responses = [
    new Response(
      'event: message\r\ndata: ' + JSON.stringify({ jsonrpc: "2.0", id: 1, result: initialize }) + '\r\n\r\n',
      { headers: { "Content-Type": "text/event-stream", "Mcp-Session-Id": "mock-session" } },
    ),
    new Response(null, { status: 202 }),
    Response.json({ jsonrpc: "2.0", id: 2, result: { tools: [{ name: "quote" }] } }),
  ];
  const requests: RequestInit[] = [];
  const fetcher: typeof fetch = async (_, init) => {
    requests.push(init!);
    return responses.shift()!;
  };
  assert.deepEqual(await connectNse(endpoint, 1000, fetcher), { ok: true, toolCount: 1 });
  assert.deepEqual(requests.map(({ body }) => JSON.parse(String(body)).method), [
    "initialize", "notifications/initialized", "tools/list",
  ]);
  const headers = new Headers(requests[2].headers);
  assert.equal(headers.get("Mcp-Session-Id"), "mock-session");
  assert.equal(headers.get("MCP-Protocol-Version"), "2025-06-18");
});

test("rejects a mismatched JSON-RPC ID despite HTTP 200", async () => {
  const fetcher: typeof fetch = async () =>
    Response.json({ jsonrpc: "2.0", id: 9, result: initialize });
  assert.deepEqual(await connectNse(endpoint, 1000, fetcher), {
    ok: false, toolCount: 0, error: "initialize: invalid JSON-RPC response",
  });
});

test("reports a timeout", async () => {
  const fetcher: typeof fetch = async (_, init) => new Promise((_, reject) => {
    init?.signal?.addEventListener("abort", () => reject(init.signal?.reason), { once: true });
  });
  const keepAlive = setInterval(() => {}, 100);
  try {
    assert.deepEqual(await connectNse(endpoint, 5, fetcher), {
      ok: false, toolCount: 0, error: "initialize: timed out",
    });
  } finally {
    clearInterval(keepAlive);
  }
});
