import { createHash } from "node:crypto";
import { createReadStream } from "node:fs";
import { readFile, writeFile } from "node:fs/promises";
import { pathToFileURL } from "node:url";

export interface BuildProvenance {
  commitSha: string;
  artifactDigest: string;
}

export function parseBuildProvenance(value: unknown): BuildProvenance {
  if (typeof value !== "object" || value === null) throw new Error("Missing build provenance");
  const { commitSha, artifactDigest } = value as Partial<BuildProvenance>;
  if (typeof commitSha !== "string" || !/^[0-9a-f]{40}$/.test(commitSha)) {
    throw new Error("Invalid commit SHA");
  }
  if (typeof artifactDigest !== "string" || !/^[0-9a-f]{64}$/.test(artifactDigest)) {
    throw new Error("Invalid build digest");
  }
  return { commitSha, artifactDigest };
}

async function digestFile(path: string): Promise<string> {
  const hash = createHash("sha256");
  for await (const chunk of createReadStream(path)) hash.update(chunk);
  return hash.digest("hex");
}

async function main(args: string[]) {
  const [action, artifactPath, provenancePath, commitSha] = args;
  if (!artifactPath || !provenancePath || !commitSha) {
    throw new Error("Expected: record|verify ARTIFACT PROVENANCE COMMIT_SHA");
  }

  const actual = parseBuildProvenance({ commitSha, artifactDigest: await digestFile(artifactPath) });
  if (action === "record") {
    await writeFile(provenancePath, JSON.stringify(actual, null, 2) + "\n", { flag: "wx" });
  } else if (action === "verify") {
    const expected = parseBuildProvenance(JSON.parse(await readFile(provenancePath, "utf8")));
    if (actual.commitSha !== expected.commitSha || actual.artifactDigest !== expected.artifactDigest) {
      throw new Error("Build provenance differs from the integrated artifact");
    }
  } else {
    throw new Error("Unknown release candidate action");
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  await main(process.argv.slice(2)).catch((error: Error) => {
    console.error(error.message);
    process.exitCode = 1;
  });
}
