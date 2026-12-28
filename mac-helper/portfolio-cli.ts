import {homedir} from "node:os";
import {isAbsolute,join,resolve} from "node:path";
import {fileURLToPath} from "node:url";
import {importPositionsCsv,LocalPortfolioStore,PassphraseKeyProvider,setPosition,validatePosition} from "../packages/portfolio/src/index.ts";
import type {PortfolioSnapshot} from "../packages/portfolio/src/index.ts";

const empty=(at:Date):PortfolioSnapshot=>({schemaVersion:1,updatedAt:at.toISOString(),positions:[]});

export async function runPortfolioCommand(request:unknown,store:LocalPortfolioStore,at:Date):Promise<unknown> {
  if(!Number.isFinite(at.getTime())) throw new TypeError("Invalid command time");
  if(!request || typeof request!=="object" || Array.isArray(request)) throw new TypeError("Invalid command");
  const input=request as Record<string,unknown>;
  const {command}=input;
  const fields=Object.keys(input).sort().join(",");
  if(command==="list" && fields==="command") return await store.load() ?? empty(at);
  if(command==="set") {
    if(fields!=="command,position") throw new TypeError("Invalid position command");
    const position=validatePosition(input.position);
    const updated=setPosition(await store.load() ?? empty(at),position,at);
    await store.save(updated);
    return {saved:true,count:updated.positions.length};
  }
  if((command==="preview-csv" || command==="import-csv") && fields==="command,csv") {
    if(typeof input.csv!=="string") throw new TypeError("Invalid CSV input");
    const proposed=importPositionsCsv(input.csv,at);
    if(command==="preview-csv") return {...proposed,count:proposed.positions.length};
    await store.save(proposed);
    return {saved:true,count:proposed.positions.length};
  }
  if(command==="restore-backup" && fields==="command") {
    const restored=await store.restoreBackup();
    return {restored:true,count:restored.positions.length};
  }
  throw new TypeError("Unknown portfolio command");
}

async function readRequest():Promise<unknown> {
  const chunks:Buffer[]=[];
  let size=0;
  for await (const chunk of process.stdin) {
    const bytes=Buffer.isBuffer(chunk)?chunk:Buffer.from(chunk);
    size+=bytes.length;
    if(size>2_000_000) throw new RangeError("Command exceeds size limit");
    chunks.push(bytes);
  }
  return JSON.parse(Buffer.concat(chunks).toString("utf8"));
}

function localStore(passphrase:string):LocalPortfolioStore {
  if(process.platform!=="darwin") throw new Error("Mac-only portfolio");
  const directory=process.env.NSE_PORTFOLIO_DIR ?? join(homedir(),"Library","Application Support","NSE Research Workspace");
  if(!isAbsolute(directory)) throw new Error("Portfolio directory must be absolute");
  const path=join(directory,"holdings.enc");
  return new LocalPortfolioStore(path,new PassphraseKeyProvider(join(directory,"holdings.salt"),passphrase,path));
}

if(process.argv[1] && resolve(process.argv[1])===fileURLToPath(import.meta.url)) {
  try {
    if(process.argv.length!==2) throw new TypeError("Arguments forbidden");
    const input=await readRequest() as Record<string,unknown>;
    if(!input || typeof input!=="object" || Array.isArray(input) || typeof input.passphrase!=="string") throw new TypeError("Missing passphrase");
    const {passphrase,...request}=input;
    const result=await runPortfolioCommand(request,localStore(passphrase),new Date());
    process.stdout.write(JSON.stringify(result)+"\n");
  } catch {
    // Never emit holdings, raw CSV, paths, or Keychain diagnostics.
    process.stderr.write("Portfolio command failed\n");
    process.exitCode=1;
  }
}
