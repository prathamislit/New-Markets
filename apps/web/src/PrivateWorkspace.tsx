import React, {useState} from "react";
import {CompanyEvidence} from "./CompanyEvidence";
import "./public-shell.css";

interface Quote {
  status: "informational";
  symbol: string;
  price: number;
  asOf: string;
  cacheUpdatedAt: string;
  stale: boolean;
  unit: "INR_per_share";
  sourceUrl: string;
  open: number | null;
  high: number | null;
  low: number | null;
  previousClose: number | null;
  changePercent: number | null;
  volume: number | null;
  fiftyTwoWeekHigh: number | null;
  fiftyTwoWeekLow: number | null;
}
interface Match {symbol: string; name: string | null}
interface Technicals {
  status: "informational"; symbol: string; asOf: string; sourceUrl: string;
  lastClose: number; sma20: number | null; sma50: number | null;
  volume: number | null; averageVolume30: number | null;
  volumeVsAveragePercent: number | null; returns: Record<string, number | null>;
  corporateActions: {exDate: string; type: string; purpose: string}[] | null;
}

const key = "nse-private-symbols-v1";
function saved(): string[] {
  try {
    const value: unknown = JSON.parse(localStorage.getItem(key) ?? "[]");
    return Array.isArray(value) ? value.filter((v): v is string => typeof v === "string" && /^[A-Z0-9][A-Z0-9&.-]{0,24}$/.test(v)).slice(0, 50) : [];
  } catch {return [];}
}

export function PrivateWorkspace() {
  const [token, setToken] = useState("");
  const [symbol, setSymbol] = useState("");
  const [quote, setQuote] = useState<Quote | null>(null);
  const [matches, setMatches] = useState<Match[]>([]);
  const [technicals, setTechnicals] = useState<Technicals | null>(null);
  const [state, setState] = useState("Enter your owner token to query NSE.");
  const [busy, setBusy] = useState(false);
  const [watchlist, setWatchlist] = useState(saved);
  const [watchSymbol, setWatchSymbol] = useState("");
  const [cloud, setCloud] = useState<{symbols: string[]; revision: string | null} | null>(null);
  const [cloudReady, setCloudReady] = useState(false);
  const [view, setView] = useState(0);

  async function lookup(requested: string) {
    const normalized = requested.trim().toUpperCase();
    if (!/^[A-Z0-9][A-Z0-9&.-]{0,24}$/.test(normalized) || !token) {
      setState("Enter an NSE symbol and your owner token.");
      return;
    }
    setBusy(true); setQuote(null); setTechnicals(null); setMatches([]); setState("Requesting sourced observations…");
    try {
      const response = await fetch("/api/private-quote", {method: "POST", cache: "no-store",
        headers: {Authorization: `Bearer ${token}`, "Content-Type": "application/json"},
        body: JSON.stringify({symbol: normalized})});
      const payload = await response.json() as Partial<Quote> & {status?: string};
      if (!response.ok || payload.status !== "informational" || payload.symbol !== normalized ||
          typeof payload.price !== "number" || !Number.isFinite(payload.price) ||
          typeof payload.asOf !== "string" || !Number.isFinite(Date.parse(payload.asOf)) ||
          payload.sourceUrl !== "https://mcp.nseindia.in/cmmkt/mcp" ||
          payload.unit !== "INR_per_share" || typeof payload.stale !== "boolean") {
        setState(response.status === 401 ? "Owner token rejected." :
          response.status === 503 ? "Source or owner setup unavailable." : "Quote unavailable.");
        return;
      }
      setSymbol(normalized);
      setQuote(payload as Quote);
      setState("Personal, on-demand observation. Source dates appear below.");
      const technicalResponse = await fetch("/api/private-technicals", {method: "POST", cache: "no-store",
        headers: {Authorization: `Bearer ${token}`, "Content-Type": "application/json"},
        body: JSON.stringify({symbol: normalized})});
      if (technicalResponse.ok) {
        const detail = await technicalResponse.json() as Technicals;
        if (detail.status === "informational" && detail.symbol === normalized &&
            /^\d{4}-\d\d-\d\d$/.test(detail.asOf)) setTechnicals(detail);
      }
    } catch {setState("Network unavailable. Try again later.");}
    finally {setBusy(false);}
  }

  async function searchCompany() {
    const query = symbol.trim();
    if (query.length < 2 || !token) {setState("Enter a company name and owner token."); return;}
    setBusy(true); setMatches([]); setQuote(null); setTechnicals(null);
    try {
      const response = await fetch("/api/private-search", {method: "POST", cache: "no-store",
        headers: {Authorization: `Bearer ${token}`, "Content-Type": "application/json"},
        body: JSON.stringify({query})});
      const payload = await response.json() as {status: string; matches?: Match[]};
      if (!response.ok || payload.status !== "informational" || !Array.isArray(payload.matches)) {
        setState(response.status === 401 ? "Owner token rejected." : "Search unavailable."); return;
      }
      const valid = payload.matches.filter(item => /^[A-Z0-9][A-Z0-9&.-]{0,24}$/.test(item.symbol));
      setMatches(valid);
      setState(valid.length ? "Select a matching NSE symbol." : "No matching symbol. Try its exchange ticker.");
      if (valid.length === 1) void lookup(valid[0].symbol);
    } catch {setState("Search network unavailable.");}
    finally {setBusy(false);}
  }

  function saveLocal(next: string[]) {
    setWatchlist(next);
    try {localStorage.setItem(key, JSON.stringify(next));} catch {setState("Browser storage unavailable.");}
  }

  async function loadCloud() {
    if (!token) {setState("Enter your owner token first."); return;}
    setBusy(true);
    try {
      const response = await fetch("/api/private-watchlist", {headers: {Authorization: `Bearer ${token}`}, cache: "no-store"});
      const value = await response.json() as {status: string; symbols: string[]; revision: string | null};
      if (!response.ok || value.status !== "ok" || !Array.isArray(value.symbols)) {
        setState(response.status === 401 ? "Owner token rejected." : "Cloud watchlist unavailable."); return;
      }
      setCloud(value);
      if (!watchlist.length || JSON.stringify(watchlist) === JSON.stringify(value.symbols)) {
        saveLocal(value.symbols); setCloudReady(true); setState("Cloud watchlist synced.");
      } else {
        setCloudReady(false); setState("Local and cloud lists differ. Choose which copy to keep.");
      }
    } catch {setState("Cloud watchlist unavailable.");}
    finally {setBusy(false);}
  }

  async function update(next: string[], forceCloud = false) {
    if ((!cloudReady && !forceCloud) || !cloud) {saveLocal(next); setState("Saved in this browser. Load cloud to sync."); return;}
    setBusy(true);
    try {
      const response = await fetch("/api/private-watchlist", {method: "PUT", cache: "no-store",
        headers: {Authorization: `Bearer ${token}`, "Content-Type": "application/json"},
        body: JSON.stringify({symbols: next, revision: cloud.revision})});
      const value = await response.json() as {status: string; symbols: string[]; revision: string};
      if (!response.ok || value.status !== "ok") {
        setCloudReady(false); setState(response.status === 409 ? "Cloud changed elsewhere. Reload before editing." : "Cloud save failed; no local changes made."); return;
      }
      setCloud(value); saveLocal(value.symbols); setCloudReady(true); setState("Saved across your devices.");
    } catch {setState("Cloud save failed; no local changes made.");}
    finally {setBusy(false);}
  }

  async function addWatchlistSymbol() {
    const entry = watchSymbol.trim().toUpperCase();
    if (!/^[A-Z0-9][A-Z0-9&.-]{0,24}$/.test(entry)) {setState("Enter an NSE ticker, such as RELIANCE."); return;}
    if (watchlist.includes(entry)) {setState("Already on your watchlist."); return;}
    if (watchlist.length >= 50) {setState("Watchlist limit: 50 symbols."); return;}
    if (token) {
      setBusy(true);
      try {
        const response = await fetch("/api/private-search", {method: "POST", cache: "no-store",
          headers: {Authorization: `Bearer ${token}`, "Content-Type": "application/json"},
          body: JSON.stringify({query: entry})});
        const result = await response.json() as {status: string; matches?: Match[]};
        if (!response.ok || !result.matches?.some(match => match.symbol === entry)) {
          setState(response.status === 401 ? "Research key rejected." : "Ticker unverified. Check its NSE symbol.");
          return;
        }
      } catch {setState("Ticker verification unavailable. Try again later."); return;}
      finally {setBusy(false);}
    }
    setWatchSymbol("");
    await update([...watchlist, entry]);
  }

  const sections = ["Company search", "Watchlist", "Market map", "Daily research brief"];
  return <div className="public-shell">
    <header className="public-head">
      <div className="public-brand"><strong>NSE Research</strong><span>Owner workspace / informational use</span></div>
      <form className="public-search" onSubmit={event => {event.preventDefault(); void searchCompany();}}>
        <label htmlFor="owner-symbol">NSE company or symbol</label>
        <input id="owner-symbol" value={symbol} autoComplete="off" placeholder="Reliance or RELIANCE"
          onChange={event => setSymbol(event.target.value)} />
        <button type="submit" disabled={busy || !token}>Search company</button>
      </form>
      <span className="public-status">PRIVATE / ON DEMAND</span>
    </header>
    <div className="private-token">
      <label htmlFor="owner-token">Private research key</label>
      <input id="owner-token" type="password" value={token} autoComplete="off"
        onChange={event => setToken(event.target.value)} placeholder="Find Research Key in the Mac app" />
      <button type="button" onClick={() => {setToken(""); setQuote(null); setTechnicals(null); setCloudReady(false); setState("Locked.");}}>Lock</button>
    </div>
    <p className="private-help">This key is pre-generated. It differs from your optional holdings passphrase.</p>
    <nav className="public-nav" aria-label="Private modules">
      {sections.map((title, index) => <button key={title} type="button" aria-current={view === index ? "page" : undefined}
        onClick={() => setView(index)}><span>{String(index + 1).padStart(2, "0")}</span>{title}</button>)}
    </nav>
    <main className="public-main">
      <p className="public-line">PERSONAL RESEARCH <span>NO SCHEDULED NSE COLLECTION</span></p>
      <h1>{sections[view]}</h1>
      <p role="status">{state}</p>
      {view === 0 && matches.length > 1 && <article className="private-quote">
        <h2>Matching symbols</h2>
        {matches.map(item => <div className="private-row" key={item.symbol}>
          <button type="button" onClick={() => {void lookup(item.symbol);}}>{item.symbol} · {item.name ?? "Name unverified"}</button>
        </div>)}
      </article>}
      {view === 0 && quote && <article className="private-quote">
        <h2>{quote.symbol}</h2>
        <div className="private-price">₹{quote.price.toLocaleString("en-IN")}</div>
        <div className="public-table">
          <div><span>Exchange observation</span><strong>{quote.asOf}</strong></div>
          <div><span>Cache updated</span><strong>{quote.cacheUpdatedAt}</strong></div>
          <div><span>Freshness</span><strong>{quote.stale ? "Stale · last observed" : "Recent · delayed"}</strong></div>
          <div><span>Unit</span><strong>{quote.unit}</strong></div>
          <div><span>Day range</span><strong>{quote.low === null || quote.high === null ? "Unavailable" : `₹${quote.low}–₹${quote.high}`}</strong></div>
          <div><span>Previous close</span><strong>{quote.previousClose === null ? "Unavailable" : `₹${quote.previousClose}`}</strong></div>
          <div><span>Day change</span><strong>{quote.changePercent === null ? "Unavailable" : `${quote.changePercent}%`}</strong></div>
          <div><span>Volume</span><strong>{quote.volume === null ? "Unavailable" : quote.volume.toLocaleString("en-IN")}</strong></div>
          <div><span>52-week range</span><strong>{quote.fiftyTwoWeekLow === null || quote.fiftyTwoWeekHigh === null ? "Unavailable" : `₹${quote.fiftyTwoWeekLow}–₹${quote.fiftyTwoWeekHigh}`}</strong></div>
        </div>
        <p><a href={quote.sourceUrl} target="_blank" rel="noreferrer">NSE MCP source</a></p>
        {technicals && <section className="private-technical">
          <h3>Price and volume analysis · {technicals.asOf}</h3>
          <div className="public-table">
            <div><span>20 / 50 day averages</span><strong>{technicals.sma20?.toFixed(2) ?? "Unavailable"} / {technicals.sma50?.toFixed(2) ?? "Unavailable"}</strong></div>
            <div><span>Volume vs 30 day average</span><strong>{technicals.volumeVsAveragePercent?.toFixed(2) ?? "Unavailable"}%</strong></div>
            {Object.entries(technicals.returns).map(([period, value]) => <div key={period}><span>{period} return</span><strong>{value === null ? "Unavailable" : `${value}%`}</strong></div>)}
          </div>
          <a href={technicals.sourceUrl} target="_blank" rel="noreferrer">NSE Bhavcopy source</a>
          <h3>Corporate actions · last 12 months</h3>
          {technicals.corporateActions === null ? <p>Action feed unavailable.</p> :
            technicals.corporateActions.length ? technicals.corporateActions.map(action =>
              <p key={`${action.exDate}-${action.type}`}>{action.exDate} · {action.type} · {action.purpose}</p>) :
              <p>No actions returned for this period.</p>}
          <p>Corporate actions do not establish acquisition history.</p>
        </section>}
        <CompanyEvidence key={quote.symbol} symbol={quote.symbol} price={quote.price} priceAsOf={quote.asOf} />
        <button type="button" disabled={busy || watchlist.includes(quote.symbol)} onClick={() => {void update([...watchlist, quote.symbol]);}}>Save to watchlist</button>
      </article>}
      {view === 1 && <article className="private-quote">
        <p>Follow companies without owning shares. Holdings are separate.</p>
        <form className="private-watch-add" onSubmit={event => {event.preventDefault(); void addWatchlistSymbol();}}>
          <label htmlFor="watch-symbol">NSE symbol to follow</label>
          <input id="watch-symbol" value={watchSymbol} placeholder="TCS" autoComplete="off"
            onChange={event => setWatchSymbol(event.target.value)} />
          <button type="submit" disabled={busy || !watchSymbol.trim()}>Add to watchlist</button>
        </form>
        <p>Only symbols sync. Holdings remain encrypted on your Mac.</p>
        <button type="button" disabled={busy || !token} onClick={() => {void loadCloud();}}>Load cloud watchlist</button>
        <p>{cloudReady ? "Cloud synced" : "Browser copy only · enter the key and load cloud to sync"}</p>
        {cloud && !cloudReady && <div className="private-row">
          <button type="button" onClick={() => {saveLocal(cloud.symbols); setCloudReady(true); setState("Using cloud copy.");}}>Use cloud copy</button>
          <button type="button" onClick={() => {void update(watchlist, true);}}>Upload browser copy</button>
        </div>}
        {watchlist.length ? watchlist.map(entry => <div className="private-row" key={entry}>
          <button type="button" onClick={() => {setSymbol(entry); setView(0); void lookup(entry);}}>{entry}</button>
          <button type="button" disabled={busy} aria-label={`Remove ${entry}`} onClick={() => {void update(watchlist.filter(v => v !== entry));}}>Remove</button>
        </div>) : <p>No saved symbols.</p>}
        <p>Automated market alerts await source permission.</p>
      </article>}
      {view === 2 && <p>Verified sector membership and permitted breadth are unavailable.</p>}
      {view === 3 && <p>No approved, dated research brief exists yet.</p>}
    </main>
  </div>;
}
