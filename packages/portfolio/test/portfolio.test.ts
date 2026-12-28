import test from "node:test";
import assert from "node:assert/strict";
import {mkdtemp, readFile, stat, rm, chmod, symlink, writeFile} from "node:fs/promises";
import {tmpdir} from "node:os";
import {join} from "node:path";
import {randomBytes} from "node:crypto";
import {importPositionsCsv,portfolioCsvHeader,LocalPortfolioStore,setPosition,calculatePortfolioRisk,crossedConcentrationThreshold} from "../src/index.ts";

const at=new Date("2026-12-20T15:00:00.000Z");
const csv=`${portfolioCsvHeader}\nissuer-one,ALPHA,Banks,10,100.25\nissuer-two,BETA,"Information, Technology",20,50.00\n`;
const secret=randomBytes(32);
const keys={getKey:async()=>secret};
const catalog=[{issuerId:"issuer-one",symbol:"ALPHA",industry:"Banks"},{issuerId:"issuer-two",symbol:"BETA",industry:"Information, Technology"}];
const evaluatedAt=new Date("2026-12-21T09:05:00.000Z");

test("manual entry replaces stable issuer identity without mutating history",()=>{
  const original=importPositionsCsv(csv,at);
  const next=setPosition(original,{issuerId:"issuer-one",symbol:"ALPHA2",industry:"Banks",quantity:15,averageCostInr:101.5},new Date("2026-12-21T15:00:00.000Z"));
  assert.equal(original.positions[0].quantity,10);
  assert.equal(next.positions.length,2);
  assert.equal(next.positions[1].symbol,"ALPHA2");
});

test("CSV import is all-or-nothing and rejects ambiguity or formulas",()=>{
  const imported=importPositionsCsv(csv,at);
  assert.equal(imported.positions[1].industry,"Information, Technology");
  assert.throws(()=>importPositionsCsv(csv+"issuer-one,ALPHA,Banks,1,1\n",at),/Duplicate/);
  assert.throws(()=>importPositionsCsv(csv.replace("ALPHA","=SUM(1)"),at),/symbol/);
  assert.throws(()=>importPositionsCsv(csv.replace("10,100.25","-10,100.25"),at),/numbers/);
  assert.throws(()=>importPositionsCsv(csv.replace("100.25","NaN"),at),/numbers/);
  assert.throws(()=>importPositionsCsv(csv.replace('"Information, Technology"','"Information, Technology'),at),/Unclosed/);
  assert.throws(()=>importPositionsCsv(csv.replace("quantity,averageCostInr","averageCostInr,quantity"),at),/header/);
});

test("local store roundtrips privately with atomic replacement",async()=>{
  const dir=await mkdtemp(join(tmpdir(),"nse-portfolio-"));
  try {
    const path=join(dir,"private","positions.json");
    const store=new LocalPortfolioStore(path,keys);
    assert.equal(await store.load(),null);
    const snapshot=importPositionsCsv(csv,at);
    await store.save(snapshot);
    assert.deepEqual(await store.load(),snapshot);
    assert.equal((await stat(path)).mode & 0o777,0o600);
    assert.equal((await stat(join(dir,"private"))).mode & 0o777,0o700);
    await store.save(setPosition(snapshot,{...snapshot.positions[0],quantity:11},at));
    assert.equal((await store.load())?.positions[1].quantity,11);
    assert.deepEqual(await new LocalPortfolioStore(path+".backup",keys).load(),snapshot);
    assert.equal((await readFile(path,"utf8")).includes("issuer-one"),false);
    await assert.rejects(new LocalPortfolioStore(path,{getKey:async()=>randomBytes(32)}).load());
    await writeFile(path,"tampered");
    await assert.rejects(store.load());
    assert.deepEqual(await store.restoreBackup(),snapshot);
    assert.deepEqual(await store.load(),snapshot);
  } finally {await rm(dir,{recursive:true,force:true});}
});

test("local store refuses broadly readable files and symlink redirects",async()=>{
  const dir=await mkdtemp(join(tmpdir(),"nse-portfolio-"));
  try {
    const path=join(dir,"positions.json");
    const store=new LocalPortfolioStore(path,keys);
    await store.save(importPositionsCsv(csv,at));
    await chmod(path,0o644);
    await assert.rejects(store.load(),/permissions/);
    await rm(path);
    await symlink(join(dir,"missing.json"),path);
    await assert.rejects(store.load(),/regular file/);
  } finally {await rm(dir,{recursive:true,force:true});}
});

test("locked key rejects reads and writes",async()=>{
  const dir=await mkdtemp(join(tmpdir(),"nse-portfolio-"));
  try {
    const store=new LocalPortfolioStore(join(dir,"positions.json"),{getKey:async()=>null});
    await assert.rejects(store.load(),/locked/);
    await assert.rejects(store.save(importPositionsCsv(csv,at)),/locked/);
  } finally {await rm(dir,{recursive:true,force:true});}
});

test("risk refuses partial prices and detects concentration crossing",()=>{
  const snapshot=importPositionsCsv(csv,at);
  const observedAt="2026-12-21T09:00:00.000Z";
  const quoteOne={issuerId:"issuer-one",priceInr:100,observedAt};
  const quoteTwo={issuerId:"issuer-two",priceInr:50,observedAt};
  const evaluate=(marks:typeof quoteOne[])=>calculatePortfolioRisk(snapshot,marks,catalog,evaluatedAt,15*60*1000);
  assert.deepEqual(evaluate([quoteOne]),{status:"unavailable",reason:"missing_price",issuerId:"issuer-two"});
  assert.deepEqual(evaluate([{...quoteOne,observedAt:"2026-12-20T09:00:00.000Z"},quoteTwo]),{status:"unavailable",reason:"stale_price",issuerId:"issuer-one"});
  assert.deepEqual(evaluate([{...quoteOne,observedAt:"2026-12-21T09:06:00.000Z"},quoteTwo]),{status:"unavailable",reason:"stale_price",issuerId:"issuer-one"});
  assert.deepEqual(calculatePortfolioRisk(snapshot,[quoteOne,quoteTwo],catalog.slice(1),evaluatedAt,15*60*1000),{status:"unavailable",reason:"unverified_issuer",issuerId:"issuer-one"});
  const previous=evaluate([quoteOne,quoteTwo]);
  const current=evaluate([{...quoteOne,priceInr:300},quoteTwo]);
  assert.equal(previous.status,"available");
  assert.equal(current.status,"available");
  if(previous.status==="available" && current.status==="available") {
    assert.equal(previous.largestPositionPercent,50);
    assert.equal(current.largestPositionPercent,75);
    assert.equal(current.totalValueInr,4000);
    assert.equal(current.industryWeights[0].industry,"Banks");
    assert.equal(crossedConcentrationThreshold(previous,current,70),true);
    assert.equal(crossedConcentrationThreshold(current,current,70),false);
  }
});
