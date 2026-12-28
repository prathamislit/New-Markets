import test from "node:test";
import assert from "node:assert/strict";
import {mkdtemp,readFile,rm,stat,writeFile} from "node:fs/promises";
import {tmpdir} from "node:os";
import {join} from "node:path";
import {createRightsRegistry} from "../../packages/rights/src/index.ts";
import {LocalReviewQueue} from "../review-queue.ts";

const at=new Date("2026-12-27T14:00:00.000Z");
const source={provider:"filings",scope:"fact"} as const;
const rights=createRightsRegistry([{source,termsUrl:"https://example.org/terms",
  reviewedAt:"2026-12-01T00:00:00.000Z",expiresAt:"2027-01-01T00:00:00.000Z",
  permits:{localInference:true,store:true}}]);
const bundle={id:"draft-1",issuerId:"issuer-1",evidence:[{
  id:"cash",value:100,unit:"INR_crore" as const,
  period:{kind:"fiscal-year" as const,start:"2025-04-01",end:"2026-03-31"},
  sourceUrl:"https://example.org/filing",publishedAt:"2026-12-20T10:00:00Z",
  retrievedAt:"2026-12-21T10:00:00Z",asOf:"2026-03-31T00:00:00Z",quality:"verified" as const,source,
}]};
const response=JSON.stringify({explanation:[{evidenceId:"cash",text:"Filing reports cash generation."}],
  thesis:[{evidenceId:"cash",text:"This could support reinvestment."}],
  challenges:[{evidenceId:"cash",text:"Persistence needs checking."}]});

test("review queue survives reopen without approval or automatic retry",async()=>{
  const root=await mkdtemp(join(tmpdir(),"nse-review-"));
  try {
    const directory=join(root,"private");
    const queue=new LocalReviewQueue(directory);
    const record=await queue.run(bundle,rights,{generate:async()=>response},at);
    assert.equal(record.state,"review");
    const reopened=new LocalReviewQueue(directory);
    assert.deepEqual(await reopened.load(bundle.id),record);
    assert.equal((await stat(directory)).mode&0o777,0o700);
    assert.equal((await stat(join(directory,"draft-1.json"))).mode&0o777,0o600);
    assert.equal((await readFile(join(directory,"draft-1.json"),"utf8")).includes('"approved"'),false);
    await assert.rejects(reopened.run(bundle,rights,{generate:async()=>response},at),/already queued/);
    await writeFile(join(directory,"draft-1.json"),JSON.stringify({...record,digest:"0".repeat(64)}));
    await assert.rejects(reopened.load(bundle.id),/Tampered/);
  } finally {await rm(root,{recursive:true,force:true});}
});

test("model outage leaves a blocked record without content or approval",async()=>{
  const root=await mkdtemp(join(tmpdir(),"nse-review-"));
  try {
    const queue=new LocalReviewQueue(join(root,"private"));
    await assert.rejects(queue.run(bundle,rights,{generate:async()=>{throw new Error("drive removed");}},at),/drive removed/);
    assert.deepEqual(await new LocalReviewQueue(join(root,"private")).load(bundle.id),
      {version:1,id:bundle.id,state:"blocked",reason:"model_or_validation_failed"});
    await assert.rejects(queue.run(bundle,rights,{generate:async()=>response},at),/already queued/);
  } finally {await rm(root,{recursive:true,force:true});}
});
