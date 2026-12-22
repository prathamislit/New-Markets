import { createHmac } from "node:crypto";
import assert from "node:assert/strict";
import test from "node:test";
import worker, { heartbeatHealth, runTick } from "../src/index.ts";

const config = {
  TICK_URL: "https://example.test/api/alert-check",
  TICK_SECRET: "synthetic-signing-secret",
  TICK_INTERVAL_SECONDS: "300",
};
const scheduledTime = Date.parse("2026-11-23T23:55:00Z");
const event = { scheduledTime, cron: "*/5 * * * *" };
const success = () => Response.json({ status: "succeeded" });
const at = (time: number) => () => time;

class Storage {
  private values = new Map<string, unknown>();
  private queue: Promise<unknown> = Promise.resolve();

  async get<T>(key: string): Promise<T | undefined> {
    return structuredClone(this.values.get(key)) as T | undefined;
  }

  async put<T>(key: string, value: T): Promise<void> {
    this.values.set(key, structuredClone(value));
  }

  transaction<T>(callback: (transaction: Storage) => Promise<T>): Promise<T> {
    const operation = this.queue.then(() => callback(this));
    this.queue = operation.catch(() => {});
    return operation;
  }
}

test("signs the original scheduled slot and persists successful deduplication", async () => {
  const storage = new Storage();
  const submit = async (request: Request) => {
    const body = await request.text();
    const timestamp = request.headers.get("X-NSE-Timestamp");
    const signature = createHmac("sha256", config.TICK_SECRET).update(`${timestamp}.${body}`).digest("hex");
    assert.equal(request.redirect, "error");
    assert.equal(request.headers.get("X-NSE-Signature"), signature);
    assert.equal(request.headers.get("Idempotency-Key"), `${event.cron}:2026-11-23T23:55:00.000Z`);
    assert.deepEqual(JSON.parse(body), {
      id: request.headers.get("Idempotency-Key"),
      scheduledAt: "2026-11-23T23:55:00.000Z",
      cron: event.cron,
    });
    assert.equal(timestamp, "2026-11-24T00:00:00.000Z");
    return success();
  };
  const clock = at(scheduledTime + 300_000);
  assert.equal(await runTick(event, config, storage, submit, clock), "succeeded");
  assert.equal(await runTick(event, config, storage, () => assert.fail("duplicate request"), clock), "duplicate");
  assert.equal((await heartbeatHealth(storage, config, clock())).status, 200);
});

test("allows only one in-flight dispatch and safely reclaims an expired lease", async () => {
  const storage = new Storage();
  let start: () => void = () => assert.fail("missing deferred");
  const started = new Promise<void>((resolve) => { start = resolve; });
  let finish: (response: Response) => void = () => assert.fail("missing deferred");
  const result = new Promise<Response>((resolve) => { finish = resolve; });
  const first = runTick(event, config, storage, async () => {
    start();
    return result;
  }, at(scheduledTime));
  await started;
  const collide = () => assert.fail("lease allowed concurrent dispatch");
  assert.equal(await runTick(event, config, storage, collide, at(scheduledTime)), "busy");
  assert.equal(await runTick(event, config, storage, async () => success(), at(scheduledTime + 30_000)), "succeeded");
  finish(success());
  await first;
  const health = await heartbeatHealth(storage, config, scheduledTime + 30_001);
  assert.equal((await health.json()).heartbeat.lastSuccessAt, scheduledTime + 30_000);
});

test("reports missing and stale ticks, records gaps, and recovers", async () => {
  const storage = new Storage();
  const missing = await heartbeatHealth(storage, config, scheduledTime);
  assert.equal(missing.status, 503);
  assert.deepEqual((await missing.json()).issues, ["missing_heartbeat", "collection_unverified"]);

  await runTick(event, config, storage, async () => success(), at(scheduledTime));
  const stale = await heartbeatHealth(storage, config, scheduledTime + 900_000);
  assert.deepEqual((await stale.json()).issues, ["missed_tick", "stale_collection"]);

  for (const offset of [900_000, 1_200_000]) {
    const nextTime = scheduledTime + offset;
    await runTick({ ...event, scheduledTime: nextTime }, config, storage, async () => success(), at(nextTime));
    const health = await heartbeatHealth(storage, config, nextTime);
    assert.equal(health.status, offset === 900_000 ? 503 : 200);
    assert.equal((await health.json()).heartbeat.missedTicks, 2);
  }
});

test("rejects accepted-only responses and tracks consecutive failures", async () => {
  const storage = new Storage();
  const pending = async () => Response.json({ status: "queued" }, { status: 202 });
  for (const offset of [0, 1_000]) {
    await assert.rejects(runTick(event, config, storage, pending, at(scheduledTime + offset)), /did not confirm/);
  }
  const health = await heartbeatHealth(storage, config, scheduledTime + 2_000);
  assert.equal(health.status, 503);
  assert.deepEqual((await health.json()).issues, ["collection_unverified", "collection_failed", "repeated_failures"]);
});

test("exposes authenticated health without a public tick entry point", async () => {
  const env = {
    ...config,
    HEALTH_TOKEN: "private-health-token",
    HEARTBEAT: {
      idFromName: (name: string) => name,
      get: () => ({ fetch: async () => new Response("mock heartbeat") }),
    },
  };
  assert.equal((await worker.fetch(new Request("https://worker.test/health"), env)).status, 401);
  const request = new Request("https://worker.test/health", {
    headers: { Authorization: "Bearer private-health-token" },
  });
  assert.equal(await (await worker.fetch(request, env)).text(), "mock heartbeat");
  assert.equal((await worker.fetch(new Request("https://worker.test/tick", { method: "POST" }), env)).status, 404);
});
