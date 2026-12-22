// Receivers verify HMAC-SHA256 of the timestamp, a dot, and the raw JSON body.
// A committed collection (including a replay) replies with {"status":"succeeded"}.
export interface Tick {
  id: string;
  scheduledAt: string;
  cron: string;
}

interface Heartbeat {
  lastScheduledAt: number;
  lastSuccessAt: number | null;
  consecutiveFailures: number;
  failedAttempts: number;
  missedTicks: number;
  lastAttemptMissedTicks: number;
  outcome: "running" | "succeeded" | "failed";
  attemptStartedAt: number;
}

interface StorageTransaction {
  get<T>(key: string): Promise<T | undefined>;
  put<T>(key: string, value: T): Promise<void>;
}

interface SchedulerStorage extends StorageTransaction {
  transaction<T>(callback: (transaction: StorageTransaction) => Promise<T>): Promise<T>;
}

interface SchedulerConfiguration {
  TICK_URL: string;
  TICK_SECRET: string;
  TICK_INTERVAL_SECONDS: string;
}

interface WorkerEnvironment extends SchedulerConfiguration {
  HEALTH_TOKEN: string;
  HEARTBEAT: {
    idFromName(name: string): unknown;
    get(id: unknown): { fetch(request: Request): Promise<Response> };
  };
}

interface ScheduledEvent {
  scheduledTime: number;
  cron: string;
}

const HEARTBEAT = "heartbeat";
const REQUEST_TIMEOUT_MS = 10_000;
const LEASE_MS = 30_000;

function intervalMs(config: SchedulerConfiguration): number {
  const seconds = Number(config.TICK_INTERVAL_SECONDS);
  if (!Number.isSafeInteger(seconds) || seconds < 60 || seconds > 86_400) {
    throw new Error("TICK_INTERVAL_SECONDS must be an integer between 60 and 86400");
  }
  return seconds * 1_000;
}

export function createTick(event: ScheduledEvent): Tick {
  const scheduledAt = new Date(event.scheduledTime).toISOString();
  return { id: `${event.cron}:${scheduledAt}`, scheduledAt, cron: event.cron };
}

export async function signedTickRequest(
  tick: Tick,
  config: SchedulerConfiguration,
  now: number,
): Promise<Request> {
  const url = new URL(config.TICK_URL);
  if (url.protocol !== "https:" || url.username || url.password || !config.TICK_SECRET) {
    throw new Error("An HTTPS tick endpoint and signing secret are required");
  }

  const body = JSON.stringify(tick);
  const timestamp = new Date(now).toISOString();
  const encoder = new TextEncoder();
  const key = await crypto.subtle.importKey(
    "raw", encoder.encode(config.TICK_SECRET), { name: "HMAC", hash: "SHA-256" }, false, ["sign"],
  );
  const signature = await crypto.subtle.sign("HMAC", key, encoder.encode(`${timestamp}.${body}`));
  const hex = Array.from(new Uint8Array(signature), (byte) => byte.toString(16).padStart(2, "0")).join("");

  return new Request(url, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "Idempotency-Key": tick.id,
      "X-NSE-Timestamp": timestamp,
      "X-NSE-Signature": hex,
    },
    body,
    redirect: "error",
    signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
  });
}

export async function runTick(
  event: ScheduledEvent,
  config: SchedulerConfiguration,
  storage: SchedulerStorage,
  submit: (request: Request) => Promise<Response> = (request) => fetch(request),
  now: () => number = Date.now,
): Promise<"succeeded" | "duplicate" | "busy"> {
  const tick = createTick(event);
  const startedAt = now();
  const interval = intervalMs(config);
  const claim = await storage.transaction(async (transaction) => {
    const previous = await transaction.get<Heartbeat>(HEARTBEAT);
    if (previous && (
      previous.lastScheduledAt > event.scheduledTime ||
      (previous.lastScheduledAt === event.scheduledTime && previous.outcome === "succeeded")
    )) return "duplicate";
    if (previous?.outcome === "running" && startedAt - previous.attemptStartedAt < LEASE_MS) {
      return "busy";
    }

    const missed = previous
      ? Math.max(0, Math.floor((event.scheduledTime - previous.lastScheduledAt) / interval) - 1)
      : 0;
    await transaction.put<Heartbeat>(HEARTBEAT, {
      lastScheduledAt: event.scheduledTime,
      lastSuccessAt: previous?.lastSuccessAt ?? null,
      consecutiveFailures: (previous?.consecutiveFailures ?? 0) + Number(previous?.outcome === "running"),
      failedAttempts: (previous?.failedAttempts ?? 0) + Number(previous?.outcome === "running"),
      missedTicks: (previous?.missedTicks ?? 0) + missed,
      lastAttemptMissedTicks: previous?.lastScheduledAt === event.scheduledTime
        ? previous.lastAttemptMissedTicks
        : missed,
      outcome: "running",
      attemptStartedAt: startedAt,
    });
    return "claimed";
  });
  if (claim !== "claimed") return claim;

  let succeeded = false;
  try {
    const response = await submit(await signedTickRequest(tick, config, startedAt));
    if (!response.ok) throw new Error("Tick receiver returned a failure");
    const result = await response.json() as { status?: string };
    if (result.status !== "succeeded") throw new Error("Tick receiver did not confirm collection");
    succeeded = true;
  } finally {
    await storage.transaction(async (transaction) => {
      const current = await transaction.get<Heartbeat>(HEARTBEAT);
      if (current?.lastScheduledAt !== event.scheduledTime || current.attemptStartedAt !== startedAt) return;
      await transaction.put<Heartbeat>(HEARTBEAT, {
        ...current,
        outcome: succeeded ? "succeeded" : "failed",
        lastSuccessAt: succeeded ? now() : current.lastSuccessAt,
        consecutiveFailures: succeeded ? 0 : current.consecutiveFailures + 1,
        failedAttempts: current.failedAttempts + Number(!succeeded),
      });
    });
  }
  return "succeeded";
}

export async function heartbeatHealth(
  storage: SchedulerStorage,
  config: SchedulerConfiguration,
  now: number,
): Promise<Response> {
  const interval = intervalMs(config);
  const heartbeat = await storage.get<Heartbeat>(HEARTBEAT);
  const lastSuccessAt = heartbeat?.lastSuccessAt ?? null;
  const issues: string[] = [];
  if (!heartbeat) issues.push("missing_heartbeat");
  if (heartbeat && now - heartbeat.lastScheduledAt > 2 * interval) issues.push("missed_tick");
  if (heartbeat && heartbeat.lastAttemptMissedTicks > 0) issues.push("recorded_tick_gap");
  if (lastSuccessAt === null) issues.push("collection_unverified");
  if (lastSuccessAt !== null && now - lastSuccessAt > 2 * interval) issues.push("stale_collection");
  if (heartbeat?.outcome === "failed") issues.push("collection_failed");
  if (heartbeat?.outcome === "running" && now - heartbeat.attemptStartedAt >= LEASE_MS) {
    issues.push("stalled_collection");
  }
  if ((heartbeat?.consecutiveFailures ?? 0) >= 2) issues.push("repeated_failures");

  return Response.json({
    status: issues.length === 0 ? "healthy" : "unhealthy",
    issues,
    heartbeat: heartbeat ?? null,
  }, { status: issues.length === 0 ? 200 : 503, headers: { "Cache-Control": "no-store" } });
}

export class SchedulerHeartbeat {
  private readonly storage: SchedulerStorage;
  private readonly config: SchedulerConfiguration;

  constructor(state: { storage: SchedulerStorage }, config: SchedulerConfiguration) {
    this.storage = state.storage;
    this.config = config;
  }

  async fetch(request: Request): Promise<Response> {
    const pathname = new URL(request.url).pathname;
    if (request.method === "GET" && pathname === "/health") {
      return heartbeatHealth(this.storage, this.config, Date.now());
    }
    if (request.method === "POST" && pathname === "/tick") {
      const result = await runTick(
        await request.json() as ScheduledEvent,
        this.config,
        this.storage,
      );
      return Response.json({ result }, { status: result === "busy" ? 409 : 200 });
    }
    return new Response(null, { status: 404 });
  }
}

export default {
  scheduled(event: ScheduledEvent, env: WorkerEnvironment, context: { waitUntil(task: Promise<void>): void }) {
    const heartbeat = env.HEARTBEAT.get(env.HEARTBEAT.idFromName("scheduler"));
    context.waitUntil((async () => {
      const response = await heartbeat.fetch(new Request("https://scheduler.internal/tick", {
        method: "POST",
        body: JSON.stringify({ scheduledTime: event.scheduledTime, cron: event.cron }),
      }));
      if (!response.ok) throw new Error(`Scheduler tick did not finish (${response.status})`);
    })());
  },

  async fetch(request: Request, env: WorkerEnvironment): Promise<Response> {
    if (request.method !== "GET" || new URL(request.url).pathname !== "/health") {
      return new Response(null, { status: 404 });
    }
    if (!env.HEALTH_TOKEN || request.headers.get("Authorization") !== `Bearer ${env.HEALTH_TOKEN}`) {
      return new Response(null, { status: 401 });
    }
    const heartbeat = env.HEARTBEAT.get(env.HEARTBEAT.idFromName("scheduler"));
    return heartbeat.fetch(new Request("https://scheduler.internal/health"));
  },
};
