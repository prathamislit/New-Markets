# NSE Research Workspace — system design

Status: Design approved in conversation on 2026-12-20. Implementation clarifications remain subject to review.

## Purpose and boundaries

Build a personal research app for macOS. Its Dock entry opens a cloud-backed workspace. A public, read-only website exposes approved research. The first coverage universe is Nifty 50, then Nifty 500, then watchlist-led expansion to all NSE-listed companies. The project remains on free service tiers. It does not place trades or issue buy/sell calls.

The top bar contains company search. Four main tiles open Watchlist and Alerts, Interactive Market Map, Daily Research Brief, and Portfolio. A company click opens a side panel; a further action opens a full dossier. Information density resembles a terminal, with deliberate hierarchy and keyboard access.

The user's portfolio and transaction history never leave the Mac. Manual entry and CSV import ship first. Broker connections remain a future extension. Portfolio risk alerts evaluate after the Mac wakes. Cloud market alerts and public-data collection can run while the Mac is off.

## Experience contract

### Company side panel

Subject to source permissions, show identity, NSE symbol, industry, current dated quote, change, market capitalization when sourced, relevant index weights, latest filings and news, alerts, and links to the dossier. Every figure exposes as-of time, units, source, and stale/estimated status. If market capitalization lacks a reliable share count, show unavailable instead of multiplying incompatible inputs.

### Full dossier

Keep these sections in this order:

1. Revenue, profit, cash flow, and debt.
2. Price action and technical signals.
3. News, filings, and acquisitions.
4. Business model and competitive position.
5. Valuation and peer comparison.
6. Risks, scenarios, and thesis tests.

Within each section, separate (a) sourced facts and charts, (b) cited AI explanation, and (c) thesis, counterarguments, and disconfirming evidence. Present days-to-weeks, months-to-one-year, and multiyear horizons independently. No AI output is presented as a verified fact without a matching source. No explicit buy/sell recommendation or position-size suggestion.

Sector revenue and profit share means a company's figure divided by the sum across NSE-listed companies in the same industry. Label the peer universe, classification, reporting period, accounting basis, numerator, denominator, exclusions, and coverage. Never call this total Indian market share. Reject mixed periods or units; show unavailable when coverage is insufficient.

Use dated industry membership independent of the coverage index.
Require complete eligible peers until exclusion rules are specified.
Keep issuer identity separate from security and symbol histories.
Suppress affected signals until corporate actions reconcile.

### Main surfaces

- Search: exact symbol and company-name resolution; keyboard-first results and provenance.
- Watchlist: saved companies, alert rules, stale-data state, and event queue.
- Market map: sectors to industries to companies; interactive size/color measures with explicit legends and dated inputs. A click opens the company panel.
- Daily brief: Indian moves and breadth; RBI policy, rates, rupee; global transmission to India; company earnings, filings, deals; upcoming catalysts and watchlist risks. Maintain this order.
- Portfolio: local positions, manual/CSV import, concentration and risk metrics. Keep its data and calculations local. Public routes and cloud telemetry must never contain holdings.

### Alerts

Red alerts include significant earnings/filing events, major technical signals, and portfolio limits after user-defined thresholds are crossed. Price moves and news gain severity through documented event rules, source confidence, and watchlist relevance. Volume spikes and corporate actions receive prominent treatment. Email ships first. iPhone Home Screen web push follows. Alert messages include symbol, condition, observed value, timestamp, source, and a deep link. Deduplicate and rate-limit them. Never claim delivery without provider confirmation.

## Deployment topology

| Component | Responsibility | Failure behavior |
| --- | --- | --- |
| GitHub repository and Actions | Versioned code, tests, approved public artifacts, daily jobs | CI failure blocks publication; workflow state remains visible |
| Vercel | Public read-only site, bounded on-demand routes | Serve dated last-good artifacts; report request failures |
| Cloudflare Workers Cron | Lightweight periodic trigger, heartbeat, market alert checks | Record missed ticks; fail visibly; avoid heavy CPU work |
| Mac Dock app | Private portfolio, Qwen inference, editorial review, local cache | Keep prior verified report and queue work until available |
| Email provider | Transactional alerts, separate from Gmail | Queue/retry boundedly; display delivery status |

The ChatGPT MCP connection is specific to ChatGPT. The deployed application must use its own NSE adapter. Test the endpoint from every deployment environment before relying on it. The CM Market MCP covers delayed near-live cash-market data. The separate Bhavcopy MCP may supply historical end-of-day data; its connectivity must be verified. Collect filings, annual reports, and corporate actions from primary issuer/exchange sources. Reputable news supplements those sources, never replaces them for financial facts.

Public delayed quotes appear only from a provider and license that permit public display. Until confirmed, show original research with source links and omit copied quotes. NSE's MCP notice permits informational noncommercial use, but does not grant commercial exploitation rights. Its data policy governs display and redistribution. Keep source adapters separable so a licensed provider can replace one later.

### Source rights and connectivity

Maintain a registry keyed by provider and data scope.
Record terms URL, provenance URL, reviewed date and expiry.
Evaluate collection, retention, local inference, alerts and redistribution separately.
Unknown, expired or denied uses remain disabled.
Cover quotes, constituents, weights, news excerpts and derived charts.
Check all inputs before exposing derived content.
Enforce permissions before storage, serialization, caching and Git publication.
Recheck serving permissions after changes and invalidate affected caches.
Exclude revocable material from irreversible public repository history.
Keep permitted original analysis and source links available.

Record discovery separately from validated live observations.
Probe CM and historical sources independently where authorized.
Verify issuer, units, observation date and session-aware freshness.
Record runtime, revision, timestamp, latency and sanitized outcome.
A fallback cannot satisfy the deployed NSE observation gate.

### Durable state and free-tier limits

Public clients receive read-only, rights-filtered projections.
Authenticated owner operations manage watchlists and market rules.
Persist scheduled slots, leases, observations, checkpoints and delivery receipts.
Use atomic deduplication and resumable batch commits.
Retain only permitted data under explicit retention limits.
Storage selection requires migration, recovery and budget tests.
Keep portfolio holdings and derived risks entirely local.

Confirm account eligibility and remaining free allowances.
Budget requests, compute, storage, database operations, transfer, CI and email.
Include retries, pagination, peak demand and monitoring overhead.
Set hard per-run and period caps before scheduling.
Reserve capacity atomically before starting each batch.
Exhaustion pauses work, preserves cursors and exposes stale status.
Require measured headroom before each coverage expansion.

### Mac trust boundary

The Dock entry opens the cloud workspace.
Private views execute exclusively under local trusted control.
Remote scripts cannot access holdings or authorize publication.
Use encrypted SQLite with Mac Keychain-managed keys.
Disable outbound telemetry from private views.
Evaluate portfolio risks on wake against dated cached inputs.
Keep portfolio notifications local.
Only reviewed public exports cross the editorial boundary.

## Analysis pipeline

1. Fetch source documents and observations with bounded retries and timestamps.
2. Normalize issuer identity, symbol, industry, currency, units, periods, and corporate actions.
3. Compute fundamentals, technical indicators, comparisons, and sector denominators deterministically.
4. Store a claim ledger: value, formula, input IDs, source URLs, publication dates, retrieval dates, and coverage limits.
5. Queue local Qwen drafts. Run only while the Mac is awake and the model is mounted.
6. Require Qwen to cite claim IDs. Validate citations, numbers, units, and unsupported assertions. Failed checks yield an incomplete draft.
7. Show a review diff on the Mac. The user approves each public AI report.
8. Publish only the approved, immutable artifact. Show its approval and data timestamps publicly.

The existing Qwen3.5 4B MLX 4-bit base model is the initial model. The experimental QLoRA adapters failed the recorded quality gate and are excluded. The user may move weights from DATASHRINE to internal storage. Missing model or drive never blocks market collection; it delays AI drafting. Public on-demand views use the last approved report when the Mac is off. They cannot run the local model remotely.

## Reliability and release contract

No scheduler, collector, publisher, or public rendering path depends on Gmail authorization. Email sending is a separate delivery adapter. Public-only collection proceeds if email fails and records that failure.

Use one integrated release source and build provenance manifest. A release records commit SHA, build artifact digest, deployment ID, schema version, and verified data date. Isolated fixes enter the release branch before a candidate passes. Never report a fix as deployed from a separate checkout.

Fixtures use a fixed injected clock and synthetic marker. The fixture path cannot write to public output. Test clock rollover, seven-day aging, holiday handling, and stale feeds. Unit tests alone do not establish operational success.

Before publication: dependency install, security/reproducibility checks, tests, fixture replay, data-contract validation, and a preview smoke test must pass. After deployment: query the deployed site, verify manifest/version identity, check source timestamps and a representative company route, and test a scheduled production collection. An independent heartbeat check detects absent or repeated failed runs. A failed check blocks a green release status and sends a distinct operational alert. Keep generation, deployment, and collection-health states separately visible.

Avoid the prior macOS launchd exit-126 and stopped-Docker dependency by not requiring either for cloud collection. Local Qwen startup has its own Mac readiness check and clear diagnostics. A signed-in Mac is not assumed to stay powered on.

### Promotion and recovery

Install baseline CI before any public promotion.
Bind approvals to canonical bytes and versioned evidence.
Verify signer, rights, schema and digest before promotion.
Retain prior approved versions for permission-checked rollback.
Keep the immutable build digest outside its own input.
Attach deployment identifiers and observed health after deployment.
Distinguish dispatch acceptance, confirmed delivery and unknown outcomes.
Reconcile ambiguous provider responses before retrying.
Monitor expected slots independently of the primary scheduler.
Escalate delivery failures through a separate operational channel.
Record incidents, detection and recovery throughout the soak.
Require seven consecutive days of complete monitoring evidence.

## Phases and acceptance

1. Foundation: new repository, source adapters, identity normalization, telemetry, release gates, private/public split. Prove one live NSE response from the deployed environment.
2. Nifty 50: search, market map, side panel, dossier facts, daily brief, watchlist, email alerts. Validate every public metric against a source and as-of time.
3. Local analysis: Qwen draft queue, claim ledger checks, Mac-only approval, publish/rollback flow, local portfolio and CSV importer.
4. Expand: Nifty 500, then watchlist-led wider NSE coverage. Add iPhone web push after email delivery and notification tests pass.

Acceptance requires a real scheduled collection, actual email delivery, one reviewed published report, a deployed-version match, private portfolio isolation, recovery after Mac sleep and drive removal, an offline/stale source state, and a seven-day unattended soak with zero silent failures. A synthetic fixture or local green test cannot substitute for these checks.

## Open implementation choices

- Confirm an email provider and sender domain without introducing Gmail authorization.
- Verify NSE MCP connectivity and operational terms from Vercel/Cloudflare.
- Select and verify a public-display quote source before enabling public quotes.
- Specify exact alert thresholds, accounting peer classification, and source freshness windows during implementation.
- Decide the final app name and public domain before publishing.

## References

- NSE MCP overview and disclaimer: https://www.nse.in/nse-mcp
- NSE data sharing policy: https://betanseapi.nseindia.com/static/market-data/nse-data-policy
- GitHub scheduled workflow caveats: https://docs.github.com/en/actions/reference/workflows-and-actions/events-that-trigger-workflows
- Cloudflare Workers limits: https://developers.cloudflare.com/workers/platform/limits/
- Cloudflare Cron Triggers: https://developers.cloudflare.com/workers/configuration/cron-triggers/
- Apple web push: https://developer.apple.com/documentation/usernotifications/sending-web-push-notifications-in-web-apps-and-browsers
