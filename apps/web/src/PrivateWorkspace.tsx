import React, {useState} from "react";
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
  const [state, setState] = useState("Enter your owner token to query NSE.");
  const [busy, setBusy] = useState(false);
  const [watchlist, setWatchlist] = useState(saved);
  const [view, setView] = useState(0);

  async function lookup(requested: string) {
    const normalized = requested.trim().toUpperCase();
    if (!/^[A-Z0-9][A-Z0-9&.-]{0,24}$/.test(normalized) || !token) {
      setState("Enter an NSE symbol and your owner token.");
      return;
    }
    setBusy(true); setQuote(null); setState("Requesting one informational quote…");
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
      setState("One personal, on-demand observation. No cloud watchlist or automatic refresh.");
    } catch {setState("Network unavailable. Try again later.");}
    finally {setBusy(false);}
  }

  function update(next: string[]) {
    setWatchlist(next);
    try {localStorage.setItem(key, JSON.stringify(next));} catch {setState("Browser storage unavailable.");}
  }

  const sections = ["Company search", "Watchlist", "Market map", "Daily research brief"];
  return <div className="public-shell">
    <header className="public-head">
      <div className="public-brand"><strong>NSE Research</strong><span>Owner workspace / informational use</span></div>
      <form className="public-search" onSubmit={event => {event.preventDefault(); void lookup(symbol);}}>
        <label htmlFor="owner-symbol">NSE company symbol</label>
        <input id="owner-symbol" value={symbol} autoComplete="off" placeholder="RELIANCE"
          onChange={event => setSymbol(event.target.value)} />
        <button type="submit" disabled={busy || !token}>Search company</button>
      </form>
      <span className="public-status">PRIVATE / ON DEMAND</span>
    </header>
    <div className="private-token">
      <label htmlFor="owner-token">Owner token</label>
      <input id="owner-token" type="password" value={token} autoComplete="off"
        onChange={event => setToken(event.target.value)} placeholder="Held only until this page closes" />
      <button type="button" onClick={() => {setToken(""); setQuote(null); setState("Locked.");}}>Lock</button>
    </div>
    <nav className="public-nav" aria-label="Private modules">
      {sections.map((title, index) => <button key={title} type="button" aria-current={view === index ? "page" : undefined}
        onClick={() => setView(index)}><span>{String(index + 1).padStart(2, "0")}</span>{title}</button>)}
    </nav>
    <main className="public-main">
      <p className="public-line">PERSONAL RESEARCH <span>NO SCHEDULED NSE COLLECTION</span></p>
      <h1>{sections[view]}</h1>
      <p role="status">{state}</p>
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
        <p>Market cap, sector share, financials, deals, and thesis require sourced evidence.</p>
        <button type="button" disabled={watchlist.includes(quote.symbol)} onClick={() => update([...watchlist, quote.symbol])}>Save symbol locally</button>
      </article>}
      {view === 1 && <article className="private-quote">
        <p>Symbols stay in this browser. Quotes load only when selected.</p>
        {watchlist.length ? watchlist.map(entry => <div className="private-row" key={entry}>
          <button type="button" onClick={() => {setSymbol(entry); setView(0); void lookup(entry);}}>{entry}</button>
          <button type="button" aria-label={`Remove ${entry}`} onClick={() => update(watchlist.filter(v => v !== entry))}>Remove</button>
        </div>) : <p>No saved symbols.</p>}
        <p>Automated market alerts await source permission.</p>
      </article>}
      {view === 2 && <p>Verified sector membership and permitted breadth are unavailable.</p>}
      {view === 3 && <p>No approved, dated research brief exists yet.</p>}
    </main>
  </div>;
}
