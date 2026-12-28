import test from "node:test";
import assert from "node:assert/strict";
import {createRightsRegistry} from "../../packages/rights/src/index.ts";
import {draftDigest,publishApprovedReport} from "../../packages/publication/src/index.ts";
import {draftReport,type DraftBundle,type DraftModel} from "../drafts.ts";

const now=new Date("2026-12-27T14:00:00.000Z");
const source={provider:"issuer-filings",scope:"fact"} as const;
const rights=createRightsRegistry([{source,termsUrl:"https://example.org/terms",
  reviewedAt:"2026-12-01T00:00:00.000Z",expiresAt:"2027-01-01T00:00:00.000Z",
  permits:{localInference:true,store:true}}]);
const bundle:DraftBundle={id:"draft-1",issuerId:"issuer-1",evidence:[{
  id:"cash",value:100,unit:"INR_crore",period:{kind:"fiscal-year",start:"2025-04-01",end:"2026-03-31"},
  sourceUrl:"https://example.org/filing",publishedAt:"2026-12-20T10:00:00Z",
  retrievedAt:"2026-12-21T10:00:00Z",asOf:"2026-03-31T00:00:00Z",
  quality:"verified",source,
}]};
const response=()=>JSON.stringify({
  explanation:[{evidenceId:"cash",text:"The filing reports cash generation."}],
  thesis:[{evidenceId:"cash",text:"Cash generation could support reinvestment."}],
  challenges:[{evidenceId:"cash",text:"Check whether this persists across periods."}],
});
const model=(output=response()):DraftModel=>({generate:async()=>output});

test("separates cited draft sections without auto approval or private fields",async()=>{
  let prompt="";
  const input={...bundle,holdings:[{symbol:"SECRET"}],evidence:[{...bundle.evidence[0]!,holdings:"SECRET"}]} as unknown as DraftBundle;
  const draft=await draftReport(input,rights,{generate:async(value)=>{prompt=value;return response();}},now);
  assert.equal(prompt.includes("SECRET"),false);
  assert.deepEqual(draft.items.map(item=>item.id),["explanation:0","thesis:0","challenges:0"]);
  assert.deepEqual(draft.items.map(item=>item.claimIds),[["direct:cash"],["direct:cash"],["direct:cash"]]);
  assert.match(draftDigest(draft),/^[a-f0-9]{64}$/);
  assert.throws(()=>publishApprovedReport(draft,undefined,{} as never,rights,now),/Missing local approval/);
});

test("fails closed for missing model, bad citations, invented numbers and unsupported deals",async()=>{
  await assert.rejects(draftReport(bundle,rights,{generate:async()=>{throw new Error("DATASHRINE unavailable");}},now),/unavailable/);
  for(const [value,reason] of [
    [response().replaceAll('"cash"','"missing"'),/Unknown model citation/],
    [response().replace("cash generation.","₹100 crore."),/Unsafe model assertion/],
    [response().replace("Cash generation could support reinvestment.","The company acquired a rival."),/Unsupported deal assertion/],
    [response().replace("Check whether this persists across periods.","Buy this stock."),/Unsafe model assertion/],
    [response().replace("Check whether this persists across periods.","My portfolio holds it."),/Unsafe model assertion/],
  ] as const) await assert.rejects(draftReport(bundle,rights,model(value),now),reason);
});

test("rejects unauthorized, stale, synthetic and private input before model invocation",async()=>{
  let invoked=false;
  const observing:DraftModel={generate:async()=>{invoked=true;return response();}};
  const denied=createRightsRegistry([]);
  await assert.rejects(draftReport(bundle,denied,observing,now),/rights denied/);
  for(const evidence of [
    {...bundle.evidence[0]!,quality:"stale" as const},
    {...bundle.evidence[0]!,quality:"synthetic" as const},
    {...bundle.evidence[0]!,source:{provider:"private-portfolio",scope:"fact" as const}},
  ]) await assert.rejects(draftReport({...bundle,evidence:[evidence]},rights,observing,now));
  assert.equal(invoked,false);
});

test("rejects malformed output and duplicate evidence",async()=>{
  await assert.rejects(draftReport(bundle,rights,model("```json\n{}\n```"),now),SyntaxError);
  await assert.rejects(draftReport({...bundle,evidence:[...bundle.evidence,...bundle.evidence]},rights,model(),now),/Duplicate evidence ID/);
  await assert.rejects(draftReport(bundle,rights,model(JSON.stringify({explanation:[],thesis:[],challenges:[]})),now),/section length/);
});
