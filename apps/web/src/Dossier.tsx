import React from "react";
import {type Company} from "./fixture";
import {EvidencePopover} from "./EvidencePopover";

const headings = [
  "Revenue, profit, cash flow, and debt",
  "Price action and technical signals",
  "News, filings, and acquisitions",
  "Business model and competitive position",
  "Valuation and peer comparison",
  "Risks, scenarios, and thesis tests",
];
const gaps = [
  "Missing financial statements. Insufficient industry coverage for sector shares.",
  "Insufficient history for technical signals.",
  "No verified filings or news feed.",
  "Issuer disclosures unavailable.",
  "Missing share count and peer financials.",
  "No reviewed scenarios.",
];
export function Dossier({company:c,back}:{company:Company;back:()=>void}){
  return <>
    <button onClick={back}>← Workspace</button>
    <h1 tabIndex={-1}>{c.name} / {c.symbol}</h1><p>{c.sector} · {c.industry}</p>
    {headings.map((title,i)=><article key={title}>
      <h2>{title}</h2>
      <div className="columns">
        <section><small>Facts and charts</small>
          {i===1 && <EvidencePopover company={c}/>}
          <p>{gaps[i]}</p>
        </section>
        <section><small>Cited AI explanation</small><p>No approved analysis.</p></section>
        <section><small>Thesis, counterarguments and disconfirming evidence</small>
          {["Days to weeks","Months to one year","Multiyear"].map(h=><div key={h}>{h} · Unavailable</div>)}
        </section>
      </div>
    </article>)}
  </>
}
