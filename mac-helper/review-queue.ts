import {randomUUID} from "node:crypto";
import {lstat,mkdir,open,readFile,rename,rm} from "node:fs/promises";
import {isAbsolute,join} from "node:path";
import {draftDigest,type ReportDraft} from "../packages/publication/src/index.ts";
import {type RightsRegistry} from "../packages/rights/src/index.ts";
import {draftReport,type DraftBundle,type DraftModel} from "./drafts.ts";

export type ReviewRecord =
  | {version:1;id:string;state:"pending"|"blocked";reason?:"model_or_validation_failed"}
  | {version:1;id:string;state:"review";digest:string;draft:ReportDraft};

export class LocalReviewQueue {
  private readonly directory:string;
  constructor(directory:string) {
    if(!isAbsolute(directory)) throw new TypeError("Review directory must be absolute");
    this.directory=directory;
  }

  private file(id:string):string {
    if(!/^[A-Za-z0-9][A-Za-z0-9._:-]{0,99}$/.test(id)) throw new TypeError("Invalid draft ID");
    return join(this.directory,`${id}.json`);
  }

  private async prepare():Promise<void> {
    await mkdir(this.directory,{recursive:true,mode:0o700});
    const info=await lstat(this.directory);
    if(!info.isDirectory() || info.isSymbolicLink() || (info.mode&0o077)!==0)
      throw new Error("Review directory must be private");
  }

  private async write(record:ReviewRecord):Promise<void> {
    await this.prepare();
    const temporary=join(this.directory,`.${randomUUID()}.tmp`);
    let handle;
    try {
      handle=await open(temporary,"wx",0o600);
      await handle.writeFile(JSON.stringify(record));
      await handle.sync();
      await handle.close();handle=undefined;
      await rename(temporary,this.file(record.id));
      const parent=await open(this.directory,"r");
      try {await parent.sync();} finally {await parent.close();}
    } finally {
      if(handle) await handle.close();
      await rm(temporary,{force:true});
    }
  }

  private async reserve(id:string):Promise<void> {
    await this.prepare();
    const handle=await open(this.file(id),"wx",0o600);
    try {
      await handle.writeFile(JSON.stringify({version:1,id,state:"pending"}));
      await handle.sync();
    } finally {await handle.close();}
    const parent=await open(this.directory,"r");
    try {await parent.sync();} finally {await parent.close();}
  }

  async load(id:string):Promise<ReviewRecord|null> {
    const path=this.file(id);
    let info;
    try {info=await lstat(path);} catch(error) {
      if((error as NodeJS.ErrnoException).code==="ENOENT") return null;
      throw error;
    }
    if(!info.isFile() || info.isSymbolicLink() || (info.mode&0o077)!==0 || info.size>256_000)
      throw new Error("Unsafe review record");
    const value:unknown=JSON.parse(await readFile(path,"utf8"));
    if(!value || typeof value!=="object" || Array.isArray(value)) throw new Error("Invalid review record");
    const record=value as ReviewRecord;
    if(record.version!==1 || record.id!==id || !["pending","blocked","review"].includes(record.state))
      throw new Error("Invalid review record");
    if(record.state==="review" && (typeof record.digest!=="string" || record.digest!==draftDigest(record.draft)))
      throw new Error("Tampered review draft");
    return record;
  }

  /** An interrupted job remains pending. No restart ever creates approval. */
  async run(bundle:DraftBundle,rights:RightsRegistry,model:DraftModel,now:Date):Promise<ReviewRecord> {
    const id=bundle.id;
    this.file(id);
    try {await this.reserve(id);} catch(error) {
      if((error as NodeJS.ErrnoException).code==="EEXIST") throw new Error("Draft already queued; manual reset required");
      throw error;
    }
    try {
      const draft=await draftReport(bundle,rights,model,now);
      const record:ReviewRecord={version:1,id,state:"review",digest:draftDigest(draft),draft};
      await this.write(record);
      return record;
    } catch(error) {
      await this.write({version:1,id,state:"blocked",reason:"model_or_validation_failed"});
      throw error;
    }
  }
}
