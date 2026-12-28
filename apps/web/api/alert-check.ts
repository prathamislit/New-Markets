import { createHmac, timingSafeEqual } from "node:crypto";

interface Tick { id: string; scheduledAt: string; cron: string }
const headers = { "Cache-Control": "no-store" };
function validTime(value: string): number | undefined {
  const parsed = Date.parse(value);
  return Number.isFinite(parsed) && new Date(parsed).toISOString() === value ? parsed : undefined;
}

async function boundedBody(request: Request): Promise<string | undefined> {
  if (!request.body) return;
  const reader = request.body.getReader();
  const chunks: Uint8Array[] = [];
  let length = 0;
  try {
    while (true) {
      const {done, value} = await reader.read();
      if (done) break;
      length += value.length;
      if (length > 2048) return;
      chunks.push(value);
    }
    return Buffer.concat(chunks).toString("utf8");
  } finally { void reader.cancel().catch(() => {}); }
}

export async function verifyTick(request: Request, secret: string, now: Date): Promise<Tick | undefined> {
  if (request.method !== "POST" || new URL(request.url).pathname !== "/api/alert-check" ||
    !secret || !Number.isFinite(now.getTime())) return;
  const stamp = request.headers.get("X-NSE-Timestamp");
  const signature = request.headers.get("X-NSE-Signature");
  const key = request.headers.get("Idempotency-Key");
  if (!stamp || !signature || !key || !/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d\.\d{3}Z$/.test(stamp) ||
    !/^[a-f0-9]{64}$/.test(signature)) return;
  const signedAt = validTime(stamp);
  if (signedAt === undefined || Math.abs(now.getTime() - signedAt) > 5 * 60_000) return;
  const body = await boundedBody(request);
  if (body === undefined) return;
  const expected = createHmac("sha256", secret).update(`${stamp}.${body}`).digest();
  if (!timingSafeEqual(expected, Buffer.from(signature, "hex"))) return;
  try {
    const tick = JSON.parse(body) as Tick;
    if (!tick || Object.keys(tick).sort().join(",") !== "cron,id,scheduledAt" ||
      typeof tick.cron !== "string" || tick.cron.length > 64 ||
      !/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d\.\d{3}Z$/.test(tick.scheduledAt) ||
      validTime(tick.scheduledAt) === undefined ||
      tick.id !== `${tick.cron}:${tick.scheduledAt}` || tick.id !== key) return;
    return tick;
  } catch { return; }
}

/** Collection remains disabled until durable receipts and source rights pass. */
export async function handleAlertCheck(request: Request, env: Record<string,string|undefined>, now = new Date()): Promise<Response> {
  if (!env.TICK_SECRET) return Response.json({ status: "disabled" }, { status: 503, headers });
  const tick = await verifyTick(request, env.TICK_SECRET, now);
  if (!tick) return Response.json({ status: "unauthorized" }, { status: 401, headers });
  return Response.json({ status: "disabled", reason: "durable_collection_unverified" }, { status: 503, headers });
}

export default { fetch(request: Request) { return handleAlertCheck(request, process.env); } };
