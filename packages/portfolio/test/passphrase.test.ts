import assert from "node:assert/strict";
import test from "node:test";
import {mkdtemp, readFile, rm, stat, symlink} from "node:fs/promises";
import {tmpdir} from "node:os";
import {join} from "node:path";
import {PassphraseKeyProvider} from "../src/passphrase.ts";
import {LocalPortfolioStore} from "../src/store.ts";

test("passphrase unlocks encrypted holdings across process lifetimes", async () => {
  const root = await mkdtemp(join(tmpdir(), "nse-passphrase-"));
  try {
    const path = join(root, "private", "holdings.enc"), salt = join(root, "private", "holdings.salt");
    const store = new LocalPortfolioStore(path, new PassphraseKeyProvider(salt, "long private passphrase", path));
    const snapshot = {schemaVersion: 1 as const, updatedAt: "2026-12-28T00:00:00.000Z", positions: []};
    await store.save(snapshot);
    assert.deepEqual(await new LocalPortfolioStore(path,
      new PassphraseKeyProvider(salt, "long private passphrase", path)).load(), snapshot);
    await assert.rejects(new LocalPortfolioStore(path,
      new PassphraseKeyProvider(salt, "another long passphrase", path)).load());
    assert.equal((await readFile(path, "utf8")).includes("passphrase"), false);
    assert.equal((await stat(salt)).mode & 0o077, 0);
  } finally {await rm(root, {recursive: true, force: true});}
});

test("existing holdings and linked salts cannot be overwritten", async () => {
  const root = await mkdtemp(join(tmpdir(), "nse-passphrase-"));
  try {
    const path = join(root, "holdings.enc"), salt = join(root, "holdings.salt");
    const {writeFile} = await import("node:fs/promises");
    await writeFile(path, "existing", {mode: 0o600});
    await assert.rejects(new PassphraseKeyProvider(salt, "long private passphrase", path).getKey(), /original key/);
    await symlink(path, salt);
    await assert.rejects(new PassphraseKeyProvider(salt, "long private passphrase", path).getKey(), /salt/);
    assert.equal(await readFile(path, "utf8"), "existing");
  } finally {await rm(root, {recursive: true, force: true});}
});
