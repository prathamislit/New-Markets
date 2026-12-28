import assert from "node:assert/strict";
import test from "node:test";
import { nseMcpRegistry, nseMcpRights } from "../src/nse-policy.ts";
import { serializePublicResearch, type RightsUse } from "../src/index.ts";

test("reviewed NSE scopes deny each automated use", () => {
  const uses: RightsUse[] = ["collect", "store", "localInference", "alert", "publicDisplay", "excerpt", "publicDerivative"];
  for (const entry of nseMcpRights) {
    assert.equal(nseMcpRegistry.allows(entry.source, "personalQuery", new Date("2026-12-28T12:00:00Z")), true);
    for (const use of uses) assert.equal(nseMcpRegistry.allows(entry.source, use, new Date("2026-12-28T12:00:00Z")), false);
  }
  const quote = nseMcpRights[0]!.source;
  assert.deepEqual(serializePublicResearch([{source: quote, value: 100, unit: "INR_per_share",
    asOf: "2026-12-28T00:00:00.000Z", stale: false, evidenceUrl: "https://www.nseindia.com/"}],
    nseMcpRegistry, new Date("2026-12-28T12:00:00Z")), {items: []});
});
