import assert from "node:assert/strict";
import test from "node:test";
import { createRightsRegistry, serializePublicResearch } from "../src/index.ts";
import type { ProviderRights, PublicResearchItem } from "../src/index.ts";

const now = new Date("2026-12-20T12:00:00.000Z");
const older = new Date("2026-12-01T00:00:00.000Z");
const metadata = { unit: "text", asOf: "2026-12-19T00:00:00Z", stale: false } as const;
const termsUrl = "https://example.com/terms";
const publicSourceUrl = "https://example.com/market";
const quote = { provider: "exchange", scope: "quote" } as const;
const weights = { provider: "exchange", scope: "index-weight" } as const;
const constituents = { provider: "exchange", scope: "index-constituents" } as const;
const news = { provider: "publisher", scope: "news-excerpt" } as const;
const chart = { provider: "research", scope: "derived-chart" } as const;
const analysis = { provider: "research", scope: "original-analysis" } as const;

function rights(source: ProviderRights["source"], permits: ProviderRights["permits"] = {}): ProviderRights {
  return {
    source,
    termsUrl,
    publicSourceUrl,
    reviewedAt: "2026-12-10T00:00:00.000Z",
    expiresAt: "2027-01-01T00:00:00.000Z",
    permits,
  };
}

test("permission is explicit for each use, provider, and scope", () => {
  const registry = createRightsRegistry([rights(quote, {
    collect: true,
    localInference: true,
    store: false,
    alert: "unknown",
  })]);

  assert.equal(registry.allows(quote, "collect", now), true);
  assert.equal(registry.allows(quote, "localInference", now), true);
  for (const use of ["store", "alert", "publicDisplay", "excerpt"] as const) {
    assert.equal(registry.allows(quote, use, now), false);
  }
  assert.equal(registry.allows(weights, "collect", now), false);
  assert.equal(registry.allows({ ...quote, provider: "unknown" }, "collect", now), false);
  assert.equal(registry.allows(quote, "collect", older), false);
  assert.equal(registry.allows(quote, "collect", new Date("2027-01-01T00:00:00Z")), false);
  assert.equal(registry.allows(quote, "collect", new Date(NaN)), false);
});

test("registry rejects duplicate entries and invalid review metadata", () => {
  assert.throws(() => createRightsRegistry([rights(quote), rights(quote)]), /Duplicate/);
  assert.throws(() => createRightsRegistry([{ ...rights(quote), termsUrl: "javascript:foo" }]), /URL/);
  assert.throws(() => createRightsRegistry([{ ...rights(quote), expiresAt: "2026-12-01T00:00:00Z" }]), /expiry/);
  assert.throws(() => createRightsRegistry([{ ...rights(quote), reviewedAt: "2026-02-30T00:00:00Z" }]), /timestamp/);
});

test("public JSON omits denied quotes, weights, and constituents and retains links for published items", () => {
  const registry = createRightsRegistry([
    rights(quote, { collect: true, publicDisplay: false }),
    rights(weights),
    rights(constituents, { publicDisplay: "unknown" }),
    { ...rights(analysis, { publicDisplay: true }), publicSourceUrl: "https://example.com/research" },
  ]);
  const blockedRows = [
    { ...metadata, source: quote, value: 2275.74, internalUrl: "https://example.com/token" },
    { ...metadata, source: weights, value: 11.23 },
    { ...metadata, source: constituents, value: ["PRIVATE-SYMBOL"] },
  ] as const;

  const report = serializePublicResearch([
    ...blockedRows,
    { ...metadata, source: analysis, value: "Earnings season begins next week." },
  ], registry, now);

  assert.deepEqual(JSON.parse(JSON.stringify(report)), {
    items: [{ ...metadata, provider: analysis.provider, scope: "original-analysis", value: "Earnings season begins next week.", sourceUrl: "https://example.com/research" }],
  });
});

test("public excerpts require both excerpt and public display permission", () => {
  const items = [{ ...metadata, source: news, value: "Example publisher excerpt" }] as const;
  for (const permits of [{ excerpt: true }, { publicDisplay: true }] as const) {
    const registry = createRightsRegistry([rights(news, permits)]);
    assert.deepEqual(serializePublicResearch(items, registry, now).items, []);
  }
  const registry = createRightsRegistry([rights(news, { excerpt: true, publicDisplay: true })]);
  assert.deepEqual(serializePublicResearch(items, registry, now).items, [
    { ...metadata, provider: news.provider, sourceUrl: publicSourceUrl, scope: "news-excerpt", value: "Example publisher excerpt" },
  ]);
});

test("derived output requires a complete set of permitted input references", () => {
  const registry = createRightsRegistry([
    rights(chart, { publicDisplay: true }),
    rights(quote, { publicDerivative: true }),
    rights(weights, { publicDisplay: true }),
  ]);
  const item = { ...metadata, source: chart, value: [{ x: "2026-12-19", y: 20 }] } as const;
  assert.deepEqual(serializePublicResearch([
    { ...item, inputs: [] },
    { ...item, inputs: [quote, weights] },
  ], registry, now).items, []);
  assert.deepEqual(serializePublicResearch([
    { ...item, inputs: [quote] },
  ], registry, now).items, [{ ...metadata, provider: chart.provider, sourceUrl: publicSourceUrl, scope: "derived-chart", value: item.value }]);
});

test("serializer strips metadata from allowed items and chart points", () => {
  const registry = createRightsRegistry([
    rights(chart, { publicDisplay: true }),
    rights(quote, { publicDerivative: true }),
  ]);
  const point = { x: "2026-12-19", y: 20, rawQuote: 2019.57 };
  const item: PublicResearchItem = { ...metadata, source: chart, value: [point], inputs: [quote] };
  assert.deepEqual(serializePublicResearch([item], registry, now).items, [
    { ...metadata, provider: chart.provider, sourceUrl: publicSourceUrl, scope: "derived-chart", value: [{ x: "2026-12-19", y: 20 }] },
  ]);
});

test("each published quote retains its own provider and evidence metadata", () => {
  const other = { ...quote, provider: "second" };
  const denied = { ...quote, provider: "denied" };
  const otherUrl = "https://example.com/second";
  const registry = createRightsRegistry([
    rights(quote, { publicDisplay: true }),
    { ...rights(other, { publicDisplay: true }), publicSourceUrl: otherUrl },
    { ...rights(denied), publicSourceUrl: "https://example.com/denied" },
  ]);
  const evidence = { unit: "INR", asOf: "2026-12-20T10:00:00Z", stale: false };
  const oldEvidence = { unit: "INR_per_share", asOf: "2026-12-18T10:00:00Z", stale: true };

  assert.deepEqual(serializePublicResearch([
    { ...evidence, source: quote, value: 2200 },
    { ...oldEvidence, source: other, value: 2100 },
    { ...evidence, source: denied, value: 1555 },
  ], registry, now), {
    items: [
      { ...evidence, provider: quote.provider, scope: "quote", value: 2200, sourceUrl: publicSourceUrl },
      { ...oldEvidence, provider: other.provider, scope: "quote", value: 2100, sourceUrl: otherUrl },
    ],
  });
});

test("invalid evidence times and missing curated links block publication", () => {
  const registry = createRightsRegistry([
    rights(quote, { publicDisplay: true }),
    { ...rights(news, { publicDisplay: true, excerpt: true }), publicSourceUrl: undefined },
  ]);

  assert.deepEqual(serializePublicResearch([
    { ...metadata, asOf: "invalid", source: quote, value: 100 },
    { ...metadata, asOf: "2026-12-20T13:00:00Z", source: quote, value: 100 },
    { ...metadata, source: news, value: "missing link" },
  ], registry, now), { items: [] });
});

test("each item links to its own evidence within the reviewed provider origin", () => {
  const registry = createRightsRegistry([rights(quote, { publicDisplay: true })]);
  const sourceUrl = "https://example.com/filings/issuer-123?document=annual";
  const items = [
    { ...metadata, source: quote, value: 100, evidenceUrl: sourceUrl },
    { ...metadata, source: quote, value: 101, evidenceUrl: "https://other.example/filing" },
    { ...metadata, source: quote, value: 102, evidenceUrl: "https://example.com@other.example/filing" },
  ];
  assert.deepEqual(serializePublicResearch(items, registry, now).items, [
    { ...metadata, provider: "exchange", scope: "quote", value: 100, sourceUrl },
  ]);
});

test("rights expiry and revocation invalidate the next projection", () => {
  const item = { ...metadata, source: quote, value: 100 };
  const granted = createRightsRegistry([rights(quote, { publicDisplay: true })]);
  assert.equal(serializePublicResearch([item], granted, now).items.length, 1);
  assert.deepEqual(serializePublicResearch([item], granted, new Date("2027-01-01T00:00:00Z")).items, []);
  const revoked = createRightsRegistry([rights(quote, { publicDisplay: false })]);
  assert.deepEqual(serializePublicResearch([item], revoked, now).items, []);
});
