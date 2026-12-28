import { createHash, generateKeyPairSync, sign } from "node:crypto";
import { describe, expect, it } from "vitest";
import { handleResearchRequest, releasePayload, verifyApprovedArtifact } from "../api/research.ts";

const keys = generateKeyPairSync("ed25519");
const publicKey = keys.publicKey.export({ type: "spki", format: "pem" }).toString();
const now = new Date("2026-12-21T12:00:00.000Z");

function artifact() {
  const value = {
    schemaVersion: 1 as const, reportId: "research-1", issuerId: "issuer-1",
    approvedAt: "2026-12-21T10:00:00.000Z", dataDate: "2026-12-20",
    items: [{ scope: "original-analysis" as const, value: "The filing supports this business description.",
      asOf: "2026-12-20T09:00:00.000Z", sourceUrl: "https://company.example/filing", stale: false }],
    payloadDigest: "", signature: "",
  };
  value.payloadDigest = createHash("sha256").update(releasePayload(value)).digest("hex");
  value.signature = sign(null, Buffer.from(value.payloadDigest, "hex"), keys.privateKey).toString("base64");
  return value;
}

const request = (issuerId = "issuer-1") => new Request(`https://app.example/api/research?issuerId=${issuerId}`);

describe("approved research route", () => {
  it("stays unavailable without artifacts and never performs network calls", async () => {
    const original = globalThis.fetch;
    globalThis.fetch = (() => { throw new Error("unexpected network call"); }) as typeof fetch;
    try {
      const result = handleResearchRequest(request(), {}, [], now);
      expect(result.status).toBe(503);
      expect(result.headers.get("Cache-Control")).toBe("no-store");
      expect(await result.json()).toEqual({ status: "unavailable", reason: "no_verified_report" });
    } finally { globalThis.fetch = original; }
  });

  it("rejects malformed issuer IDs, methods, and duplicate parameters", () => {
    expect(handleResearchRequest(request("..%2Fprivate"), {}, [], now).status).toBe(400);
    expect(handleResearchRequest(new Request("https://app.example/api/research?issuerId=a&issuerId=b"), {}, [], now).status).toBe(400);
    expect(handleResearchRequest(new Request("https://app.example/api/research", { method: "POST" }), {}, [], now).status).toBe(404);
  });

  it("serves only signed, bounded original analysis", async () => {
    const approved = artifact();
    expect(verifyApprovedArtifact(approved, publicKey, now)).toBeDefined();
    const result = handleResearchRequest(request(), { TRUSTED_APPROVAL_PUBLIC_KEY: publicKey }, [approved], now);
    expect(result.status).toBe(200);
    expect(result.headers.get("Cache-Control")).toBe("no-store");
    const body = await result.json();
    expect(body.items[0].sourceUrl).toBe("https://company.example/filing");
    expect(JSON.stringify(body)).not.toMatch(/signature|payloadDigest|holdings|privateKey/);
  });

  it("fails closed on tampering, synthetic, numeric, foreign, and conflicting artifacts", () => {
    const approved = artifact();
    const variants = [
      { ...approved, items: [{ ...approved.items[0], value: "Changed" }] },
      { ...approved, items: [{ ...approved.items[0], scope: "quote" }] },
      { ...approved, items: [{ ...approved.items[0], value: "Private holding is 100 shares." }] },
      { ...approved, items: [{ ...approved.items[0], sourceUrl: "http://company.example/filing" }] },
      { ...approved, signature: "AAAA" },
    ];
    for (const value of variants) {
      expect(handleResearchRequest(request(), { TRUSTED_APPROVAL_PUBLIC_KEY: publicKey }, [value], now).status).toBe(503);
    }
    expect(handleResearchRequest(request(), { TRUSTED_APPROVAL_PUBLIC_KEY: publicKey }, [approved, approved], now).status).toBe(503);
    expect(handleResearchRequest(request(), {}, [approved], now).status).toBe(503);
  });
});
