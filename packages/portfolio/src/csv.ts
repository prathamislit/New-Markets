import {validatePosition, validateSnapshot} from "./portfolio.ts";
import type {PortfolioSnapshot} from "./portfolio.ts";

const columns = ["issuerId", "symbol", "industry", "quantity", "averageCostInr"];

function parseRows(csv: string): string[][] {
  if (Buffer.byteLength(csv, "utf8") > 2_000_000) throw new RangeError("CSV exceeds size limit");
  const rows: string[][] = [];
  let row: string[] = [], cell = "", quoted = false, closed = false;
  for (let i=0;i<csv.length;i++) {
    const ch=csv[i];
    if (quoted) {
      if (ch==='"' && csv[i+1]==='"') {cell+='"';i++;}
      else if (ch==='"') {quoted=false;closed=true;}
      else cell+=ch;
    } else if (ch==='"' && cell==="" && !closed) quoted=true;
    else if (ch==="," || ch==="\n" || ch==="\r") {
      row.push(cell);cell="";closed=false;
      if (ch!==",") {
        if (ch==="\r" && csv[i+1]==="\n") i++;
        if (row.some(value=>value!=="")) rows.push(row);
        row=[];
      }
    } else {
      if (closed || ch==='"') throw new TypeError("Malformed CSV quoting");
      cell+=ch;
    }
  }
  if (quoted) throw new TypeError("Unclosed CSV quote");
  if (cell!=="" || row.length) {row.push(cell);rows.push(row);}
  return rows;
}

export function importPositionsCsv(csv: string, at: Date): PortfolioSnapshot {
  if (!Number.isFinite(at.getTime())) throw new TypeError("Invalid import time");
  const rows=parseRows(csv.replace(/^\uFEFF/, ""));
  if (!rows.length || rows[0].join("\u0000")!==columns.join("\u0000")) throw new TypeError("CSV header must match portfolio template");
  if (rows.length>10001) throw new RangeError("CSV exceeds position limit");
  const positions=rows.slice(1).map((row,index)=>{
    if (row.length!==columns.length) throw new TypeError(`CSV row ${index+2} has wrong column count`);
    if (!/^[1-9]\d*$/.test(row[3]) || !/^(?:0|[1-9]\d*)(?:\.\d{1,2})?$/.test(row[4])) throw new TypeError(`CSV row ${index+2} has invalid numbers`);
    return validatePosition({issuerId:row[0],symbol:row[1],industry:row[2],quantity:Number(row[3]),averageCostInr:Number(row[4])});
  });
  return validateSnapshot({schemaVersion:1,updatedAt:at.toISOString(),positions});
}

export const portfolioCsvHeader = columns.join(",");
