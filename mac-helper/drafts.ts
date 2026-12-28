import {indexEvidence, type Claim} from "../packages/domain/src/index.ts";
import {type RightsRegistry} from "../packages/rights/src/index.ts";
import {type ReportDraft, type SourcedEvidence} from "../packages/publication/src/index.ts";

export interface DraftBundle {
  readonly id:string;
  readonly issuerId:string;
  readonly evidence:readonly SourcedEvidence[];
}

export interface DraftModel {
  generate(prompt:string):Promise<string>;
}

const sections=["explanation","thesis","challenges"] as const;
type Section=(typeof sections)[number];
const researchSource={provider:"research",scope:"original-analysis"} as const;

function exactKeys(value:Record<string,unknown>,keys:readonly string[]):boolean {
  return Object.keys(value).sort().join("|") === [...keys].sort().join("|");
}

function safeEvidence(input:SourcedEvidence):SourcedEvidence {
  const period=input.period.kind==="instant"
    ? {kind:"instant" as const,date:input.period.date}
    : {kind:input.period.kind,start:input.period.start,end:input.period.end};
  return {
    id:input.id,value:input.value,unit:input.unit,period,
    sourceUrl:input.sourceUrl,publishedAt:input.publishedAt,
    retrievedAt:input.retrievedAt,asOf:input.asOf,quality:input.quality,
    source:{provider:input.source.provider,scope:input.source.scope},
  };
}

/** Builds a review-only draft. This function never signs or publishes. */
export async function draftReport(bundle:DraftBundle,rights:RightsRegistry,model:DraftModel,now:Date):Promise<ReportDraft> {
  if(!Number.isFinite(now.getTime())) throw new TypeError("Invalid draft clock");
  if(!/^[A-Za-z0-9][A-Za-z0-9._:-]{0,99}$/.test(bundle.id)
    || !/^[A-Za-z0-9][A-Za-z0-9._:-]{0,99}$/.test(bundle.issuerId)) throw new TypeError("Invalid draft identity");
  if(bundle.evidence.length<1 || bundle.evidence.length>24) throw new RangeError("Invalid evidence count");
  const evidence=bundle.evidence.map(safeEvidence);
  const indexed=indexEvidence(evidence);
  for(const item of evidence) {
    if(item.quality!=="verified" || Date.parse(item.retrievedAt)>now.getTime())
      throw new Error("Unverified or future evidence");
    if(!rights.allows(item.source,"localInference",now) || !rights.allows(item.source,"store",now))
      throw new Error("Local inference or storage rights denied");
    if(item.source.scope!=="fact" || /portfolio|holding|private/i.test(item.source.provider))
      throw new Error("Private or unsupported input source");
    if(typeof item.value==="string" && item.value.length>2000) throw new RangeError("Evidence text too long");
  }
  const prompt=JSON.stringify({task:"Draft three separate, cited research sections. No investment instructions or uncited facts.",
    format:{explanation:[{evidenceId:"id",text:"text"}],thesis:[{evidenceId:"id",text:"text"}],challenges:[{evidenceId:"id",text:"text"}]},
    issuerId:bundle.issuerId,evidence});
  if(Buffer.byteLength(prompt)>24_000) throw new RangeError("Inference input too large");
  const output=await model.generate(prompt);
  if(typeof output!=="string" || Buffer.byteLength(output)>16_000) throw new RangeError("Model output too large");
  const parsed:unknown=JSON.parse(output);
  if(!parsed || typeof parsed!=="object" || Array.isArray(parsed)
    || !exactKeys(parsed as Record<string,unknown>,sections)) throw new TypeError("Invalid model sections");
  const groups=parsed as Record<Section,unknown>;
  const claims:Claim<unknown>[]=evidence.map(item=>({id:`direct:${item.id}`,value:item.value,
    unit:item.unit,formula:"direct evidence",inputEvidenceIds:[item.id],period:item.period}));
  const items:ReportDraft["items"][number][]=[];
  for(const section of sections) {
    const group=groups[section];
    if(!Array.isArray(group) || group.length<1 || group.length>4) throw new TypeError("Invalid model section length");
    for(const [index,row] of group.entries()) {
      if(!row || typeof row!=="object" || Array.isArray(row)
        || !exactKeys(row as Record<string,unknown>,["evidenceId","text"])) throw new TypeError("Invalid model item");
      const {evidenceId,text}=row as Record<string,unknown>;
      if(typeof evidenceId!=="string" || !indexed.has(evidenceId)) throw new Error("Unknown model citation");
      if(typeof text!=="string" || !text.trim() || text.length>500
        || /[\p{N}₹$€£%]/u.test(text)
        || /\b(?:buy|sell|hold|target price|position size|my portfolio|my holdings|account balance)\b/i.test(text))
        throw new Error("Unsafe model assertion");
      const source=indexed.get(evidenceId)!;
      if(/\b(?:acquir\w*|merg\w*|takeover|deal)\b/i.test(text)
        && (typeof source.value!=="string" || !/\b(?:acquir\w*|merg\w*|takeover|deal)\b/i.test(source.value)))
        throw new Error("Unsupported deal assertion");
      items.push({id:`${section}:${index}`,source:researchSource,value:text.trim(),unit:"text",
        asOf:source.asOf,stale:false,claimIds:[`direct:${evidenceId}`],evidenceUrl:source.sourceUrl});
    }
  }
  return {id:bundle.id,issuerId:bundle.issuerId,createdAt:now.toISOString(),evidence,claims,items};
}
