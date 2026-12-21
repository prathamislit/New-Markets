import {mkdir, open, readFile, rename, rm, lstat} from "node:fs/promises";
import {dirname, basename, join} from "node:path";
import {randomUUID,randomBytes,createCipheriv,createDecipheriv} from "node:crypto";
import {validateSnapshot} from "./portfolio.ts";
import type {PortfolioSnapshot} from "./portfolio.ts";

/** A future Mac adapter obtains this key from Keychain after unlock. */
export interface PortfolioKeyProvider {
  getKey(): Promise<Uint8Array | null>;
}

interface Envelope {version:1;nonce:string;tag:string;ciphertext:string}

function keyBytes(key:Uint8Array|null):Buffer {
  if(key===null) throw new Error("Portfolio key is locked");
  if(key.byteLength!==32) throw new TypeError("Portfolio key must be 256 bits");
  return Buffer.from(key);
}

function encrypt(snapshot:PortfolioSnapshot,key:Buffer):Envelope {
  const nonce=randomBytes(12);
  const cipher=createCipheriv("aes-256-gcm",key,nonce);
  cipher.setAAD(Buffer.from("nse-portfolio-v1"));
  const ciphertext=Buffer.concat([cipher.update(JSON.stringify(snapshot),"utf8"),cipher.final()]);
  return {version:1,nonce:nonce.toString("base64"),tag:cipher.getAuthTag().toString("base64"),ciphertext:ciphertext.toString("base64")};
}

function decrypt(value:unknown,key:Buffer):PortfolioSnapshot {
  if(!value || typeof value!=="object") throw new TypeError("Invalid encrypted portfolio");
  const envelope=value as Record<string,unknown>;
  if(envelope.version!==1 || !["nonce","tag","ciphertext"].every(field=>typeof envelope[field]==="string")) throw new TypeError("Invalid encrypted portfolio");
  const nonce=Buffer.from(envelope.nonce as string,"base64"),tag=Buffer.from(envelope.tag as string,"base64"),ciphertext=Buffer.from(envelope.ciphertext as string,"base64");
  if(nonce.length!==12 || tag.length!==16 || ciphertext.length>2_000_000) throw new TypeError("Invalid encrypted portfolio envelope");
  const decipher=createDecipheriv("aes-256-gcm",key,nonce);
  decipher.setAAD(Buffer.from("nse-portfolio-v1"));
  decipher.setAuthTag(tag);
  return validateSnapshot(JSON.parse(Buffer.concat([decipher.update(ciphertext),decipher.final()]).toString("utf8")));
}

/** The caller chooses a local Mac path and supplies an unlocked key. */
export class LocalPortfolioStore {
  readonly path: string;
  readonly keys: PortfolioKeyProvider;
  constructor(path: string, keys:PortfolioKeyProvider) {this.path=path;this.keys=keys;}

  async load(): Promise<PortfolioSnapshot | null> {
    const key=keyBytes(await this.keys.getKey());
    let status;
    try {status=await lstat(this.path);} catch (error) {
      if ((error as NodeJS.ErrnoException).code==="ENOENT") return null;
      throw error;
    }
    if (!status.isFile() || status.isSymbolicLink()) throw new TypeError("Portfolio path must be a regular file");
    if ((status.mode & 0o077)!==0) throw new Error("Portfolio file permissions are too broad");
    const content=await readFile(this.path,"utf8");
    if (Buffer.byteLength(content)>2_000_000) throw new RangeError("Portfolio file exceeds size limit");
    return decrypt(JSON.parse(content),key);
  }

  async save(snapshot: PortfolioSnapshot): Promise<void> {
    const verified=validateSnapshot(snapshot);
    const key=keyBytes(await this.keys.getKey());
    const directory=dirname(this.path);
    await mkdir(directory,{recursive:true,mode:0o700});
    const temp=join(directory,`.${basename(this.path)}.${randomUUID()}.tmp`);
    let handle;
    try {
      handle=await open(temp,"wx",0o600);
      await handle.writeFile(JSON.stringify(encrypt(verified,key)));
      await handle.sync();
      await handle.close();handle=undefined;
      await rename(temp,this.path);
      const parent=await open(directory,"r");
      try {await parent.sync();} finally {await parent.close();}
    } finally {
      if (handle) await handle.close();
      await rm(temp,{force:true});
    }
  }
}
