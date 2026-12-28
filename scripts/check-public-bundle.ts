import { readdir, readFile } from "node:fs/promises";
import { join } from "node:path";

const forbidden = [
  "DELTABANK", "ESTUARY", "FOUNDRY", "LUMEN", "CERES", "SOLACE",
  "Synthetic snapshot", "SYNTHETIC · OFFLINE", "demo-deltabank",
  "PRIVATE_HOLDINGS_CANARY",
] as const;

/** Scan emitted Vite artifacts, including maps and assets. */
export async function checkPublicBundle(directory: string): Promise<number> {
  let files = 0;
  async function visit(path: string): Promise<void> {
    for (const entry of await readdir(path, { withFileTypes: true })) {
      const full = join(path, entry.name);
      if (entry.isDirectory()) { await visit(full); continue; }
      if (!entry.isFile()) throw new Error(`Unexpected build entry: ${entry.name}`);
      files++;
      const bytes = await readFile(full);
      // Exact UTF-8 markers catch fixture bundles and source maps. Binary files
      // cannot be treated as public data until separately reviewed.
      if (!/\.(?:html|js|css|json|map|txt|svg)$/.test(entry.name)) {
        throw new Error(`Unreviewed public build asset: ${entry.name}`);
      }
      const content = bytes.toString("utf8");
      const marker = forbidden.find((token) => content.includes(token));
      if (marker) throw new Error(`Restricted fixture marker in ${entry.name}: ${marker}`);
    }
  }
  await visit(directory);
  if (files < 2) throw new Error("Incomplete public build");
  return files;
}

if (process.argv[1]?.endsWith("check-public-bundle.ts")) {
  await checkPublicBundle(process.argv[2] ?? "apps/web/dist");
}
