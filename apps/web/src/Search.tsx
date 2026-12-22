import React, {useState} from "react";
import {companies, type SelectCompany} from "./fixture";

export function Search({select}: {select: SelectCompany}) {
  const [query, set] = useState("");
  const [index, move] = useState(0);
  const q = query.trim().toUpperCase();
  const matches = companies.filter(c=> c.symbol.includes(q) || c.name.toUpperCase().includes(q))
    .sort((a,b)=>Number(b.symbol===q)-Number(a.symbol===q)).slice(0,7);
  const reset = () => {set(""); move(0)};
  function choose(i: number) {
    if (!matches[i]) return;
    reset();
    select(matches[i]);
  }
  return <div className="search">
    <input id="lookup" role="combobox" aria-label="Company search" aria-expanded={!!q}
      aria-controls="results" aria-autocomplete="list" autoComplete="off"
      aria-activedescendant={q && matches[index] ? "result"+index : undefined}
      placeholder="Search company or symbol" value={query} onBlur={reset}
      onChange={e=>{set(e.target.value); move(0)}} onKeyDown={e=>{
        if(e.key==="Escape") reset();
        if(!q || !matches.length) return;
        if(e.key==="Enter") choose(index);
        if(e.key==="ArrowDown" || e.key==="ArrowUp") {
          e.preventDefault();
          move((index+(e.key==="ArrowDown"?1:-1)+matches.length)%matches.length);
        }
      }}/>
    <kbd>/</kbd>
    <div role="listbox" id="results" hidden={!q}>
      {!matches.length && <p>No matching synthetic companies</p>}
      {matches.map((c,i)=><div key={c.id} role="option" id={"result"+i} aria-selected={i===index}
        onMouseDown={e=>e.preventDefault()} onClick={()=>choose(i)}><b>{c.symbol}</b> {c.name} · Synthetic</div>)}
    </div>
  </div>
}
