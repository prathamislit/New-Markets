# NSE collector feasibility

| Environment | Probe | UTC start | Result | Latency |
| --- | --- | --- | --- | --- |
| Local Node 22.23.1 sandbox | CM Market MCP discovery | 2026-12-20T22:49:44.918Z | Initialize network failure. Tool count zero. | 16 ms |
| Local Node 22.23.1 sandbox | Bhavcopy MCP discovery | 2026-12-20T22:49:44.935Z | Initialize network failure. Tool count zero. | 1 ms |
| ChatGPT connector | CM quote response shape | 2026-12-20T22:46Z | Exchange observation dated Friday. Cache updated Sunday. | Unmeasured |
| Vercel preview | CM Market and Bhavcopy | Pending | No preview probes performed. | — |
| Cloudflare preview | CM Market and Bhavcopy | Pending | No preview probes performed. | — |

The local sandbox could not resolve `mcp.nseindia.in` using curl. Neither local endpoint reached observation verification. The ChatGPT connector confirmed the adapter's CM payload shape. Its cached observation does not establish application-runtime connectivity.

## Implemented and verified

- Discovery validates initialization, negotiation, matching JSON-RPC IDs, and tools/list. Requests support JSON, SSE, and session headers.
- CM observations require the requested equity symbol, effective issuer date, numeric price, and valid timestamp ordering. Exchange `latestTimestamp` uses IST. Cache `updatedAt` records provider publication metadata. Freshness uses a 15-minute exchange-observation threshold.
- Bhavcopy observations verify a configured completed trading date. The tool binding requires a verified upstream schema. The default observation result is unsupported.
- Both read-only observation probes omit prices. Collection requires a reviewed source configuration. No public quote projection exists.
- Each network attempt shares a 2.5-second deadline. Transient failures retry once after 250 milliseconds. HTTP 429 returns immediately. Shared quotas remain a scheduler responsibility.
- Synthetic replay keeps timestamps and evidence stable. Moving evaluation seven days later changes freshness.

## Commands

Run from `packages/collectors` unless noted.

- `pnpm test --filter @nse/collectors` from the workspace root. Exit 127, pnpm unavailable.
- `node --experimental-strip-types --test test/nse-client.test.ts` before implementation. Exit 1, module absent.
- `node --experimental-strip-types --test test/collect.test.ts` before implementation. Exit 1, module absent.
- `node --experimental-strip-types --test test/*.test.ts` after implementation. Exit 0, 11 passed.
- `curl -sS --max-time 8 -i -H 'Content-Type: application/json' -H 'Accept: application/json, text/event-stream' --data '{"jsonrpc":"2.0","id":1,"method":"initialize","params":{"protocolVersion":"2025-11-25","capabilities":{},"clientInfo":{"name":"nse-research","version":"0.1.0"}}}' https://mcp.nseindia.in/bhavcopy/cm/mcp`. Curl error 6, DNS resolution failed.
- `node --experimental-strip-types --input-type=module -` ran the source discovery below. Both endpoints failed during initialize.

```ts
import { connectNse, cmMarketEndpoint, bhavcopyEndpoint } from "./src/index.ts";

for (const endpoint of [cmMarketEndpoint, bhavcopyEndpoint]) {
  const started = performance.now();
  console.log(JSON.stringify({
    endpoint,
    timestamp: new Date().toISOString(),
    ...await connectNse(endpoint, 2500),
    latencyMs: Math.round(performance.now() - started),
  }));
}
```

## Pending gates

- Verify both preview runtimes and record their revision, endpoints, timing, and source health.
- Verify Bhavcopy tool name, arguments, payload, timestamps, and market-calendar input.
- Approve source rights before automatic collection. Public redistribution remains unverified.
- Filings expose an injected partial-failure seam. No live filing or news collection was implemented.
- No Git commit, push, deployment, or public serialization occurred.
