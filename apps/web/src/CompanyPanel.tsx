import React, {useEffect, useRef} from "react";
import {asOf, type Company} from "./fixture";
import {EvidencePopover} from "./EvidencePopover";

export function CompanyPanel({company:c, close, open}: {
  company:Company; close:()=>void; open:()=>void
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const advancing = useRef(false);
  useEffect(()=>{
    const d = dialog.current!;
    const previous = document.activeElement;
    d.showModal?.();
    if(!d.open) d.open = true;
    d.querySelector("button")?.focus();
    return ()=>{
      d.close?.();
      if(!advancing.current && previous instanceof HTMLElement) previous.focus();
    }
  },[]);
  return <dialog ref={dialog} aria-labelledby="company" onCancel={close}>
    <button className="close" onClick={close}>Close ×</button>
    <small>SIMULATED NSE SYMBOL</small>
    <h1 id="company">{c.symbol}</h1>
    <h2>{c.name}</h2><p>{c.sector} / {c.industry}</p>
    <mark>Stale · Synthetic</mark><p>{asOf}</p>
    <EvidencePopover company={c}/>
    <dl>{["Market cap","Index weights","Latest filings","News","Alerts"].map(label=>
      <div key={label}><dt>{label}</dt><dd>Unavailable</dd></div>)}</dl>
    <button className="primary" onClick={()=>{advancing.current=true; open()}}>Open full dossier</button>
  </dialog>
}
