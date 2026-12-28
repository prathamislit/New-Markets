import React, {useState} from "react";

interface Evidence {
  period: string; currency: "INR crore"; issuerUrl: string; sectorUrl: string;
  revenue: string; profit: string; operatingCashFlow: string; debt: string;
  outstandingShares: string; sectorRevenue: string; sectorProfit: string;
  news: string; newsUrl: string; deals: string; dealsUrl: string;
}
const blank: Evidence = {period: "", currency: "INR crore", issuerUrl: "", sectorUrl: "",
  revenue: "", profit: "", operatingCashFlow: "", debt: "", outstandingShares: "",
  sectorRevenue: "", sectorProfit: "", news: "", newsUrl: "", deals: "", dealsUrl: ""};
const numeric = ["revenue", "profit", "operatingCashFlow", "debt", "outstandingShares", "sectorRevenue", "sectorProfit"] as const;
const fields: [keyof Evidence, string][] = [
  ["period", "Reporting period (e.g. FY2026)"], ["issuerUrl", "Issuer filing URL"],
  ["sectorUrl", "Same-industry NSE peer calculation URL"], ["revenue", "Revenue ₹ crore"],
  ["profit", "Profit ₹ crore"], ["operatingCashFlow", "Operating cash flow ₹ crore"],
  ["debt", "Debt ₹ crore"], ["outstandingShares", "Outstanding shares (actual count)"],
  ["sectorRevenue", "NSE industry revenue ₹ crore"], ["sectorProfit", "NSE industry profit ₹ crore"],
  ["news", "Latest verified news summary"], ["newsUrl", "News source URL"],
  ["deals", "Latest verified deal summary"], ["dealsUrl", "Deal filing URL"]
];
const safeLink = (value: string) => {try {const u = new URL(value); return u.protocol === "https:" ? u.href : null;} catch {return null;}};
const number = (value: string) => value.trim() && Number.isFinite(Number(value)) ? Number(value) : null;
const storageKey = (symbol: string) => `nse-owner-evidence-v1-${symbol}`;
function saved(symbol: string): Evidence {
  try {
    const value: unknown = JSON.parse(localStorage.getItem(storageKey(symbol)) ?? "null");
    if (!value || typeof value !== "object") return blank;
    return Object.fromEntries(Object.keys(blank).map(field => [field,
      typeof (value as Record<string, unknown>)[field] === "string" ? (value as Record<string, string>)[field] : ""])) as unknown as Evidence;
  } catch {return blank;}
}

/** Owner-entered evidence. Missing fields stay visibly unavailable. */
export function CompanyEvidence({symbol, price, priceAsOf}: {symbol: string; price: number; priceAsOf: string}) {
  const [draft, setDraft] = useState<Evidence>(() => saved(symbol));
  const [evidence, setEvidence] = useState<Evidence>(() => saved(symbol));
  const [message, setMessage] = useState("Evidence stays in this browser until saved.");
  const [editing, setEditing] = useState(false);
  const filing = safeLink(evidence.issuerUrl);
  const sector = safeLink(evidence.sectorUrl);
  const shares = number(evidence.outstandingShares);
  const marketCap = filing && shares !== null && shares > 0 ? price * shares / 10_000_000 : null;
  const shareOf = (value: string, denominator: string) => {
    const numerator = number(value), total = number(denominator);
    return sector && filing && evidence.period.trim() && numerator !== null && total !== null &&
      total > 0 && numerator >= 0 && numerator <= total ? 100 * numerator / total : null;
  };
  const revenueShare = shareOf(evidence.revenue, evidence.sectorRevenue);
  const profitShare = shareOf(evidence.profit, evidence.sectorProfit);
  function save() {
    if (!draft.period.trim() || !safeLink(draft.issuerUrl) || numeric.some(field => draft[field].trim() && number(draft[field]) === null) ||
        draft.news && !safeLink(draft.newsUrl) || draft.deals && !safeLink(draft.dealsUrl) ||
        (draft.sectorRevenue || draft.sectorProfit) && !safeLink(draft.sectorUrl)) {
      setMessage("Add a period, HTTPS sources, and valid numbers."); return;
    }
    try {localStorage.setItem(storageKey(symbol), JSON.stringify(draft)); setEvidence(draft); setEditing(false);
      setMessage("Saved owner-entered evidence in this browser.");}
    catch {setMessage("Browser storage unavailable.");}
  }
  const metric = (label: string, value: string) => <div><span>{label}</span><strong>{value || "Unavailable"}</strong></div>;
  return <section className="private-technical">
    <h3>Financials, sector share, news, and deals</h3>
    <p>Automatic filing and news coverage is unavailable.</p>
    <p>Manual evidence is optional. Empty fields are never estimates.</p>
    <p>{evidence.period || "Period missing"} · INR crore. Values require issuer filings.</p>
    <div className="public-table">
      {metric("Revenue", evidence.revenue)}{metric("Profit", evidence.profit)}
      {metric("Operating cash flow", evidence.operatingCashFlow)}{metric("Debt", evidence.debt)}
      {metric("Calculated market cap ₹ crore", marketCap === null ? "" : marketCap.toFixed(2))}
      {metric("NSE industry revenue share", revenueShare === null ? "" : `${revenueShare.toFixed(2)}%`)}
      {metric("NSE industry profit share", profitShare === null ? "" : `${profitShare.toFixed(2)}%`)}
    </div>
    <p>Market cap uses the observed price from {priceAsOf}.</p>
    <p>Industry share needs complete NSE peer totals for the same period.</p>
    <p>News: {evidence.news && safeLink(evidence.newsUrl) ? <a href={evidence.newsUrl} target="_blank" rel="noreferrer">{evidence.news}</a> : "Unavailable"}</p>
    <p>Deals: {evidence.deals && safeLink(evidence.dealsUrl) ? <a href={evidence.dealsUrl} target="_blank" rel="noreferrer">{evidence.deals}</a> : "Unavailable"}</p>
    {filing && <p><a href={filing} target="_blank" rel="noreferrer">Issuer filing</a>{sector && <> · <a href={sector} target="_blank" rel="noreferrer">Industry denominator</a></>}</p>}
    <button type="button" onClick={() => setEditing(!editing)}>{editing ? "Close evidence editor" : "Optional: add your own sources"}</button>
    {editing && <div className="private-evidence-form">
      {fields.map(([field, label]) => <label key={field}>{label}
        <input value={draft[field]} onChange={event => setDraft({...draft, [field]: event.target.value})} />
      </label>)}
      <button type="button" onClick={save}>Save evidence</button>
    </div>}
    <p role="note">{message} These entries are not independently verified.</p>
  </section>;
}
