import type { AlertEvent } from "../../../packages/domain/src/alerts.ts";
import type { RightsRegistry, SourceReference } from "../../../packages/rights/src/index.ts";

export interface EmailSettings {
  apiKey: string;
  from: string;
  to: string;
  /** Remaining free-tier allowances, persisted by the caller. */
  dailyRemaining: number;
  monthlyRemaining: number;
}

export type EmailResult =
  | { status: "accepted"; providerId: string }
  | { status: "blocked" | "failed"; reason: string };

/** A provider acceptance is not an inbox delivery receipt. */
export async function sendAlertEmail(
  event: AlertEvent, source: SourceReference, verified: boolean,
  rights: RightsRegistry, settings: EmailSettings, now: Date,
  fetcher: typeof fetch = fetch,
): Promise<EmailResult> {
  if (!verified || !rights.allows(source, "alert", now)) return {status: "blocked", reason: "source_rights"};
  if (!Number.isSafeInteger(settings.dailyRemaining) || settings.dailyRemaining < 1 || settings.dailyRemaining > 100 ||
      !Number.isSafeInteger(settings.monthlyRemaining) || settings.monthlyRemaining < 1 || settings.monthlyRemaining > 3_000) {
    return {status: "blocked", reason: "free_tier_budget"};
  }
  if (!settings.apiKey || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(settings.to) ||
      !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(settings.from)) {
    return {status: "blocked", reason: "sender_not_configured"};
  }
  const observed = Date.parse(event.observedAt);
  let sourceUrl: string;
  try {
    sourceUrl = new URL(event.sourceUrl).href;
    if (rights.publicSourceLink(source, sourceUrl) !== sourceUrl) throw new Error("Unreviewed source link");
  } catch { return {status: "blocked", reason: "source_link"}; }
  if (!event.key || event.key.length > 256 || !/^[A-Z0-9][A-Z0-9._-]{0,31}$/.test(event.issuerId) ||
      !event.kind || !Number.isFinite(event.value) ||
      !Number.isFinite(event.threshold) || !Number.isFinite(observed) ||
      observed > now.getTime() || now.getTime() - observed > 7 * 86_400_000) {
    return {status: "blocked", reason: "invalid_event"};
  }
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(event.key));
  const idempotencyKey = `market-alert/${Array.from(new Uint8Array(digest), byte => byte.toString(16).padStart(2, "0")).join("")}`;
  const payload = {
    from: settings.from, to: [settings.to], subject: `${event.issuerId} · ${event.kind}`,
    text: `${event.issuerId}: ${event.kind}\nObserved: ${event.value}\nThreshold: ${event.threshold}\nAs of: ${event.observedAt}\nSource: ${sourceUrl}\n`,
  };
  try {
    const response = await fetcher("https://api.resend.com/emails", {
      method: "POST", redirect: "error", signal: AbortSignal.timeout(10_000),
      headers: {"Authorization": `Bearer ${settings.apiKey}`, "Content-Type": "application/json", "Idempotency-Key": idempotencyKey},
      body: JSON.stringify(payload),
    });
    if (!response.ok) return {status: "failed", reason: `provider_http_${response.status}`};
    const body = await response.json() as {id?: unknown};
    if (typeof body.id !== "string" || !body.id.trim()) return {status: "failed", reason: "missing_provider_id"};
    return {status: "accepted", providerId: body.id};
  } catch { return {status: "failed", reason: "provider_unavailable"}; }
}
