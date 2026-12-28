export const asOf = "23 Nov 2026 · 15:30 IST";
const rows: [string, string, string, string, number, number, number][] = [
  ["DELTABANK","Delta Bank","Finance","Banks",321,2.41,8],
  ["ESTUARY","Estuary Bank","Finance","Banks",109,-1.3,5],
  ["FOUNDRY","Foundry Credit","Finance","Lending",946,0.32,4],
  ["BASIN","Basin Capital","Finance","Lending",475,1.12,3],
  ["LUMEN","Lumen Logic","Technology","Software",823,-2.14,7],
  ["BINARY","Binary Labs","Technology","Software",621,1.62,6],
  ["ARRAY","Array Systems","Technology","Hardware",1281,-0.66,4],
  ["PULSE","Pulse Devices","Technology","Hardware",662,-1.41,3],
  ["CERES","Ceres Foods","Consumer","Staples",215,0.84,6],
  ["MEADOW","Meadow Grains","Consumer","Staples",312,1.44,5],
  ["CANOPY","Canopy Stores","Consumer","Retail",457,-1.01,4],
  ["WOVEN","Woven Retail","Consumer","Retail",894,0.04,3],
  ["SOLACE","Solace Power","Energy","Utilities",688,2.73,7],
  ["TIDAL","Tidal Power","Energy","Utilities",432,0.92,5],
  ["STRATA","Strata Fuels","Energy","Refining",521,-0.11,4],
  ["ATOLL","Atoll Fuels","Energy","Refining",199,-1.43,3],
];
export const companies = rows.map(([symbol,name,sector,industry,price,change,volume]) =>
  ({id:"demo-"+symbol.toLowerCase(),symbol,name,sector,industry,price,change,volume}));
export type Company = typeof companies[number];
export type SelectCompany = (company: Company) => void;
export const pct = (n: number) => (n>0?"+":"")+n.toFixed(2)+"%";
