import assert from "node:assert/strict";
import { mkdtemp, mkdir, writeFile, rm } from "node:fs/promises";
import { join } from "node:path";
import { tmpdir } from "node:os";
import test from "node:test";
import { checkPublicBundle } from "./check-public-bundle.ts";

test("scans emitted chunks and maps, rejecting fixture or private data", async () => {
  const dir = await mkdtemp(join(tmpdir(), "nse-bundle-"));
  try {
    await mkdir(join(dir, "assets"));
    await writeFile(join(dir, "index.html"), "<main>Research unavailable</main>");
    await writeFile(join(dir, "assets", "app.js"), "console.log('safe')");
    assert.equal(await checkPublicBundle(dir), 2);
    await writeFile(join(dir, "assets", "app.js.map"), '{"sourcesContent":["DELTABANK"]}');
    await assert.rejects(checkPublicBundle(dir), /Restricted fixture marker/);
    await rm(join(dir, "assets", "app.js.map"));
    await writeFile(join(dir, "assets", "private.json"), '{"holdings":"PRIVATE_HOLDINGS_CANARY"}');
    await assert.rejects(checkPublicBundle(dir), /Restricted fixture marker/);
  } finally { await rm(dir, { recursive: true, force: true }); }
});
