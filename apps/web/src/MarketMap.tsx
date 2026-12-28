import React, {useState} from "react";
import {companies, pct, type SelectCompany} from "./fixture";

import {breadth, legendClass} from "./market";

export function MarketMap({select}:{select:SelectCompany}) {
  const [sector, filter] = useState("All");
  const [equal, resize] = useState(false);
  const [volume, recolor] = useState(false);
  const rows = companies.filter(c=>sector==="All" || c.sector===sector);
  const {up, down, unchanged} = breadth(rows);
  return <>
    <div className="toolbar">
      <h1>Market map</h1>
      <label>Sector<select value={sector} onChange={e=>filter(e.target.value)}>
        {["All",...new Set(companies.map(c=>c.sector))].map(s=><option key={s}>{s}</option>)}
      </select></label>
      <label>Size<select onChange={e=>resize(e.target.value==="Equal")}><option>Volume</option><option>Equal</option></select></label>
      <label>Color<select onChange={e=>recolor(e.target.value==="Volume")}><option>Day change</option><option>Volume</option></select></label>
    </div>
    <div className="summary"><span>{rows.length} symbols · <em>↑ {up}</em> / <strong>↓ {down}</strong> / {unchanged} unchanged</span>
      <span>{volume?"Volume · million shares":"Day change · %"} {Array.from({length:5},(_,i)=>
        <i key={i} className={(volume?"vol":"day")+i}>{(volume?["<4","4+","5+","6+","≥7"]:["≤−2","≤−1","±<1","≥1","≥2"])[i]}</i>)}</span>
    </div>
    <div className="map">{[...new Set(rows.map(c=>c.sector))].map(s=>
      <section key={s}><h2>{s}</h2>
        {[...new Set(rows.filter(c=>c.sector===s).map(c=>c.industry))].map(ind=>{
          const items = rows.filter(c=>c.industry===ind && c.sector===s);
          return <div key={ind} className="industry">
            <small>{ind}</small>
            {items.map(c=><button key={c.id} style={{flex:equal?1:c.volume}}
              className={legendClass(c,volume)}
              onClick={()=>select(c)}>
              <b>{c.symbol}</b>
              <span>{pct(c.change)}</span>
              <small>₹{c.price} · {c.volume}M</small>
            </button>)}
          </div>
        })}
      </section>)}</div>
    <p>Volume in million shares. Size compares companies within each industry.</p>
  </>
}
