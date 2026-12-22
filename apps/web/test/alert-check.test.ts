import { createHmac } from "node:crypto";
import { expect, test } from "vitest";
import { handleAlertCheck, verifyTick } from "../api/alert-check.ts";

const secret = "fixture-secret";
const now = new Date("2026-12-22T09:00:00.000Z");
const tick = { cron: "*/5 * * * *", scheduledAt: "2026-12-22T08:55:00.000Z",
  id: "*/5 * * * *:2026-12-22T08:55:00.000Z" };
function signed(body = JSON.stringify(tick), stamp = now.toISOString()) {
  return new Request("https://example.test/api/alert-check", { method: "POST", body,
    headers: { "X-NSE-Timestamp": stamp, "X-NSE-Signature": createHmac("sha256", secret).update(`${stamp}.${body}`).digest("hex"),
      "Idempotency-Key": tick.id } });
}

test("verifies exact signed bytes, slot, and bounded clock", async () => {
  expect(await verifyTick(signed(), secret, now)).toEqual(tick);
  expect(await verifyTick(signed(JSON.stringify({...tick, cron:"changed"})), secret, now)).toBeUndefined();
  expect(await verifyTick(signed(undefined, "2026-12-22T08:54:59.000Z"), secret, now)).toBeUndefined();
});

test("receiver rejects missing secrets and never claims unverified collection", async () => {
  expect((await handleAlertCheck(signed(), {}, now)).status).toBe(503);
  const response = await handleAlertCheck(signed(), { TICK_SECRET: secret }, now);
  expect(response.status).toBe(503);
  expect(await response.json()).toEqual({ status:"disabled", reason:"durable_collection_unverified" });
  expect((await handleAlertCheck(new Request("https://example.test/api/alert-check"), { TICK_SECRET: secret }, now)).status).toBe(401);
});
