import { pathToFileURL } from "node:url";

export function httpsUrl(value: string): URL {
  const url = new URL(value);
  if (url.protocol !== "https:" || url.username || url.password) {
    throw new Error("An HTTPS endpoint is required");
  }
  return url;
}

const HEALTH_ISSUES = new Set([
  "missing_heartbeat", "missed_tick", "recorded_tick_gap", "collection_unverified",
  "stale_collection", "collection_failed", "stalled_collection", "repeated_failures",
]);

export async function verifyHeartbeat(
  heartbeatUrl: string,
  token: string,
  request: typeof fetch = fetch,
  baseline = { missedTicks: 0, failedAttempts: 0 },
): Promise<void> {
  if (!token) throw new Error("Heartbeat token is required");
  const response = await request(httpsUrl(heartbeatUrl), {
    headers: { Authorization: `Bearer ${token}`, "Cache-Control": "no-cache" },
    redirect: "error",
    signal: AbortSignal.timeout(10_000),
  });
  const result = await response.json().catch(() => null) as {
    status?: string;
    issues?: unknown;
    heartbeat?: { missedTicks: number; failedAttempts: number };
  } | null;
  const issues = Array.isArray(result?.issues)
    ? result.issues.filter((issue) => typeof issue === "string" && HEALTH_ISSUES.has(issue))
    : [];
  if (!response.ok || result?.status !== "healthy" || !Array.isArray(result.issues) || result.issues.length) {
    throw new Error(`Worker heartbeat failed (HTTP ${response.status}${issues.length ? `: ${issues.join(", ")}` : ""})`);
  }
  const heartbeat = result.heartbeat;
  if (!heartbeat || !Number.isSafeInteger(heartbeat.missedTicks) ||
    !Number.isSafeInteger(heartbeat.failedAttempts) || heartbeat.missedTicks < 0 ||
    heartbeat.failedAttempts < 0) {
    throw new Error("Worker did not return durable heartbeat counters");
  }
  if (heartbeat.missedTicks !== baseline.missedTicks || heartbeat.failedAttempts !== baseline.failedAttempts) {
    throw new Error(`Heartbeat counters differ from the reviewed baseline (missed: ${heartbeat.missedTicks}, failed: ${heartbeat.failedAttempts})`);
  }
}

export function heartbeatBaseline(env: NodeJS.ProcessEnv) {
  const missedTicks = Number(env.HEARTBEAT_MISSED_TICKS_BASELINE ?? "0");
  const failedAttempts = Number(env.HEARTBEAT_FAILED_ATTEMPTS_BASELINE ?? "0");
  if (!Number.isSafeInteger(missedTicks) || !Number.isSafeInteger(failedAttempts) ||
    missedTicks < 0 || failedAttempts < 0) {
    throw new Error("Invalid heartbeat counter baseline");
  }
  return { missedTicks, failedAttempts };
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  try {
    await verifyHeartbeat(process.env.HEARTBEAT_URL ?? "", process.env.HEARTBEAT_TOKEN ?? "", fetch, heartbeatBaseline(process.env));
    console.log("Collection heartbeat is healthy.");
  } catch (error) {
    console.error(error instanceof Error ? error.message : "Heartbeat verification failed");
    process.exitCode = 1;
  }
}
