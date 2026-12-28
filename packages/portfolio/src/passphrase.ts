import {randomBytes, scryptSync} from "node:crypto";
import {mkdir, lstat, open, readFile} from "node:fs/promises";
import {dirname} from "node:path";
import type {PortfolioKeyProvider} from "./store.ts";

const context = Buffer.from("nse-portfolio-passphrase-v1:");

/** Free, local unlock. The passphrase never enters argv or cloud storage. */
export class PassphraseKeyProvider implements PortfolioKeyProvider {
  private readonly saltPath: string;
  private readonly passphrase: string;
  private readonly holdingsPath: string;
  constructor(saltPath: string, passphrase: string, holdingsPath: string) {
    if (passphrase.length < 12 || passphrase.length > 1024) throw new TypeError("Passphrase length must be 12–1024 characters");
    this.saltPath = saltPath;
    this.passphrase = passphrase;
    this.holdingsPath = holdingsPath;
  }

  async getKey(): Promise<Uint8Array> {
    const folder = dirname(this.saltPath);
    await mkdir(folder, {recursive: true, mode: 0o700});
    const directory = await lstat(folder);
    if (!directory.isDirectory() || directory.isSymbolicLink() || (directory.mode & 0o077) !== 0) {
      throw new Error("Portfolio directory must be private");
    }
    let salt: Buffer;
    try {
      const status = await lstat(this.saltPath);
      if (!status.isFile() || status.isSymbolicLink() || (status.mode & 0o077) !== 0 || status.size !== 32) {
        throw new Error("Invalid passphrase salt");
      }
      salt = await readFile(this.saltPath);
      if (salt.length !== 32) throw new Error("Invalid passphrase salt");
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== "ENOENT") throw error;
      // Existing Keychain-encrypted holdings must never be silently replaced.
      try { await lstat(this.holdingsPath); throw new Error("Existing holdings require their original key"); }
      catch (existing) { if ((existing as NodeJS.ErrnoException).code !== "ENOENT") throw existing; }
      salt = randomBytes(32);
      try {
        const handle = await open(this.saltPath, "wx", 0o600);
        try { await handle.writeFile(salt); await handle.sync(); } finally { await handle.close(); }
      } catch (create) {
        if ((create as NodeJS.ErrnoException).code !== "EEXIST") throw create;
        return this.getKey();
      }
    }
    const key = scryptSync(this.passphrase, Buffer.concat([context, salt]), 32,
      {N: 1 << 17, r: 8, p: 1, maxmem: 192 * 1024 * 1024});
    return key;
  }
}
