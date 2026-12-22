import {createHash, sign, verify, type KeyLike} from "node:crypto";
import {indexEvidence, samePeriod, validateClaim, type Claim, type Evidence} from "../../domain/src/index.ts";
import {serializePublicResearch, type PublicResearchItem, type RightsRegistry, type SourceReference} from "../../rights/src/index.ts";

export interface SourcedEvidence extends Evidence<unknown> {
  readonly source: SourceReference;
}

export interface DraftItem extends PublicResearchItem {
  readonly id: string;
  readonly claimIds: readonly string[];
}

export interface ReportDraft {
  readonly id: string;
  readonly issuerId: string;
  readonly createdAt: string;
  readonly evidence: readonly SourcedEvidence[];
  readonly claims: readonly Claim<unknown>[];
  readonly items: readonly DraftItem[];
}

export interface LocalApproval {
  readonly reportId: string;
  readonly draftDigest: string;
  readonly approvedAt: string;
  readonly signature: string;
}

function canonical(value: unknown): string {
  if (value === null || typeof value === "string" || typeof value === "boolean") return JSON.stringify(value);
  if (typeof value === "number" && Number.isFinite(value)) return JSON.stringify(value);
  if (Array.isArray(value)) return `[${value.map(canonical).join(",")}]`;
  if (typeof value === "object" && value !== null) {
    const record = value as Record<string, unknown>;
    return `{${Object.keys(record).sort().map(key => {
      if (record[key] === undefined) throw new TypeError("Undefined draft field");
      return `${JSON.stringify(key)}:${canonical(record[key])}`;
    }).join(",")}}`;
  }
  throw new TypeError("Unsupported draft value");
}

export function draftDigest(draft: ReportDraft): string {
  return createHash("sha256").update(canonical(draft)).digest("hex");
}

function timestamp(value: string): number {
  const n = Date.parse(value);
  if (!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{3})?Z$/.test(value)
    || !Number.isFinite(n) || new Date(n).toISOString() !== value.replace(/(?<!\.\d{3})Z$/, ".000Z")) {
    throw new TypeError("Invalid timestamp");
  }
  return n;
}

function approvalMessage(reportId: string, digest: string, approvedAt: string): Buffer {
  return Buffer.from(canonical({reportId, draftDigest: digest, approvedAt}), "utf8");
}

// The caller must display the complete draft and collect a fresh Mac-local confirmation.
// Keep the private key on the Mac; the cloud receives only approval and public key.
export function signLocalApproval(draft: ReportDraft, approvedAt: string, humanConfirmed: boolean, privateKey: KeyLike): LocalApproval {
  if (humanConfirmed !== true) throw new Error("Local human approval required");
  timestamp(approvedAt);
  if (!draft.id.trim()) throw new TypeError("Missing report ID");
  const digest = draftDigest(draft);
  return {
    reportId: draft.id,
    draftDigest: digest,
    approvedAt,
    signature: sign(null, approvalMessage(draft.id, digest, approvedAt), privateKey).toString("base64"),
  };
}

export function publishApprovedReport(
  draft: ReportDraft,
  approval: LocalApproval | undefined,
  trustedPublicKey: KeyLike,
  rights: RightsRegistry,
  now: Date,
) {
  if (!approval) throw new Error("Missing local approval");
  const digest = draftDigest(draft);
  if (!draft.id.trim() || !draft.issuerId.trim() || approval.reportId !== draft.id || approval.draftDigest !== digest) {
    throw new Error("Approval does not match draft");
  }
  const created = timestamp(draft.createdAt);
  const approved = timestamp(approval.approvedAt);
  if (created > approved || approved > now.getTime()) throw new Error("Invalid approval order");
  if (!/^[A-Za-z0-9+/]+={0,2}$/.test(approval.signature)
    || !verify(null, approvalMessage(draft.id, digest, approval.approvedAt), trustedPublicKey, Buffer.from(approval.signature, "base64"))) {
    throw new Error("Invalid local approval signature");
  }

  const evidence = indexEvidence(draft.evidence);
  const claims = new Map<string, Claim<unknown>>();
  for (const claim of draft.claims) {
    validateClaim(claim, evidence);
    // Only direct observations are publishable until derived formulas have validators.
    if (claim.formula !== "direct evidence" || claim.inputEvidenceIds.length !== 1) {
      throw new Error("Unvalidated claim formula");
    }
    const observation = evidence.get(claim.inputEvidenceIds[0]!)!;
    if (claim.unit !== observation.unit || claim.value !== observation.value
      || (claim.period !== undefined && !samePeriod(claim.period, observation.period))) {
      throw new Error("Claim does not match evidence");
    }
    if (claims.has(claim.id)) throw new Error("Duplicate claim ID");
    claims.set(claim.id, claim);
  }
  if (!draft.items.length) throw new Error("Empty report");
  const itemIds = new Set<string>();
  const items: PublicResearchItem[] = [];
  for (const item of draft.items) {
    if (!item.id.trim() || itemIds.has(item.id)) throw new Error("Duplicate or missing item ID");
    itemIds.add(item.id);
    if (!item.claimIds.length || new Set(item.claimIds).size !== item.claimIds.length) throw new Error("Incomplete claim lineage");
    if (typeof item.value === "number") {
      if (item.claimIds.length !== 1 || item.value !== claims.get(item.claimIds[0]!)?.value
        || item.unit !== claims.get(item.claimIds[0]!)?.unit) throw new Error("Numeric item does not match claim");
    } else if (typeof item.value === "string") {
      // Freeform numerics can repeat restricted prices or invent unsupported figures.
      if (/[\p{N}₹$€£%]/u.test(item.value)) throw new Error("Unbound narrative numeric");
      if (item.unit !== "text") throw new Error("Narrative unit mismatch");
    } else {
      throw new Error("Unvalidated item value");
    }
    const sources: SourceReference[] = [];
    const evidenceIds = new Set<string>();
    for (const claimId of item.claimIds) {
      const claim = claims.get(claimId);
      if (!claim) throw new Error(`Missing claim: ${claimId}`);
      for (const id of claim.inputEvidenceIds) {
        const input = evidence.get(id)!;
        if (input.quality === "synthetic" || timestamp(input.retrievedAt) > approved) {
          throw new Error("Unapproved or synthetic evidence");
        }
        if (!rights.allows(input.source, "publicDerivative", now)) throw new Error("Denied input evidence");
        if (item.asOf !== input.asOf) throw new Error("Item as-of does not match evidence");
        evidenceIds.add(id);
        sources.push(input.source);
      }
    }
    if (!evidenceIds.size) throw new Error("Missing evidence inputs");
    const directEvidence = item.claimIds.length === 1
      ? evidence.get(claims.get(item.claimIds[0]!)!.inputEvidenceIds[0]!)
      : undefined;
    const evidenceUrl = directEvidence && directEvidence.source.provider === item.source.provider
      && directEvidence.source.scope === item.source.scope ? directEvidence.sourceUrl : item.evidenceUrl;
    items.push({source: item.source, value: item.value, unit: item.unit, asOf: item.asOf,
      stale: item.stale, inputs: sources, evidenceUrl});
  }
  const publicResearch = serializePublicResearch(items, rights, now);
  if (publicResearch.items.length !== items.length) throw new Error("Public rights or values denied");
  return {reportId: draft.id, issuerId: draft.issuerId, digest, approvedAt: approval.approvedAt,
    items: publicResearch.items};
}
