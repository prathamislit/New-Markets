import assert from "node:assert/strict";
import test from "node:test";
import { createRightsRegistry } from "../../../packages/rights/src/index.ts";
import { nseMcpRegistry } from "../../../packages/rights/src/nse-policy.ts";
import type { AlertEvent } from "../../../packages/domain/src/alerts.ts";
import { sendAlertEmail } from "../src/email.ts";

const now = new Date("2026-12-28T12:00:00Z");
const source = {provider: "Issuer", scope: "fact"} as const;
const rights = createRightsRegistry([{source, termsUrl: "https://issuer.test/terms",
  publicSourceUrl: "https://issuer.test/filings", reviewedAt: "2026-12-28T00:00:00Z",
  expiresAt: null, permits: {alert: true}}]);
const settings = {apiKey: "test-key", from: "alerts@example.test", to: "owner@example.test", dailyRemaining: 1, monthlyRemaining: 1};
const event: AlertEvent = {key: "rule:filing:1", ruleId: "rule", issuerId: "RELIANCE", kind: "filing",
  observedAt: "2026-12-28T11:00:00Z", session: "2026-12-28", sourceUrl: "https://issuer.test/filings/1", value: 80, threshold: 75};

test("NSE source denial blocks sending before provider calls", async () => {
  let calls = 0;
  const result = await sendAlertEmail(event, {provider: "NSE", scope: "quote"}, true,
    nseMcpRegistry, settings, now, async () => { calls++; throw new Error("unexpected"); });
  assert.deepEqual(result, {status: "blocked", reason: "source_rights"});
  assert.equal(calls, 0);
});

test("free budget and unverified observations block sending", async () => {
  const never = async () => { throw new Error("unexpected"); };
  assert.equal((await sendAlertEmail(event, source, false, rights, settings, now, never)).status, "blocked");
  assert.deepEqual(await sendAlertEmail(event, source, true, rights, {...settings, dailyRemaining: 0}, now, never),
    {status: "blocked", reason: "free_tier_budget"});
  assert.equal((await sendAlertEmail(event, source, true, rights, {...settings, monthlyRemaining: 0}, now, never)).status, "blocked");
});

test("provider acceptance is tracked separately from delivery", async () => {
  const calls: RequestInit[] = [];
  const fetcher = async (_url: string | URL | Request, init?: RequestInit) => {
    calls.push(init!);
    return Response.json({id: "email-123"});
  };
  const first = await sendAlertEmail(event, source, true, rights, settings, now, fetcher as typeof fetch);
  const replay = await sendAlertEmail(event, source, true, rights, settings, now, fetcher as typeof fetch);
  assert.deepEqual(first, {status: "accepted", providerId: "email-123"});
  assert.deepEqual(replay, first);
  assert.equal((calls[0]!.headers as Record<string,string>)["Idempotency-Key"],
    (calls[1]!.headers as Record<string,string>)["Idempotency-Key"]);
  assert.equal((await sendAlertEmail({...event, sourceUrl: "https://other.test/1"}, source, true,
    rights, settings, now, fetcher as typeof fetch)).status, "blocked");
  assert.equal(calls.length, 2);
});
