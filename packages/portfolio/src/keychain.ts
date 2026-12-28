import {execFile} from "node:child_process";
import {promisify} from "node:util";
import {isAbsolute} from "node:path";
import type {PortfolioKeyProvider} from "./store.ts";

const runFile=promisify(execFile);

export function decodeKeychainResponse(stdout:string): Uint8Array {
  const encoded=stdout.trim();
  if (!/^[A-Za-z0-9+/]{43}=$/.test(encoded)) throw new Error("Invalid Keychain response");
  const key=Buffer.from(encoded,"base64");
  if (key.length!==32 || key.toString("base64")!==encoded) throw new Error("Invalid Keychain key");
  return key;
}

/** Only the local Mac process invokes this helper. Never use it in hosted routes. */
export class MacKeychainProvider implements PortfolioKeyProvider {
  private readonly executable: string;
  constructor(executable: string) {
    if (!isAbsolute(executable)) throw new TypeError("Keychain helper path must be absolute");
    this.executable=executable;
  }

  async getKey(): Promise<Uint8Array | null> {
    if (process.platform!=="darwin") throw new Error("Mac Keychain requires macOS");
    const {stdout}=await runFile(this.executable,["get-or-create"],{
      timeout:5000,maxBuffer:1024,encoding:"utf8",windowsHide:true
    });
    return decodeKeychainResponse(stdout);
  }
}
