import React from "react";
export const views = ["Watchlist and Alerts","Interactive Market Map","Daily Research Brief","Portfolio"];
export function Tiles({active, open}:{active:number; open:(v:number)=>void}) {
  return <nav>{views.map((v,i)=><button key={v} aria-current={i===active?"page":undefined}
    onClick={()=>open(i)}><small>0{i+1}</small><span>{v}</span></button>)}</nav>
}
