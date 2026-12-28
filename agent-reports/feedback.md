# NSE workspace acceptance rubric

Reviewed the December 20 design and implementation plan. No implementation or production tests ran during this review.

P0 failures block release. P1 failures block the corresponding milestone. P2 findings affect usability. Record pass, fail, or unverified per test. Attach dated evidence and candidate SHA. Missing evidence remains unverified.

## P0 release gates

| Test | Procedure and required outcome |
|---|---|
| Private boundary | Import unique synthetic holdings manually and through CSV. Trigger limits after wake. Inspect network, logs, telemetry, artifacts, email and public routes. No holdings, derived risks or transactions leave macOS. Public Portfolio exposes only local access guidance. |
| Editorial boundary | Remove DATASHRINE, suspend Mac, then restore both. Collection continues. Drafts resume locally using approved base weights only. Reject remote inference, unknown claims, unsupported acquisitions, altered numbers, stale inputs and private fields. Require Mac review diff and explicit approval. Reject changed bytes and duplicate submissions. Verify published digest, timestamps and rollback. |
| Public evidence | Disable quote permissions. Inspect HTML, payloads and map tooltips for copied quotes. Require omission until display rights are verified. Trace every public metric through claim IDs, formulas, source URLs, observation dates, units and freshness. Reject recommendations and position sizes. |
| Free tiers | Record provider limits and expected daily usage including retries. Simulate quota exhaustion and HTTP 429. Bound retries and prevent paid fallback. Show dated last-good data and visible service failures. |
| Independent collection | Remove Gmail credentials. Stop Docker and disable local launch jobs. Sleep Mac. Confirm real scheduled cloud collection and timestamped NSE responses from each consuming environment. Verify Bhavcopy separately. Simulate email outage without blocking publication. |
| Freshness | Replay November 23 fixtures after seven days. Test holiday, rollover, partial outage and eight-day-old artifacts. Preserve original observation dates. Label stale data. Reject synthetic writes to public output. |
| Deployment | Fail CI, preview or data validation independently. Each blocks publication. Compare integrated SHA, digest, schema, deployment ID and data date against production manifest and company route. Mismatch blocks green status. |
| Operations | Skip ticks and inject consecutive failures. Independent monitor raises distinct operational alerts. Separate generation, deployment and collection status. Require seven unattended days without silent failures, real inbox delivery, and one approved published report. |

## P1 milestone gates

| Test | Procedure and required outcome |
|---|---|
| Terminal navigation | Launch from Dock. Verify top search and four working tiles. Open Watchlist and Alerts, Interactive Market Map, Daily Research Brief and Portfolio. Resolve names, exact symbols, renamed and reused symbols by keyboard. Verify issuer provenance. |
| Drilldown | Traverse sectors, industries and companies. Change map sizing and color. Verify dated legends. Open panels from map, search and watchlist. Require identity, industry, dated permitted quote/change, sourced capitalization, weights, filings, news and alerts. Missing share count suppresses capitalization. Open the same issuer’s dossier explicitly. |
| Dossier | Assert exactly six primary sections in the order below. Each separates sourced facts/charts, cited explanation and thesis challenges. Check counterarguments and disconfirming evidence across short, annual and multiyear horizons. |
| Financial evidence | Recompute industry shares from eligible NSE-listed peers. Display classification, period, accounting basis, inputs, exclusions and coverage. Reject mismatched units, periods, zero denominators and insufficient coverage. Never imply national market share. Test splits and insufficient indicator history. |
| Brief | Verify ordered Indian breadth, RBI/rates/rupee, global transmission, company events, upcoming catalysts and watchlist risks. |
| Alerts | Save watchlist and rules. Cross thresholds twice with duplicate ticks. Confirm deduplication, rate limits and stale suppression. Verify volume and corporate actions. Inspect event queue, symbol, condition, value, time, source and deep link. Distinguish provider acceptance from actual delivery. |
| Coverage | Reconcile all Nifty 50 identities before expansion. Flag incomplete companies. Validate Nifty 500 before broader watchlists. Require real iPhone testing after email verification. |

1. Revenue, profit, cash flow and debt.
2. Price action and technical signals.
3. News, filings and acquisitions.
4. Business model and competitive position.
5. Valuation and peer comparison.
6. Risks, scenarios and thesis tests.

## P2 usability checks

Capture compact laptop and desktop screenshots. Check aligned numbers, visible dates and legible dense tables. Verify focus restoration, clear selection and keyboard dismissal.

## Outstanding decisions

Confirm quote rights, sender domain and free-tier capacity. Define freshness windows, thresholds and peer coverage rules. Verify the chosen public domain before publication.
