import { createRightsRegistry, type ProviderRights } from "./index.ts";

/** NSE's MCP page invites individual dashboards and informational queries. */
export const nseMcpRights: readonly ProviderRights[] = ([
  "quote", "index-weight", "index-constituents", "derived-chart", "fact",
] as const).map(scope => ({
  source: { provider: "NSE", scope },
  termsUrl: "https://www.nseindia.com/nse-mcp",
  reviewedAt: "2026-12-28T00:00:00.000Z",
  expiresAt: null,
  permits: {
    personalQuery: true,
    collect: false, store: false, localInference: false,
    alert: false, publicDisplay: false, excerpt: false,
    publicDerivative: false,
  },
}));

export const nseMcpRegistry = createRightsRegistry(nseMcpRights);
