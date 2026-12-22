import React, {useEffect, useRef, useState} from "react";
import {companies, asOf, type Company} from "./fixture";
import {Search} from "./Search";
import {Tiles} from "./Tiles";
import {MarketMap} from "./MarketMap";
import {DailyBrief} from "./DailyBrief";
import {Portfolio} from "./Portfolio";
import {Watchlist} from "./Watchlist";
import {CompanyPanel} from "./CompanyPanel";
import {Dossier} from "./Dossier";
import "./styles.css";

export default function App(){
  const [view,setView] = useState(1);
  const [panel,select] = useState<Company>();
  const [path,route] = useState(location.pathname);
  const issuer = companies.find(c=>path==="/company/"+c.id);
  const pendingFocus = useRef(false);
  useEffect(()=>{
    if(!panel && pendingFocus.current){
      pendingFocus.current = false;
      document.querySelector<HTMLElement>(issuer?"main h1":"main")?.focus();
    }
  },[panel,issuer,path,view]);
  function navigate(next:string){
    pendingFocus.current = Boolean(panel || next!==path);
    select(undefined);
    if(next!==location.pathname) history.pushState({}, "", next);
    route(next);

  }
  useEffect(()=>{
    function key(e:KeyboardEvent){
      if(e.key==="Escape") select(undefined);
      const typing = e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement ||
        e.target instanceof HTMLSelectElement || (e.target instanceof HTMLElement && e.target.isContentEditable);
      if(!panel && e.key==="/" && !typing){
        e.preventDefault();
        document.getElementById("lookup")?.focus();
      }
    }
    function pop(){select(undefined); route(location.pathname)}
    window.addEventListener("keydown", key);
    window.addEventListener("popstate", pop);
    return ()=>{
      window.removeEventListener("keydown",key);
      window.removeEventListener("popstate",pop);
    }
  },[panel]);
  return <>
    <header><b>NSE <em>Research</em></b><Search select={select}/><mark>SYNTHETIC · OFFLINE</mark></header>
    <Tiles active={path==="/"?view:-1} open={v=>{setView(v); navigate("/")}}/>
    <main tabIndex={-1}>
      <div className="stamp">Source · Synthetic snapshot / As of {asOf} / Stale</div>
      {issuer?<Dossier company={issuer} back={()=>navigate("/")}/>:path!=="/"?<h1>Research unavailable</h1>:
        [<Watchlist key="w" select={select}/>, <MarketMap key="m" select={select}/>,
        <DailyBrief key="b"/>, <Portfolio key="p"/>][view]}
    </main>
    {panel && <CompanyPanel company={panel} close={()=>select(undefined)} open={()=>navigate("/company/"+panel.id)}/>}
  </>
}
