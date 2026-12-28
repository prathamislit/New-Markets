import test from "node:test";
import assert from "node:assert/strict";
import {mkdtemp,readFile,rm} from "node:fs/promises";
import {tmpdir} from "node:os";
import {join} from "node:path";
import {randomBytes} from "node:crypto";
import {LocalPortfolioStore} from "../../packages/portfolio/src/index.ts";
import {runPortfolioCommand} from "../portfolio-cli.ts";

const at=new Date("2026-12-27T12:00:00.000Z");
const csv="issuerId,symbol,industry,quantity,averageCostInr\nissuer-b,BETA,Banks,2,101.25\n";

test("local CLI saves manual positions and previews CSV",async()=>{
  const directory=await mkdtemp(join(tmpdir(),"nse-cli-"));
  try {
    const key=randomBytes(32);
    const local=new LocalPortfolioStore(join(directory,"private","holdings.enc"),{getKey:async()=>key});
    assert.deepEqual(await runPortfolioCommand({command:"list"},local,at),{schemaVersion:1,updatedAt:at.toISOString(),positions:[]});
    const saved=await runPortfolioCommand({command:"set",position:{issuerId:"issuer-a",symbol:"ALPHA",industry:"Banks",quantity:3,averageCostInr:99.5}},local,at);
    assert.deepEqual(saved,{saved:true,count:1});
    const before=await runPortfolioCommand({command:"list"},local,at);
    assert.equal((before as {positions:{symbol:string}[]}).positions[0].symbol,"ALPHA");
    const preview=await runPortfolioCommand({command:"preview-csv",csv},local,at);
    assert.equal((preview as {positions:{symbol:string}[]}).positions[0].symbol,"BETA");
    assert.equal((preview as {count:number}).count,1);
    assert.deepEqual(await runPortfolioCommand({command:"list"},local,at),before);
    assert.deepEqual(await runPortfolioCommand({command:"import-csv",csv},local,at),{saved:true,count:1});
    assert.equal((await local.load())?.positions[0].symbol,"BETA");
    assert.equal((await readFile(local.path,"utf8")).includes("BETA"),false);
    assert.deepEqual(await runPortfolioCommand({command:"restore-backup"},local,at),{restored:true,count:1});
    assert.deepEqual(await local.load(),before);
  } finally {await rm(directory,{recursive:true,force:true});}
});

test("invalid imports and position numbers cannot replace encrypted state",async()=>{
  const directory=await mkdtemp(join(tmpdir(),"nse-cli-"));
  try {
    const local=new LocalPortfolioStore(join(directory,"private","holdings.enc"),{getKey:async()=>randomBytes(32)});
    await assert.rejects(runPortfolioCommand({command:"import-csv",csv:csv.replace("2,101.25","-2,101.25")},local,at),/invalid numbers/);
    assert.equal(await local.load(),null);
    await assert.rejects(runPortfolioCommand({command:"set",position:{issuerId:"a",symbol:"A",industry:"Banks",quantity:-1,averageCostInr:3}},local,at),/Invalid share quantity/);
    assert.equal(await local.load(),null);
  } finally {await rm(directory,{recursive:true,force:true});}
});
