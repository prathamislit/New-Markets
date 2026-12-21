import React from "react";
import {companies, pct, type SelectCompany} from "./fixture";

export function Watchlist({select}:{select:SelectCompany}){
  return <><h1>Watchlist and Alerts</h1>
    <article><h2>Saved companies · Demo list</h2>
      {companies.slice(0,5).map(c=><button className="row" key={c.id} onClick={()=>select(c)}>
        <b>{c.symbol}</b><span>₹{c.price}</span><span>{pct(c.change)}</span><mark>Stale</mark>
      </button>)}
    </article>
    <article><h2>Alert rules</h2><p>Unsupported in demo. No notifications sent.</p></article>
    <article><h2>Event queue</h2><p>Event feed unavailable.</p></article>
  </>
}
