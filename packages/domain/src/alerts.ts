export type AlertKind = "price-above" | "price-below" | "move-absolute" | "volume-spike";

export interface AlertRule {
  readonly id: string;
  readonly issuerId: string;
  readonly kind: AlertKind;
  readonly threshold: number;
  readonly enabled: boolean;
}

export interface AlertObservation {
  readonly issuerId: string;
  readonly session: string;
  readonly asOf: string;
  readonly stale: boolean;
  readonly price: number;
  readonly changePercent: number;
  readonly volumeRatio: number;
  readonly sourceUrl: string;
}

export interface AlertEvent {
  readonly key: string;
  readonly ruleId: string;
  readonly issuerId: string;
  readonly kind: AlertKind | SignalKind;
  readonly observedAt: string;
  readonly session: string;
  readonly sourceUrl: string;
  readonly value: number;
  readonly threshold: number;
}

export type SignalKind = "technical" | "earnings" | "filing" | "corporate-action";

export interface SignalRule {
  readonly id: string;
  readonly issuerId: string;
  readonly kind: SignalKind;
  /** Minimum evidence-backed risk score, from 0 to 100. */
  readonly threshold: number;
  readonly enabled: boolean;
  readonly maxAgeMs: number;
}

export interface SignalObservation {
  readonly id: string;
  readonly issuerId: string;
  readonly kind: SignalKind;
  readonly asOf: string;
  readonly sourceUrl: string;
  readonly riskScore: number;
  readonly quality: "verified" | "stale" | "synthetic";
  /** Technical signals require adjusted price inputs. */
  readonly adjustedInput?: boolean;
}

function validSourceUrl(value: string): boolean {
  try {
    const url = new URL(value);
    return url.protocol === "https:" && !!url.hostname && !url.username && !url.password;
  } catch { return false; }
}

/** Alert evaluation never sends an email; the durable outbox handles delivery. */
export function evaluateSignalAlert(
  rule: SignalRule, current: SignalObservation, now: Date,
  previous?: SignalObservation,
): AlertEvent | undefined {
  if (!rule.enabled || !rule.id.trim() || !current.id.trim() ||
    rule.issuerId !== current.issuerId || rule.kind !== current.kind || current.quality !== "verified") return;
  if (!Number.isFinite(rule.threshold) || rule.threshold < 0 || rule.threshold > 100 ||
    !Number.isFinite(current.riskScore) || current.riskScore < 0 || current.riskScore > 100 ||
    !Number.isSafeInteger(rule.maxAgeMs) || rule.maxAgeMs <= 0 || rule.maxAgeMs > 7 * 86_400_000) return;
  if (current.kind === "technical" && current.adjustedInput !== true) return;
  const observed = Date.parse(current.asOf);
  if (!Number.isFinite(observed) || !Number.isFinite(now.valueOf()) ||
    observed > now.valueOf() || now.valueOf() - observed > rule.maxAgeMs ||
    !validSourceUrl(current.sourceUrl)) return;
  if (previous?.id === current.id && previous.issuerId === current.issuerId &&
    previous.kind === current.kind && previous.quality === "verified" &&
    Number.isFinite(previous.riskScore) && previous.riskScore >= rule.threshold) return;
  if (previous?.id === current.id && previous.issuerId === current.issuerId &&
    previous.kind === current.kind && Date.parse(previous.asOf) >= observed) return;
  if (current.riskScore < rule.threshold) return;
  const parts = new Intl.DateTimeFormat("en-US", {timeZone: "Asia/Kolkata", year: "numeric", month: "2-digit", day: "2-digit"}).formatToParts(observed);
  const part = (type: string) => parts.find(p => p.type === type)?.value;
  const session = `${part("year")}-${part("month")}-${part("day")}`;
  return {key: JSON.stringify([rule.id, current.issuerId, current.kind, current.id, rule.threshold]),
    ruleId: rule.id, issuerId: current.issuerId, kind: current.kind,
    observedAt: current.asOf, session, sourceUrl: current.sourceUrl,
    value: current.riskScore, threshold: rule.threshold};
}

function value(rule: AlertRule, observation: AlertObservation): number {
  switch (rule.kind) {
    case "price-above":
    case "price-below": return observation.price;
    case "move-absolute": return Math.abs(observation.changePercent);
    case "volume-spike": return observation.volumeRatio;
  }
}

function crossed(rule: AlertRule, current: number, previous: number | undefined): boolean {
  if (rule.kind === "price-below") return current < rule.threshold && (previous === undefined || previous >= rule.threshold);
  return current > rule.threshold && (previous === undefined || previous <= rule.threshold);
}

export function evaluateAlert(
  rule: AlertRule,
  current: AlertObservation,
  now: Date,
  previous?: AlertObservation,
): AlertEvent | undefined {
  if (!rule.enabled || !rule.id.trim() || rule.issuerId !== current.issuerId) return;
  if (current.stale || !Number.isFinite(rule.threshold) || rule.threshold <= 0) return;
  if (![current.price, current.changePercent, current.volumeRatio].every(Number.isFinite)) return;
  if (current.price <= 0 || current.volumeRatio < 0) return;
  const observedAt = Date.parse(current.asOf);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(current.session) || !Number.isFinite(observedAt)) return;
  if (!Number.isFinite(now.getTime()) || observedAt > now.getTime() || now.getTime() - observedAt > 15 * 60_000) return;
  const dateParts = new Intl.DateTimeFormat("en-US", {timeZone: "Asia/Kolkata", year: "numeric", month: "2-digit", day: "2-digit"}).formatToParts(observedAt);
  const part = (type: string) => dateParts.find(p => p.type === type)?.value;
  if (`${part("year")}-${part("month")}-${part("day")}` !== current.session) return;
  if (previous && (Date.parse(previous.asOf) >= observedAt || previous.session > current.session)) return;
  try {
    const url = new URL(current.sourceUrl);
    if (url.protocol !== "https:" || !url.hostname || url.username || url.password) return;
  } catch { return; }
  const prior = previous?.issuerId === current.issuerId && !previous.stale
    && ((rule.kind === "price-above" || rule.kind === "price-below") || previous.session === current.session)
    ? value(rule, previous) : undefined;
  const observed = value(rule, current);
  if (!crossed(rule, observed, prior)) return;
  return {
    key: JSON.stringify([rule.id, rule.issuerId, current.session, rule.kind, rule.threshold]),
    ruleId: rule.id,
    issuerId: rule.issuerId,
    kind: rule.kind,
    observedAt: current.asOf,
    session: current.session,
    sourceUrl: current.sourceUrl,
    value: observed,
    threshold: rule.threshold,
  };
}
