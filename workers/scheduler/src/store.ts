/** Transactional scheduler metadata. Never store quote values or holdings here. */
export interface Transaction {
  get<T>(key: string): Promise<T | undefined>;
  put<T>(key: string, value: T): Promise<void>;
}

export interface TransactionalStorage extends Transaction {
  transaction<T>(callback: (transaction: Transaction) => Promise<T>): Promise<T>;
}

interface TickState {
  version: 1;
  status: "running" | "committed";
  token: string;
  leaseUntil: number;
  cursor?: string;
  evidence?: readonly EvidenceMetadata[];
}

interface OutboxState {
  version: 1;
  status: "queued" | "accepted" | "delivered" | "failed";
  expiresAt: number;
}

export interface EvidenceMetadata {
  id: string;
  source: string;
  asOf: string;
  digest: string;
}

export type TickClaim =
  | { status: "claimed"; token: string }
  | { status: "busy" | "duplicate" };

function nonempty(value: string, label: string): void {
  if (typeof value !== "string" || !value.trim() || value.length > 256) {
    throw new TypeError(`Invalid ${label}`);
  }
}

function finiteTime(value: number): void {
  if (!Number.isSafeInteger(value) || value < 0) throw new TypeError("Invalid clock");
}

function validMetadata(item: EvidenceMetadata): EvidenceMetadata {
  nonempty(item.id, "evidence ID");
  nonempty(item.source, "source");
  if (typeof item.asOf !== "string" || !Number.isFinite(Date.parse(item.asOf))) {
    throw new TypeError("Invalid evidence timestamp");
  }
  if (!/^[a-f0-9]{64}$/.test(item.digest)) throw new TypeError("Invalid evidence digest");
  return { id: item.id, source: item.source, asOf: item.asOf, digest: item.digest };
}

/** The token fences a crashed or delayed worker after its lease is reclaimed. */
export function createStateStore(storage: TransactionalStorage, clock: () => number, token: () => string) {
  return {
    async claimTick(slot: string, leaseMs: number): Promise<TickClaim> {
      nonempty(slot, "slot");
      if (!Number.isSafeInteger(leaseMs) || leaseMs < 1_000 || leaseMs > 300_000) {
        throw new RangeError("Invalid lease duration");
      }
      const now = clock();
      finiteTime(now);
      return storage.transaction(async (tx) => {
        const key = `tick:${slot}`;
        const previous = await tx.get<TickState>(key);
        if (previous && previous.version !== 1) throw new Error("Unsupported tick schema");
        if (previous?.status === "committed") return { status: "duplicate" };
        if (previous?.status === "running" && previous.leaseUntil > now) return { status: "busy" };
        const claimToken = token();
        nonempty(claimToken, "claim token");
        if (previous?.token === claimToken) throw new Error("Reused claim token");
        await tx.put<TickState>(key, { version: 1, status: "running", token: claimToken, leaseUntil: now + leaseMs });
        return { status: "claimed", token: claimToken };
      });
    },

    async commitBatch(slot: string, claimToken: string, cursor: string, evidence: readonly EvidenceMetadata[]): Promise<boolean> {
      nonempty(slot, "slot");
      nonempty(claimToken, "claim token");
      nonempty(cursor, "cursor");
      if (!Array.isArray(evidence) || evidence.length > 50) throw new RangeError("Invalid batch size");
      const metadata = evidence.map(validMetadata);
      if (new Set(metadata.map((item) => item.id)).size !== metadata.length) throw new Error("Duplicate evidence ID");
      const now = clock();
      finiteTime(now);
      return storage.transaction(async (tx) => {
        const key = `tick:${slot}`;
        const previous = await tx.get<TickState>(key);
        if (!previous || previous.version !== 1 || previous.status !== "running" ||
          previous.token !== claimToken || previous.leaseUntil <= now) return false;
        await tx.put<TickState>(key, { ...previous, status: "committed", cursor, evidence: metadata });
        return true;
      });
    },

    async enqueueOnce(key: string, retentionMs: number): Promise<boolean> {
      nonempty(key, "outbox key");
      if (!Number.isSafeInteger(retentionMs) || retentionMs < 60_000 || retentionMs > 30 * 86_400_000) {
        throw new RangeError("Invalid retention");
      }
      const now = clock();
      finiteTime(now);
      return storage.transaction(async (tx) => {
        const storageKey = `outbox:${key}`;
        const previous = await tx.get<OutboxState>(storageKey);
        if (previous && previous.version !== 1) throw new Error("Unsupported outbox schema");
        if (previous && previous.expiresAt > now) return false;
        await tx.put<OutboxState>(storageKey, { version: 1, status: "queued", expiresAt: now + retentionMs });
        return true;
      });
    },

    async recordReceipt(key: string, status: "accepted" | "delivered" | "failed"): Promise<boolean> {
      nonempty(key, "outbox key");
      const now = clock();
      finiteTime(now);
      return storage.transaction(async (tx) => {
        const storageKey = `outbox:${key}`;
        const previous = await tx.get<OutboxState>(storageKey);
        if (!previous || previous.version !== 1 || previous.expiresAt <= now) return false;
        if (previous.status === "delivered") return status === "delivered";
        if (previous.status === status) return true;
        await tx.put<OutboxState>(storageKey, { ...previous, status });
        return true;
      });
    },
  };
}
