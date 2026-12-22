# NSE Research Workspace Implementation Plan

> Execute tasks in order. Reuse existing scaffolding. Treat file lists as target paths. Track each checkbox. Read the linked specification before editing. Review and verify every task independently.

**Goal:** Deliver a free-tier, cloud-backed NSE research workspace with a Mac Dock app, approved public reports, and private local portfolio.

**Architecture:** A TypeScript web app and bounded Vercel routes serve public research. Cloudflare Cron triggers collection and alert checks. A local Mac helper runs Qwen, maintains private holdings, and submits only user-approved public artifacts. GitHub stores source and published report artifacts.

**Tech stack:** TypeScript, Vite, React, Vitest, Playwright, Vercel Functions, Cloudflare Workers, Python 3 for local MLX inference, SQLite for private Mac state, GitHub Actions. Use existing free tiers. Confirm current library versions before installation.

**Spec:** `docs/superpowers/specs/2026-12-20-nse-research-workspace-design.md`

## Global constraints

- New repository; never edit the synced `sources/` files.
- Nifty 50 first, Nifty 500 second, watchlist-led wider NSE coverage third.
- Mac portfolio and transactions never leave the Mac.
- Qwen runs locally only when Mac and model drive are available.
- All public AI reports require Mac-only human approval.
- No explicit buy/sell or position-size recommendation.
- No Gmail authorization in collection, scheduling, or publication.
- No public NSE quote display until permitted display terms are verified.
- Release claims require a deployed artifact and live health check.
- A free-tier limit or upstream outage must degrade visibly.

## Review focus

1. A ticker with a reused symbol or changed name resolves to the correct issuer.
2. Split/bonus events do not silently corrupt historical signals.
3. Mixed fiscal periods, units, or incomplete peers do not produce sector shares.
4. A Mac sleep, disconnected drive, or lost network does not publish an unreviewed draft.
5. A scheduler run missing entirely triggers an independent stale-heartbeat state.

## File map

| Path | Responsibility |
| --- | --- |
| `apps/web/src/` | Search, tiles, map, panel, dossier, brief, local portfolio launcher |
| `apps/web/api/` | Bounded public data and approved-artifact routes |
| `packages/rights/src/` | Provider registry and public filtering |
| `packages/domain/src/` | Issuer identity, source records, claim ledger, calculations |
| `packages/collectors/src/` | NSE, filings, news, calendar adapters |
| `workers/scheduler/src/` | Cron tick, heartbeat, alert dispatch |
| `mac-helper/` | Local Qwen queue, private SQLite, editorial approval |
| `data/approved/` | Immutable public report payloads and manifest |
| `.github/workflows/` | Test, fixture replay, release, production verification |

## Phase A: prove the architecture

### Task 1: Foundation and live observation

#### 1a. Workspace and release baseline

- [ ] Verify package.json, pnpm-workspace.yaml and all workspace manifests.
- [ ] Initialize Git only when absent. Preserve existing work.
- [ ] Add .github/workflows/test.yml with frozen installation and dependency checks.
- [ ] Test types, contracts, fixture isolation and repeatable builds.
- [ ] Block promotion on failure. Verify using a failing candidate.

#### 1b. Source permissions

- [ ] Test packages/rights/test/rights.test.ts before implementing packages/rights/src/index.ts.
- [ ] Implement createRightsRegistry and serializePublicResearch.
- [ ] Record provider, scope, terms, source, review and expiry.
- [ ] Test collection, storage, local inference, alerts and redistribution independently.
- [ ] Deny expired, unknown and conflicting permissions.
- [ ] Test quotes, weights, constituents, excerpts and derived charts.
- [ ] Scan rendered HTML, APIs, caches, exports and Git artifacts.
- [ ] Revoke a permission and verify stale caches cannot bypass filtering.

#### 1c. Discovery and observation

- [ ] Test packages/collectors/test/nse-client.test.ts against mocked protocol failures.
- [ ] Run `pnpm --filter @nse/collectors test` before implementing missing cases.
- [ ] Bound initialization, tools/list and authorized read-only tools/call.
- [ ] Check protocol, response size, timeout and JSON-RPC identifiers.
- [ ] Separate discovery status from validated observation status.
- [ ] Reject stale, malformed, wrong-issuer and incompatible-unit results.
- [ ] Run scripts/connectivity-canary.ts locally and from both previews.
- [ ] Record CM and Bhavcopy results separately per runtime.
- [ ] Save sanitized runtime, revision, timestamp, latency and outcome.

**Gate** — Document unsupported runtimes and permitted fallbacks.
Verify signed callbacks for trigger-only runtimes.
Require one valid deployed NSE observation before live integration.
Offline fixture work can continue under explicit synthetic labels.

#### 1d. Durable state and quotas

- [ ] Define workers/scheduler/src/store.ts and versioned migrations.
- [ ] Test claimTick(slot), commitBatch(cursor,evidence), enqueueOnce(key) and recordReceipt(id,status).
- [ ] Persist owner rules, permitted observations, leases and receipts.
- [ ] Test replay, concurrent claims, crash recovery and retention expiry.
- [ ] Separate authenticated owner writes from public reads.
- [ ] Reject holdings, unauthorized writes and stale signed requests.
- [ ] Verify actual provider eligibility and free allowances.
- [ ] Measure CPU, calls, database operations, storage, transfer, CI and email.
- [ ] Include retries, pagination, monitoring and provider reset windows.
- [ ] Reserve hard budgets atomically before each batch.
- [ ] Simulate quota exhaustion. Verify dated fallback and cursor recovery.
- [ ] Select storage only after recovery and quota tests pass.

### Task 2: Normalized source and issuer contracts

**Files:** `packages/domain/src/issuer.ts`, `source.ts`, `claim.ts`, `period.ts`, `packages/domain/test/contracts.test.ts`, `data/issuer-map/nifty50.json`.

**Interfaces:** `IssuerId` holds NSE symbol, stable identifier, company name, industry, effective dates. `Evidence<T>` holds value, unit, period, source URL, published/retrieved/as-of timestamps, and quality state. `Claim` links formula and input evidence IDs.

- [ ] Test symbol reuse, renamed issuers, missing dates, invalid units, and duplicate evidence IDs.
- [ ] Run `pnpm --filter @nse/domain test`; observe failure first.
- [ ] Validate issuer identities independently from security and symbol histories.
- [ ] Version permitted Nifty 50 membership and industry classification.
- [ ] Reject ambiguous names and overlapping symbol lifetimes.
- [ ] Run tests and commit the contract with its fixture provenance.

### Task 3: Collectors and freshness

**Files:** `packages/collectors/src/cm-market.ts`, `bhavcopy.ts`, `filings.ts`, `news.ts`, `collect.ts`, `packages/collectors/test/collect.test.ts`, `fixtures/market-day.json`.

**Interfaces:** `collectCompany(issuerId, now): Promise<CollectionResult>` returns evidence, failures, and freshness; `CollectionResult` never uses current time as the source observation time.

- [ ] Test market holiday, absent Bhavcopy endpoint, stale quote, partial filing outage, and a fixed 2026-11-23 fixture replayed seven days later.
- [ ] Run the focused collector tests; confirm the relevant failure cases fail first.
- [ ] Add scripts/replay-fixture.ts with an injected evaluation clock.
- [ ] Deny fixtures production credentials and publication paths.
- [ ] Verify byte equality at identical evaluation times.
- [ ] Advance seven days. Preserve source dates and recompute freshness.
- [ ] Implement permitted CM and historical adapters independently.
- [ ] Add issuer filings, annual reports and corporate-action adapters.
- [ ] Label supplemental news and test partial outages.
- [ ] Enforce source-specific calendars, timeouts, retry limits and quotas.
- [ ] Persist resumable batches. Verify recovery after interruption.

### Task 4: Deterministic analysis

**Files:** `packages/domain/src/financials.ts`, `technicals.ts`, `sector-share.ts`, `packages/domain/test/analysis.test.ts`.

**Interfaces:** `sectorShare(company, peers, metric, period)` returns a number and denominator evidence, or a typed `insufficient_coverage` result. Technical signals include adjusted-input status.

- [ ] Test cash-flow sign, unit conversion, fiscal-year mismatch, missing peers, zero denominator, split event, insufficient moving-average observations, and stale inputs.
- [ ] Run focused tests before implementation and observe failures.
- [ ] Reconcile corporate actions before calculating adjusted signals.
- [ ] Suppress capitalization without compatible share counts.
- [ ] Require dated industry membership beyond index constituents.
- [ ] Reject accounting mismatches and incomplete eligible peer sets.
- [ ] Store formulas and evidence IDs for every derived claim.
- [ ] Reject AI-generated numeric ratios without deterministic support.
- [ ] Run all domain tests and commit.

## Phase B: working Nifty 50 experience

### Task 5: Terminal interface and drilldown

**Files:** `apps/web/src/App.tsx`, `styles.css`, `Search.tsx`, `Tiles.tsx`, `MarketMap.tsx`, `CompanyPanel.tsx`, `Dossier.tsx`, `EvidencePopover.tsx`, `apps/web/test/navigation.test.tsx`, `e2e/research-flow.spec.ts`.

**Interface:** `/company/:issuerId` opens a full dossier; selecting a company from search or map opens the side panel first. Each fact links to an evidence view.

- [ ] Write navigation tests for keyboard search, map selection, panel-to-dossier transition, section order, stale labels, and missing data.
- [ ] Validate dossier responses before rendering.
- [ ] Implement keyboard search, focus restoration and navigation.
- [ ] Verify sector drilldown, dated legends and panel selection.
- [ ] Test all six dossier sections and three horizons.
- [ ] Separate sourced facts, cited commentary and thesis challenges.
- [ ] Implement accessible contrast and responsive terminal tables.
- [ ] Verify restricted data never reaches client bundles.

- [ ] Run component tests and Playwright at desktop and mobile widths. Review rendered screenshots, not source alone.
- [ ] Audit visual hierarchy, source affordances, and interaction states. Commit only after review.

### Task 6: Watchlist, brief, market alerts, email

**Files:** `apps/web/src/Watchlist.tsx`, `DailyBrief.tsx`, `packages/domain/src/alerts.ts`, `workers/scheduler/src/index.ts`, `workers/scheduler/test/scheduler.test.ts`, `apps/web/api/alert-check.ts`.

**Interfaces:** `evaluateAlert(rule, observation, previous)` returns severity, evidence, dedupe key, and explanation. Scheduler posts a signed tick to the bounded API and records heartbeat. Email adapter consumes alerts; collection never imports it.

- [ ] Test brief section order, duplicate ticks, missed tick, threshold crossing, stale observation, email outage, and no Gmail environment variables.
- [ ] Run tests and observe expected failures.
- [ ] Persist watchlists and versioned thresholds behind owner authentication.
- [ ] Add permitted breadth, RBI, rates and currency adapters.
- [ ] Add global context, filings and catalyst feeds.
- [ ] Validate five ordered brief groups with partial-source fixtures.
- [ ] Test severity, evidence, timestamp and deep-link content.
- [ ] Implement signed scheduled ticks with replay protection.
- [ ] Commit evaluation and deduplicated outbox entries atomically.
- [ ] Enforce delivery rate limits and bounded retries.
- [ ] Reconcile ambiguous responses before resending.
- [ ] Distinguish provider acceptance from confirmed delivery.
- [ ] Configure an authorized sender and test recipient.
- [ ] Verify one scheduled preview tick and actual delivery.
- [ ] Confirm collection survives sender failure.

**Gate:** Public collection continues when email fails. Red status persists until delivery recovers.

## Phase C: local intelligence and private portfolio

### Task 7: Local portfolio and CSV import

**Files:** `mac-helper/portfolio.py`, `mac-helper/import_csv.py`, `mac-helper/tests/test_portfolio.py`, `mac-helper/ui/Portfolio.tsx`, `mac-helper/ui/test/portfolio.test.tsx`.

**Interface:** The hosted portfolio tile only launches trusted local UI.
Private data remains inaccessible to remote scripts.

- [ ] Prototype Dock launch, local origin checks and offline behavior.
- [ ] Reject remote data reads and remote approval requests.
- [ ] Test encrypted SQLite reopening with Mac Keychain.
- [ ] Verify locked-key failure and encrypted backup recovery.
- [ ] Test manual entry and duplicate-safe CSV preview.
- [ ] Reject malformed headers, currency mismatch and invalid quantities.
- [ ] Commit imports transactionally. Verify local export.
- [ ] Compute concentration and portfolio thresholds locally.
- [ ] Wake the Mac. Verify freshness labels and deduplicated alerts.
- [ ] Disable private telemetry and test blocked outbound payloads.

- [ ] Capture network traffic during a portfolio workflow and verify no position leaves the Mac. Commit.

### Task 8: Qwen drafts and editorial approval

**Files:** `mac-helper/model.py`, `drafts.py`, `approval.py`, `mac-helper/tests/test_drafts.py`, `mac-helper/ui/EditorialReview.tsx`, `packages/domain/src/claim-validation.ts`.

**Interfaces:** `draftReport(evidenceBundle)` cites ledger claim IDs linked to evidence IDs. `approveReport(draftId, digest, reviewerAction)` writes a signed immutable export. An export contains no private portfolio input.

- [ ] Test missing DATASHRINE, model startup failure, false number, nonexistent citation, unsupported acquisition claim, stale source, duplicate approval, and private-data leakage.
- [ ] Run tests before implementation. Benchmark base Qwen3.5 4B on a fixed, manually reviewed finance set; reject the failed experimental adapters.
- [ ] Resume interrupted jobs without auto-approval.
- [ ] Exclude holdings and unauthorized sources before prompting.
- [ ] Validate claim IDs, units, periods and supported assertions.
- [ ] Show source comparisons and report differences locally.
- [ ] Require explicit Mac approval over canonical report bytes.
- [ ] Bind signer, approval time and evidence versions.
- [ ] Disconnect the model drive mid-job. Verify safe recovery.
- [ ] Verify signed exports locally. Reject tampered bytes.
- [ ] Leave public verification for Task 9.

## Phase D: release and expansion

### Task 9: Release provenance and unattended verification

**Files:** `.github/workflows/test.yml`, `release.yml`, `verify-live.yml`, `scripts/replay-fixture.ts`, `scripts/verify-deployment.ts`, `packages/domain/test/release.test.ts`, `data/approved/manifest.json`.

**Interface:** `releaseManifest` includes source commit, artifact digest, deployment ID, schema version, data date, and health state. A release is green only after the deployed endpoint returns the matching digest and live collection checks pass.

- [ ] Test fixed-clock fixtures, an eight-day-old artifact, incorrect deployed SHA, failed email, absent heartbeat, collection failure, and stale last-good display.
- [ ] Run tests and confirm failures before implementation.
#### 9a. Candidate and rollback

- [ ] Integrate fixes into one release revision.
- [ ] Require Phase A checks, fixture replay and contract validation.
- [ ] Verify signer, canonical digest, schema and current permissions.
- [ ] Reject synthetic, private, unapproved and modified artifacts.
- [ ] Smoke-test preview routes. Rehearse prior-approved rollback.
- [ ] Confirm app name, public domain and sender configuration.

#### 9b. Production verification

- [ ] Promote one reviewed report with approval and data dates.
- [ ] Record deployment ID separately from immutable build inputs.
- [ ] Compare live SHA, digest, schema and source timestamps.
- [ ] Verify one representative company route and report digest.
- [ ] Observe scheduled production collection and confirmed email delivery.
- [ ] Expose independent generation, deployment, collection and delivery status.
- [ ] Monitor missing slots and repeated failures independently.
- [ ] Test distinct operational escalation during sender outage.

#### 9c. Acceptance record

- [ ] Attach private-isolation, sleep, drive-removal and stale-source evidence.
- [ ] Log expected slots, incidents and recovery for seven days.
- [ ] Require continuous monitoring evidence and zero silent failures.
- [ ] Restart the qualifying window after unobserved gaps.
- [ ] Withhold operational success until every acceptance check passes.

### Task 10: Coverage expansion and iPhone push

**Files:** `data/issuer-map/nifty500.json`, `packages/collectors/test/coverage.test.ts`, `apps/web/src/NotificationSettings.tsx`, `workers/scheduler/src/webpush.ts`, `e2e/coverage.spec.ts`.

- [ ] Test Nifty 500 issuer mapping, missing financials, peer denominator coverage, and watchlist symbols outside the index.
- [ ] Verify permitted Nifty 500 membership and measured quota headroom.
- [ ] Expand in resumable batches. Label missing coverage.
- [ ] Verify wider watchlist symbols under separate budget checks.
- [ ] Require confirmed email delivery and notification tests.
- [ ] Add Home Screen push opt-in through explicit user gesture.
- [ ] Test service-worker delivery and revocation on real iPhone hardware.

## Delivery checkpoints

After Task 1, report cloud endpoint feasibility and unresolved gates. After Task 6, distinguish fixture previews from verified live coverage. After Task 8, demonstrate the private portfolio and approval flow. After Task 9, report the full seven-day operational result. Never substitute a local green test or synthetic report for deployed evidence.
