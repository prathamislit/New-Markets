import { readFile } from "node:fs/promises";
import { pathToFileURL } from "node:url";
import { parseBuildProvenance } from "./release-candidate.ts";
import type { BuildProvenance } from "./release-candidate.ts";
import { heartbeatBaseline, httpsUrl, verifyHeartbeat } from "./verify-heartbeat.ts";

interface ReleaseManifest extends BuildProvenance {
  deploymentId: string;
  schemaVersion: number;
  dataDate: string;
}

const MAX_DATA_AGE_DAYS = 7;
const DAY_MS = 86_400_000;

function isoDay(value: unknown): string {
  if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value)) {
    throw new Error("Invalid source data date");
  }
  const date = new Date(value + "T00:00:00Z");
  if (!Number.isFinite(+date) || date.toISOString().slice(0, 10) !== value) {
    throw new Error("Invalid source data date");
  }
  return value;
}

export function parseReleaseManifest(value: unknown): ReleaseManifest {
  const build = parseBuildProvenance(value);
  const { deploymentId, schemaVersion, dataDate } = value as Partial<ReleaseManifest>;
  if (typeof deploymentId !== "string" || !/^[a-zA-Z0-9_-]{1,100}$/.test(deploymentId)) {
    throw new Error("Invalid deployment ID");
  }
  if (typeof schemaVersion !== "number" || !Number.isSafeInteger(schemaVersion) || schemaVersion < 1) {
    throw new Error("Invalid schema version");
  }
  return { ...build, deploymentId, schemaVersion, dataDate: isoDay(dataDate) };
}

async function fetchJson(request: typeof fetch, url: URL): Promise<unknown> {
  const response = await request(url, {
    headers: { "Cache-Control": "no-cache" },
    redirect: "error",
    signal: AbortSignal.timeout(10_000),
  });
  if (!response.ok) throw new Error(`Deployment check failed (HTTP ${response.status})`);
  return response.json().catch(() => {
    throw new Error("Deployment endpoint returned invalid JSON");
  });
}

function verifyCompany(value: unknown, issuerId: string, dataDate: string) {
  const company = value as { issuerId?: string; evidence?: unknown };
  if (company?.issuerId !== issuerId || !Array.isArray(company.evidence) || !company.evidence.length) {
    throw new Error("Company route returned the wrong issuer or lacks evidence");
  }

  let latestDate = "";
  for (const entry of company.evidence) {
    const asOf = entry?.asOf;
    const timestamp = /^\d{4}-\d{2}-\d{2}T(?:[01]\d|2[0-3]):[0-5]\d:[0-5]\d(?:\.\d{1,3})?(?:Z|[+-]\d{2}:\d{2})$/;
    if (typeof asOf !== "string" || !timestamp.test(asOf) || !Number.isFinite(Date.parse(asOf))) {
      throw new Error("Company evidence lacks a valid timestamp and offset");
    }
    isoDay(asOf.slice(0, 10));
    const date = new Date(asOf).toISOString().slice(0, 10);
    if (date > dataDate) throw new Error("Company evidence exceeded the verified data date");
    latestDate = date > latestDate ? date : latestDate;
    if (typeof entry.sourceUrl !== "string") throw new Error("Company evidence lacks a source URL");
    httpsUrl(entry.sourceUrl);
  }
  if (latestDate !== dataDate) throw new Error("Company evidence does not match the verified data date");
}

export async function verifyDeployment(
  expected: ReleaseManifest,
  baseUrl: string,
  issuerId: string,
  now: Date,
  request: typeof fetch = fetch,
) {
  if (!/^[a-zA-Z0-9_-]{1,100}$/.test(issuerId)) throw new Error("Invalid verification issuer");
  const origin = httpsUrl(baseUrl).origin;
  const manifest = parseReleaseManifest(await fetchJson(request, new URL("/api/release-manifest", origin)));
  for (const field of Object.keys(expected) as (keyof ReleaseManifest)[]) {
    if (manifest[field] !== expected[field]) throw new Error(`Deployment mismatch: ${field}`);
  }

  const today = Date.parse(now.toISOString().slice(0, 10) + "T00:00:00Z");
  const dataAge = (today - Date.parse(manifest.dataDate + "T00:00:00Z")) / DAY_MS;
  if (dataAge < 0 || dataAge > MAX_DATA_AGE_DAYS) {
    throw new Error("Deployed data date is in the future or older than seven days");
  }

  const company = await fetchJson(request, new URL(`/api/company/${issuerId}`, origin));
  verifyCompany(company, issuerId, manifest.dataDate);
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  try {
    const build = parseBuildProvenance(JSON.parse(await readFile(process.argv[2], "utf8")));
    const expected = parseReleaseManifest({
      ...build,
      deploymentId: process.env.EXPECTED_DEPLOYMENT_ID,
      schemaVersion: Number(process.env.EXPECTED_SCHEMA_VERSION),
      dataDate: process.env.EXPECTED_DATA_DATE,
    });
    console.log("Build provenance recorded.");
    await verifyDeployment(expected, process.env.DEPLOYED_SITE_URL ?? "", process.env.VERIFY_ISSUER ?? "", new Date());
    console.log("Deployed provenance and representative evidence match.");
    await verifyHeartbeat(process.env.HEARTBEAT_URL ?? "", process.env.HEARTBEAT_TOKEN ?? "", fetch, heartbeatBaseline(process.env));
    console.log("Collection heartbeat is healthy.");
  } catch (error) {
    console.error(error instanceof Error ? error.message : "Deployment verification failed");
    process.exitCode = 1;
  }
}
