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
  readonly kind: AlertKind;
  readonly observedAt: string;
  readonly session: string;
  readonly sourceUrl: string;
  readonly value: number;
  readonly threshold: number;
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
