import React, {useState} from "react";
import {companies, pct, type SelectCompany} from "./fixture";

const storageKey = "nse-synthetic-watchlist-v1";
const initial = companies.slice(0, 5).map(company => company.id);

function saved(): string[] {
  try {
    const value: unknown = JSON.parse(localStorage.getItem(storageKey) ?? "null");
    if (!Array.isArray(value) || !value.every(id => typeof id === "string")) return initial;
    return [...new Set(value)].filter(id => companies.some(company => company.id === id));
  } catch { return initial; }
}

export function Watchlist({select}:{select:SelectCompany}) {
  const [ids, setIds] = useState(saved);
  const [candidate, setCandidate] = useState(companies[0]!.id);
  const [threshold, setThreshold] = useState("");
  const [rule, setRule] = useState<{issuerId:string; threshold:number} | null>(null);
  function update(next: string[]) {
    setIds(next);
    try { localStorage.setItem(storageKey, JSON.stringify(next)); } catch { /* Browser storage unavailable. */ }
  }
  const available = companies.filter(company => !ids.includes(company.id));
  return <><h1>Watchlist and Alerts</h1>
    <p><mark>SIMULATION ONLY</mark> Synthetic symbols. No notifications or live prices.</p>
    <article><h2>Saved synthetic companies</h2>
      <label htmlFor="watchlist-company">Add company</label>{" "}
      <select id="watchlist-company" value={available.some(company => company.id === candidate) ? candidate : available[0]?.id ?? ""}
        onChange={event => setCandidate(event.target.value)} disabled={!available.length}>
        {available.map(company => <option key={company.id} value={company.id}>{company.symbol} · {company.name}</option>)}
      </select>{" "}
      <button type="button" disabled={!available.length} onClick={() => {
        const id = available.some(company => company.id === candidate) ? candidate : available[0]?.id;
        if (id) update([...ids, id]);
      }}>Add to watchlist</button>
      {ids.length ? ids.map(id => {
        const company = companies.find(entry => entry.id === id)!;
        return <div className="row" key={id}>
          <button type="button" onClick={() => select(company)}>{company.symbol}</button>
          <span>₹{company.price} · {pct(company.change)} · Stale synthetic</span>
          <button type="button" aria-label={`Remove ${company.symbol}`} onClick={() => update(ids.filter(item => item !== id))}>Remove</button>
        </div>;
      }) : <p>Nothing saved in this browser preview.</p>}
    </article>
    <article><h2>Threshold preview</h2>
      <p>Configure a sample threshold. It never triggers delivery.</p>
      <label htmlFor="watchlist-threshold">Absolute move percent</label>{" "}
      <input id="watchlist-threshold" type="number" min="0.01" max="100" step="0.01" value={threshold}
        onChange={event => setThreshold(event.target.value)} />{" "}
      <button type="button" disabled={!ids.length || !Number.isFinite(Number(threshold)) || Number(threshold) <= 0 || Number(threshold) > 100}
        onClick={() => setRule({issuerId:ids[0]!, threshold:Number(threshold)})}>Preview rule</button>
      {rule && <p role="status">Synthetic rule: {companies.find(company => company.id === rule.issuerId)?.symbol ?? "Removed company"} · move above {rule.threshold}% · delivery disabled.</p>}
    </article>
    <article><h2>Event queue</h2><p>Verified event feed unavailable.</p></article>
  </>;
}
