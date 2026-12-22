import React, {useState} from "react";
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
const horizons = ["Days to weeks", "Months to one year", "Multiyear"] as const;
export function Dossier({company:c,back}:{company:Company;back:()=>void}){
  const [horizon, setHorizon] = useState(0);
  return <>
    <button onClick={back}>← Workspace</button>
    <h1 tabIndex={-1}>{c.name} / {c.symbol}</h1><p>{c.sector} · {c.industry}</p>
    <div className="horizon-tabs" role="tablist" aria-label="Research horizon">
      {horizons.map((label,i)=><button key={label} id={`horizon-${i}`} role="tab"
        aria-selected={horizon===i} aria-controls="horizon-panel" tabIndex={horizon===i?0:-1}
        onClick={()=>setHorizon(i)} onKeyDown={event=>{
          if(event.key!=="ArrowLeft" && event.key!=="ArrowRight") return;
          event.preventDefault();
          const next=(i+(event.key==="ArrowRight"?1:-1)+horizons.length)%horizons.length;
          setHorizon(next);
          document.getElementById(`horizon-${next}`)?.focus();
        }}>{label}</button>)}
    </div>
    <div id="horizon-panel" role="tabpanel" aria-labelledby={`horizon-${horizon}`}>
    <p className="stamp">{horizons[horizon]} · Synthetic research preview · No approved report</p>
    {headings.map((title,i)=><article key={title}>
      <h2>{title}</h2>
      <div className="columns">
        <section><small>Facts and charts</small>
          {i===1 && <EvidencePopover company={c}/>}
          <p>{gaps[i]}</p><p>Verified source: Unavailable</p>
        </section>
        <section><small>Cited AI explanation</small><p>No approved explanation.</p></section>
        <section><small>Thesis, counterarguments and disconfirming evidence</small>
          <p>{horizons[horizon]} · Unavailable. No reviewed scenarios or thesis tests.</p>
        </section>
      </div>
    </article>)}
    </div>
  </>
}
