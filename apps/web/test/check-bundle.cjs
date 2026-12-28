// Optional offline smoke check. This does not run React or replace Vite.
const esbuild = require("esbuild");
const assert = require("node:assert/strict");
for (const [entry, dev] of [
  ["src/main.tsx", true],
  ["src/main.tsx", false],
  ["test/navigation.test.tsx", true],
]) {
  const result = esbuild.buildSync({
    entryPoints: [entry],
    bundle: true,
    packages: "external",
    write: false,
    outdir: "virtual",
    format: "esm",
    define: { "import.meta.env.DEV": String(dev) },
  });
  const source = result.outputFiles.map(f => f.text).join("\n");
  for (const token of ["DELTABANK", "Delta Bank", "Synthetic snapshot"]) {
    assert.equal(source.includes(token), dev, token);
  }
  console.log(entry, dev ? "development" : "production", "passed");
}
