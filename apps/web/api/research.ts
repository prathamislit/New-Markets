import { createHash, createPublicKey, verify } from "node:crypto";
// Keep this function self-contained. Vercel's single-file TS function output
// does not include sibling TS imports unless a separate bundling step exists.
const approvedReports: readonly unknown[] = [];

interface ResearchItem {
  scope: "original-analysis";
  value: string;
  asOf: string;
  sourceUrl: string;
  stale: boolean;
}

interface ApprovedArtifact {
  schemaVersion: 1;
  reportId: string;
  issuerId: string;
  approvedAt: string;
  dataDate: string;
  items: ResearchItem[];
  payloadDigest: string;
  signature: string;
}

const headers = { "Cache-Control": "no-store", "Content-Type": "application/json; charset=utf-8" };
const idPattern = /^[A-Za-z0-9_-]{1,100}$/;

function isoTime(value: unknown): value is string {
  if (typeof value !== "string" || !/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d(?:\.\d{3})?Z$/.test(value)) return false;
  const parsed = Date.parse(value);
  return Number.isFinite(parsed) && new Date(parsed).toISOString() === value.replace(/(?<!\.\d{3})Z$/, ".000Z");
}

function validUrl(value: unknown): value is string {
  if (typeof value !== "string" || value.length > 2_000) return false;
  try {
    const url = new URL(value);
    return url.protocol === "https:" && !url.username && !url.password;
  } catch { return false; }
}

/** Fixed field order makes the signed bytes independent of object key order. */
export function releasePayload(value: ApprovedArtifact): string {
  return JSON.stringify({ schemaVersion: value.schemaVersion, reportId: value.reportId,
    issuerId: value.issuerId, approvedAt: value.approvedAt, dataDate: value.dataDate,
    items: value.items.map(item => ({ scope: item.scope, value: item.value,
      asOf: item.asOf, sourceUrl: item.sourceUrl, stale: item.stale })) });
}

export function verifyApprovedArtifact(input: unknown, trustedPublicKey: string, now: Date): ApprovedArtifact | undefined {
  if (!input || typeof input !== "object" || Array.isArray(input)) return undefined;
  const value = input as ApprovedArtifact;
  if (value.schemaVersion !== 1 || !idPattern.test(value.reportId) || !idPattern.test(value.issuerId) ||
    !isoTime(value.approvedAt) || Date.parse(value.approvedAt) > now.getTime() ||
    typeof value.dataDate !== "string" || !/^\d{4}-\d\d-\d\d$/.test(value.dataDate) ||
    !Number.isFinite(Date.parse(value.dataDate + "T00:00:00Z")) ||
    new Date(value.dataDate + "T00:00:00Z").toISOString().slice(0, 10) !== value.dataDate ||
    !Array.isArray(value.items) || value.items.length === 0 || value.items.length > 30 ||
    typeof value.payloadDigest !== "string" || !/^[a-f0-9]{64}$/.test(value.payloadDigest) ||
    typeof value.signature !== "string" || !/^[A-Za-z0-9+/]+={0,2}$/.test(value.signature)) return undefined;

  for (const item of value.items) {
    if (!item || item.scope !== "original-analysis" || typeof item.value !== "string" ||
      !item.value.trim() || item.value.length > 5_000 || /[\p{N}₹$€£%]/u.test(item.value) ||
      !isoTime(item.asOf) || Date.parse(item.asOf) > Date.parse(value.approvedAt) ||
      !validUrl(item.sourceUrl) || typeof item.stale !== "boolean") return undefined;
  }
  let payload: string;
  try { payload = releasePayload(value); } catch { return undefined; }
  if (Buffer.byteLength(payload) > 64_000) return undefined;
  const digest = createHash("sha256").update(payload).digest("hex");
  if (digest !== value.payloadDigest) return undefined;
  try {
    const signature = Buffer.from(value.signature, "base64");
    if (signature.length !== 64 || !verify(null, Buffer.from(digest, "hex"), createPublicKey(trustedPublicKey), signature)) {
      return undefined;
    }
  } catch { return undefined; }
  return value;
}

export function handleResearchRequest(
  request: Request,
  env: Record<string, string | undefined>,
  artifacts: readonly unknown[] = approvedReports,
  now: Date = new Date(),
): Response {
  const url = new URL(request.url);
  if (request.method !== "GET" || url.pathname !== "/api/research") {
    return Response.json({ status: "not_found" }, { status: 404, headers });
  }
  const issuerId = url.searchParams.get("issuerId");
  if (!issuerId || !idPattern.test(issuerId) || url.searchParams.getAll("issuerId").length !== 1) {
    return Response.json({ status: "invalid_issuer" }, { status: 400, headers });
  }
  if (!artifacts.length || !env.TRUSTED_APPROVAL_PUBLIC_KEY) {
    return Response.json({ status: "unavailable", reason: "no_verified_report" }, { status: 503, headers });
  }
  const matches = artifacts.filter(item => typeof item === "object" && item !== null &&
    (item as { issuerId?: unknown }).issuerId === issuerId);
  if (!matches.length) return Response.json({ status: "unavailable", reason: "no_verified_report" }, { status: 503, headers });
  if (matches.length !== 1) return Response.json({ status: "unavailable", reason: "conflicting_reports" }, { status: 503, headers });
  const verified = verifyApprovedArtifact(matches[0], env.TRUSTED_APPROVAL_PUBLIC_KEY, now);
  if (!verified || verified.issuerId !== issuerId) {
    return Response.json({ status: "unavailable", reason: "verification_failed" }, { status: 503, headers });
  }
  return Response.json({ status: "approved", reportId: verified.reportId, issuerId: verified.issuerId,
    approvedAt: verified.approvedAt, dataDate: verified.dataDate, items: verified.items.map(item => ({
      scope: item.scope, value: item.value, asOf: item.asOf, sourceUrl: item.sourceUrl, stale: item.stale,
    })) }, { status: 200, headers });
}

export default { fetch(request: Request) { return handleResearchRequest(request, process.env); } };
