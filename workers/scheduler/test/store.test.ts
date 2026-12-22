import assert from "node:assert/strict";
import test from "node:test";
import { createStateStore, type TransactionalStorage } from "../src/store.ts";

class MemoryStorage implements TransactionalStorage {
  private values = new Map<string, unknown>();
  private queue: Promise<unknown> = Promise.resolve();

  async get<T>(key: string): Promise<T | undefined> {
    return structuredClone(this.values.get(key)) as T | undefined;
  }

  async put<T>(key: string, value: T): Promise<void> {
    this.values.set(key, structuredClone(value));
  }

  transaction<T>(callback: (tx: MemoryStorage) => Promise<T>): Promise<T> {
    const operation = this.queue.then(() => callback(this));
    this.queue = operation.catch(() => {});
    return operation;
  }

  snapshot(): string {
    return JSON.stringify([...this.values]);
  }
}

test("concurrent claims dedupe, expired leases fence crashed workers", async () => {
  const storage = new MemoryStorage();
  let now = 1_000_000;
  let generation = 0;
  const state = createStateStore(storage, () => now, () => `claim-${++generation}`);
  const [first, second] = await Promise.all([state.claimTick("slot-1", 1_000), state.claimTick("slot-1", 1_000)]);
  assert.equal(first.status, "claimed");
  assert.deepEqual(second, { status: "busy" });
  now += 1_000;
  const recovered = await state.claimTick("slot-1", 1_000);
  assert.equal(recovered.status, "claimed");
  assert.equal(await state.commitBatch("slot-1", first.status === "claimed" ? first.token : "", "cursor-1", []), false);
  assert.equal(await state.commitBatch("slot-1", recovered.status === "claimed" ? recovered.token : "", "cursor-1", []), true);
  assert.deepEqual(await state.claimTick("slot-1", 1_000), { status: "duplicate" });
});

test("commits only bounded metadata and one cursor transaction", async () => {
  const storage = new MemoryStorage();
  const state = createStateStore(storage, () => 1_000_000, () => "claim-1");
  const claim = await state.claimTick("slot-1", 5_000);
  assert.equal(claim.status, "claimed");
  const metadata = [{ id: "filing-1", source: "company-filing", asOf: "2026-12-18T00:00:00Z",
    digest: "a".repeat(64), value: 999, holdings: ["private"] }];
  assert.equal(await state.commitBatch("slot-1", claim.status === "claimed" ? claim.token : "", "page-2", metadata), true);
  const snapshot = storage.snapshot();
  assert.match(snapshot, /page-2/);
  assert.equal(snapshot.includes("999"), false);
  assert.equal(snapshot.includes("private"), false);
  assert.equal(await state.commitBatch("slot-1", "claim-1", "page-3", []), false);
});

test("outbox dedupes through retention and receipt reconciliation", async () => {
  const storage = new MemoryStorage();
  let now = 1_000_000;
  const state = createStateStore(storage, () => now, () => "claim-1");
  const [first, second] = await Promise.all([state.enqueueOnce("alert-1", 60_000), state.enqueueOnce("alert-1", 60_000)]);
  assert.deepEqual([first, second], [true, false]);
  assert.equal(await state.recordReceipt("alert-1", "accepted"), true);
  assert.equal(await state.recordReceipt("alert-1", "delivered"), true);
  assert.equal(await state.recordReceipt("alert-1", "failed"), false);
  assert.equal(await state.enqueueOnce("alert-1", 60_000), false);
  now += 60_000;
  assert.equal(await state.recordReceipt("alert-1", "delivered"), false);
  assert.equal(await state.enqueueOnce("alert-1", 60_000), true);
});

test("unknown schema fails closed instead of overwriting state", async () => {
  const storage = new MemoryStorage();
  await storage.put("tick:slot-1", { version: 2, status: "running" });
  const state = createStateStore(storage, () => 1_000_000, () => "claim-1");
  await assert.rejects(state.claimTick("slot-1", 1_000), /schema/);
});
