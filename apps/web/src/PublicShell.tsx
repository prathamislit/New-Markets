import React, { useEffect, useState } from "react";
import "./public-shell.css";

const sections = [
  { title: "Watchlist and alerts", state: "Awaiting owner setup", detail: "Saved companies and alert thresholds will appear after owner authentication." },
  { title: "Market map", state: "Awaiting permitted data", detail: "Sector tiles need verified company coverage and display rights." },
  { title: "Daily research brief", state: "Awaiting approved research", detail: "Reports appear only after source checks and Mac approval." },
  { title: "Portfolio", state: "Mac only", detail: "Holdings and transactions stay on your Mac. Local setup is pending." },
] as const;

export function PublicShell() {
  const [active, setActive] = useState(1);
  const [path, setPath] = useState(location.pathname);
  useEffect(() => {
    const onPop = () => setPath(location.pathname);
    window.addEventListener("popstate", onPop);
    return () => window.removeEventListener("popstate", onPop);
  }, []);
  const selected = sections[active]!;
  const dossier = path.startsWith("/company/");
  return <div className="public-shell">
    <header className="public-head">
      <div className="public-brand"><strong>NSE Research</strong><span>Indian equities / research workspace</span></div>
      <div className="public-search">
        <label htmlFor="public-search">Company search</label>
        <input id="public-search" type="search" placeholder="Search NSE companies" disabled
          aria-describedby="search-status" />
        <small id="search-status">Awaiting verified issuer directory</small>
      </div>
      <span className="public-status">DATA GATE CLOSED</span>
    </header>
    <nav className="public-nav" aria-label="Research modules">
      {sections.map((section, index) => <button key={section.title} type="button"
        aria-current={!dossier && active === index ? "page" : undefined}
        onClick={() => { if (dossier) { history.pushState({}, "", "/"); setPath("/"); } setActive(index); }}>
        <span>{String(index + 1).padStart(2, "0")}</span>{section.title}
      </button>)}
    </nav>
    <main className="public-main" id="content">
      <p className="public-line">PUBLIC RESEARCH <span>NO VERIFIED MARKET SNAPSHOT</span></p>
      {dossier ? <><h1>Company research unavailable</h1><p>Issuer identity and report approval are pending.</p>
        <button className="public-return" onClick={() => { history.pushState({}, "", "/"); setPath("/"); setActive(1); }}>
          Return to workspace</button></> : <>
        <h1>{selected.title}</h1>
        <div className="public-table" role="status" aria-live="polite">
          <div><span>State</span><strong>{selected.state}</strong></div>
          <div><span>Coverage</span><strong>Nifty 50 first</strong></div>
          <div><span>Source date</span><strong>Unavailable</strong></div>
        </div>
        <p className="public-detail">{selected.detail}</p>
      </>}
    </main>
  </div>;
}
