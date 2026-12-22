import {validateSnapshot} from "./portfolio.ts";
import type {PortfolioSnapshot} from "./portfolio.ts";

export interface Mark {
  issuerId: string;
  priceInr: number;
  observedAt: string;
}

export interface CatalogIssuer {issuerId:string;symbol:string;industry:string}

export type PortfolioRisk =
  | {status:"unavailable"; reason:"missing_price"|"invalid_price"|"stale_price"|"unverified_issuer"|"zero_value"; issuerId?:string}
  | {
    status:"available";
    totalValueInr:number;
    totalCostInr:number;
    unrealizedPnlInr:number;
    oldestObservation:string;
    holdings:readonly {issuerId:string; symbol:string; valueInr:number; weightPercent:number}[];
    industryWeights:readonly {industry:string; weightPercent:number}[];
    largestPositionPercent:number;
    topThreePercent:number;
    hhi:number;
  };

export function calculatePortfolioRisk(snapshot:PortfolioSnapshot,marks:readonly Mark[],catalog:readonly CatalogIssuer[],evaluatedAt:Date,maxAgeMs:number): PortfolioRisk {
  if(!Number.isFinite(evaluatedAt.getTime()) || !Number.isFinite(maxAgeMs) || maxAgeMs<=0) throw new TypeError("Invalid freshness policy");
  const positions=validateSnapshot(snapshot).positions;
  if (!positions.length) return {status:"unavailable",reason:"zero_value"};
  const trusted=new Map<string,CatalogIssuer>();
  for(const issuer of catalog){
    if(trusted.has(issuer.issuerId)) return {status:"unavailable",reason:"unverified_issuer",issuerId:issuer.issuerId};
    trusted.set(issuer.issuerId,issuer);
  }
  const quotes=new Map<string,Mark>();
  for(const mark of marks){
    if(quotes.has(mark.issuerId)) return {status:"unavailable",reason:"invalid_price",issuerId:mark.issuerId};
    quotes.set(mark.issuerId,mark);
  }
  const rows: {issuerId:string;symbol:string;industry:string;valueInr:number;costInr:number;observedAt:string}[]=[];
  for(const position of positions){
    const issuer=trusted.get(position.issuerId);
    if(!issuer || issuer.symbol!==position.symbol || issuer.industry!==position.industry) return {status:"unavailable",reason:"unverified_issuer",issuerId:position.issuerId};
    const mark=quotes.get(position.issuerId);
    if(!mark) return {status:"unavailable",reason:"missing_price",issuerId:position.issuerId};
    if(!Number.isFinite(mark.priceInr) || mark.priceInr<0 || !/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d\.\d{3}Z$/.test(mark.observedAt) || !Number.isFinite(Date.parse(mark.observedAt)) || new Date(mark.observedAt).toISOString()!==mark.observedAt){
      return {status:"unavailable",reason:"invalid_price",issuerId:position.issuerId};
    }
    const age=evaluatedAt.getTime()-Date.parse(mark.observedAt);
    if(age<0 || age>maxAgeMs) return {status:"unavailable",reason:"stale_price",issuerId:position.issuerId};
    rows.push({issuerId:position.issuerId,symbol:position.symbol,industry:position.industry,valueInr:position.quantity*mark.priceInr,costInr:position.quantity*position.averageCostInr,observedAt:mark.observedAt});
  }
  const totalValueInr=rows.reduce((sum,row)=>sum+row.valueInr,0);
  const totalCostInr=rows.reduce((sum,row)=>sum+row.costInr,0);
  if(!Number.isFinite(totalValueInr) || !Number.isFinite(totalCostInr) || totalValueInr<=0) return {status:"unavailable",reason:"zero_value"};
  const holdings=rows.map(row=>({issuerId:row.issuerId,symbol:row.symbol,valueInr:row.valueInr,weightPercent:100*row.valueInr/totalValueInr})).sort((a,b)=>b.weightPercent-a.weightPercent);
  const industries=new Map<string,number>();
  for(const row of rows) industries.set(row.industry,(industries.get(row.industry)||0)+row.valueInr);
  return {
    status:"available",totalValueInr,totalCostInr,unrealizedPnlInr:totalValueInr-totalCostInr,
    oldestObservation:rows.map(r=>r.observedAt).sort()[0],holdings,
    industryWeights:[...industries].map(([industry,value])=>({industry,weightPercent:100*value/totalValueInr})).sort((a,b)=>b.weightPercent-a.weightPercent),
    largestPositionPercent:holdings[0].weightPercent,
    topThreePercent:holdings.slice(0,3).reduce((sum,row)=>sum+row.weightPercent,0),
    hhi:holdings.reduce((sum,row)=>sum+(row.weightPercent/100)**2,0),
  };
}

export function crossedConcentrationThreshold(previous:PortfolioRisk,current:PortfolioRisk,thresholdPercent:number): boolean {
  if(!Number.isFinite(thresholdPercent) || thresholdPercent<=0 || thresholdPercent>100) throw new RangeError("Invalid concentration threshold");
  return previous.status==="available" && current.status==="available" && previous.largestPositionPercent<thresholdPercent && current.largestPositionPercent>=thresholdPercent;
}
