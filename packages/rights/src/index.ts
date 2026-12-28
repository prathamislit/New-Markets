const scopes = [
  "quote",
  "index-weight",
  "index-constituents",
  "news-excerpt",
  "derived-chart",
  "fact",
  "original-analysis",
] as const;

const uses = [
  "personalQuery",
  "collect",
  "store",
  "localInference",
  "alert",
  "publicDisplay",
  "excerpt",
  "publicDerivative",
] as const;

export type RightsScope = (typeof scopes)[number];
export type RightsUse = (typeof uses)[number];
export type Permission = boolean | "unknown";

export interface SourceReference {
  readonly provider: string;
  readonly scope: RightsScope;
}

export interface ProviderRights {
  readonly source: SourceReference;
  readonly termsUrl: string;
  readonly publicSourceUrl?: string;
  readonly reviewedAt: string;
  readonly expiresAt: string | null;
  readonly permits: Readonly<Partial<Record<RightsUse, Permission>>>;
}

export interface RightsRegistry {
  allows(source: SourceReference, use: RightsUse, now: Date): boolean;
  publicSourceLink(source: SourceReference, evidenceUrl?: string): string | undefined;
}

function sourceKey(source: SourceReference): string {
  return JSON.stringify([source.provider, source.scope]);
}

function parseTimestamp(value: string): number {
  const pattern = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(\.\d{3})?Z$/;
  const timestamp = Date.parse(value);
  if (!pattern.test(value) || !Number.isFinite(timestamp)) throw new TypeError("Invalid rights timestamp");
  const canonical = value.length === 20 ? value.replace("Z", ".000Z") : value;
  if (new Date(timestamp).toISOString() !== canonical) throw new TypeError("Invalid rights timestamp");
  return timestamp;
}

function publicHttpsUrl(value: string): string {
  const url = new URL(value);
  if (url.protocol !== "https:" || url.username || url.password) throw new TypeError("Invalid rights URL");
  return url.href;
}

export function createRightsRegistry(entries: readonly ProviderRights[]): RightsRegistry {
  const records = new Map<string, {
    reviewedAt: number;
    expiresAt: number;
    publicSourceUrl?: string;
    grantedUses: ReadonlySet<RightsUse>;
  }>();

  for (const entry of entries) {
    if (!entry.source.provider.trim() || !scopes.includes(entry.source.scope)) {
      throw new TypeError("Invalid rights source");
    }
    const key = sourceKey(entry.source);
    if (records.has(key)) throw new Error("Duplicate provider and scope in rights registry");

    publicHttpsUrl(entry.termsUrl);
    const reviewedAt = parseTimestamp(entry.reviewedAt);
    const expiresAt = entry.expiresAt === null ? Infinity : parseTimestamp(entry.expiresAt);
    if (expiresAt <= reviewedAt) throw new RangeError("Rights expiry must follow review");

    records.set(key, {
      reviewedAt,
      expiresAt,
      publicSourceUrl: entry.publicSourceUrl === undefined ? undefined : publicHttpsUrl(entry.publicSourceUrl),
      grantedUses: new Set(uses.filter((use) => Object.hasOwn(entry.permits, use) && entry.permits[use] === true)),
    });
  }

  return {
    allows(source, use, now) {
      const record = records.get(sourceKey(source));
      const time = now.getTime();
      return record !== undefined
        && time >= record.reviewedAt
        && time < record.expiresAt
        && record.grantedUses.has(use);
    },
    publicSourceLink(source, evidenceUrl) {
      const curated = records.get(sourceKey(source))?.publicSourceUrl;
      if (curated === undefined || evidenceUrl === undefined) return curated;
      try {
        const candidate = publicHttpsUrl(evidenceUrl);
        return new URL(candidate).origin === new URL(curated).origin ? candidate : undefined;
      } catch {
        return undefined;
      }
    },
  };
}

interface ChartPoint {
  readonly x: string;
  readonly y: number;
}

type PublicValue = string | number | boolean | readonly string[] | readonly ChartPoint[];

export interface PublicResearchItem {
  readonly source: SourceReference;
  readonly value: PublicValue;
  readonly inputs?: readonly SourceReference[];
  readonly evidenceUrl?: string;
  readonly unit: string;
  readonly asOf: string;
  readonly stale: boolean;
}

export interface PublicResearch {
  readonly items: readonly {
    readonly provider: string;
    readonly scope: RightsScope;
    readonly value: PublicValue;
    readonly unit: string;
    readonly asOf: string;
    readonly stale: boolean;
    readonly sourceUrl: string;
  }[];
}

const isFiniteNumber = (value: unknown): value is number =>
  typeof value === "number" && Number.isFinite(value);

function isChartPoint(value: unknown): value is ChartPoint {
  if (typeof value !== "object" || value === null || !("x" in value) || !("y" in value)) return false;
  return typeof value.x === "string" && isFiniteNumber(value.y);
}

function projectValue(scope: RightsScope, value: PublicValue): PublicValue | undefined {
  switch (scope) {
    case "quote":
    case "index-weight":
      return isFiniteNumber(value) ? value : undefined;
    case "index-constituents":
      return Array.isArray(value) && value.every((symbol) => typeof symbol === "string")
        ? [...value]
        : undefined;
    case "derived-chart":
      return Array.isArray(value) && value.every(isChartPoint)
        ? value.map(({ x, y }) => ({ x, y }))
        : undefined;
    case "news-excerpt":
    case "original-analysis":
      return typeof value === "string" ? value : undefined;
    case "fact":
      return typeof value === "string" || typeof value === "boolean" || isFiniteNumber(value)
        ? value
        : undefined;
  }
}

export function serializePublicResearch(
  items: readonly PublicResearchItem[],
  registry: RightsRegistry,
  now: Date,
): PublicResearch {
  const published: PublicResearch["items"][number][] = [];

  for (const { source, value, inputs = [], evidenceUrl, unit, asOf, stale } of items) {
    if (!registry.allows(source, "publicDisplay", now)) continue;
    if (source.scope === "news-excerpt" && !registry.allows(source, "excerpt", now)) continue;
    if (source.scope === "derived-chart" && inputs.length === 0) continue;
    if (!inputs.every((input) => registry.allows(input, "publicDerivative", now))) continue;

    const projected = projectValue(source.scope, value);
    const sourceUrl = registry.publicSourceLink(source, evidenceUrl);
    if (projected === undefined || sourceUrl === undefined) continue;
    if (typeof unit !== "string" || !unit.trim() || typeof stale !== "boolean") continue;
    try {
      if (parseTimestamp(asOf) > now.getTime()) continue;
    } catch {
      continue;
    }
    published.push({ provider: source.provider, scope: source.scope, value: projected, unit, asOf, stale, sourceUrl });
  }

  return { items: published };
}
