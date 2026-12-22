# Planning review

**Decision — revise before implementation.** Remote feasibility remains unproven.

P denotes [implementation plan](../docs/superpowers/plans/2026-12-20-nse-research-workspace.md) lines.
S denotes [approved design](../docs/superpowers/specs/2026-12-20-nse-research-workspace-design.md) lines.
Locations reference the reviewed drafts. Recommendations follow.

## P0 · Before dependent work

1. **Rights gate · P22, 49–61, 82, 102; S17, 56–58, 98.**
   Record each provider’s permitted uses before automated collection.
   Separate collection, storage, local inference, alerts and redistribution.
   Include index constituents, weights, derived charts and news excerpts.
   Track terms URL, review date, scope and expiry.
   Unknown permissions disable that use.
   Apply exclusions before serialization, caching and Git publication.
   Test HTML, API, exports and build assets for leakage.
   Keep permitted original analysis and source links available.
   [NSE MCP](https://www.nse.in/nse-mcp) describes informational, noncommercial access.
   [NSE policy §8.3](https://nsearchives.nseindia.com/web/sites/default/files/inline-files/NSE_DataUsageandSharingPolicy.pdf#page=6) restricts redistribution for specified parties.
   Neither establishes this application's public display rights.

2. **Canary · P49–61, 170; S56, 87.**
   Bootstrap collectors/package.json, workspace scripts and TypeScript configuration first.
   Use pnpm --filter @nse/collectors test.
   Separate discovery from a permitted read-only data call.
   Validate issuer, observation date, units and freshness.
   Record environment, revision, endpoint, latency and sanitized outcome.
   Probe CM and historical endpoints independently.
   Test HTTP success containing invalid or stale observations.
   Assign collection to one runtime after measurement.
   A trigger-only Worker needs signed callback connectivity.
   Document any waived NSE probe as a design amendment.
   A fallback cannot satisfy the live NSE acceptance criterion.

3. **State ownership · P34–45, 78, 111–120; S11, 37, 50–54.**
   Add a durable store before implementing watchlists.
   Candidate — Worker-bound D1 with migrations and retention.
   Separate authenticated owner routes from public read-only projections.
   Persist watchlists, rules, checkpoints, observations and dispatch receipts.
   Exclude holdings and portfolio-derived events entirely.
   Define claimTick(slot), commitBatch(cursor, evidence), enqueueOnce(key), recordReceipt(id,status).
   Use unique keys, expiring leases and transactional state transitions.
   Test concurrency, restart, replay, expired signatures and unauthorized writes.
   Mark ambiguous provider timeouts pending reconciliation.
   Test provider acceptance separately from confirmed delivery.

4. **Free-tier budget · P7–9, 117, 164; S7, 50–54.**
   [Workers Free](https://developers.cloudflare.com/workers/platform/limits/) lists 10 ms CPU per Cron invocation.
   Measure signing, persistence and dispatch together.
   Keep heavy parsing outside Cron.
   [Vercel Hobby](https://vercel.com/legal/terms) limits eligible use.
   Confirm eligibility and account headroom before promotion.
   Budget [D1 reads, writes and storage](https://developers.cloudflare.com/d1/platform/pricing/), compute, transfer, CI and email.
   Example assumption — 75 daily five-minute intervals.
   One request per issuer yields 3,750 or 37,500 daily.
   Retries, pagination and additional sources increase demand.
   Prefer permitted bulk snapshots and slower filing refreshes.
   Require measured batch limits, cursors and daily hard caps.
   Simulate exhaustion and display dated last-good data.
   Block expansion until measured headroom covers peak retries.

5. **Release sequencing · P23, 58, 144, 148–157; S77–92.**
   Move baseline CI and preview gates into Phase A.
   Require locked installs, security checks and reproducible builds.
   Reject synthetic artifacts and invalid contracts before promotion.
   Task 8 verifies signatures locally before public promotion.
   Bind signed approval to canonical bytes and evidence versions.
   Verify trusted signer, digest and rights before publishing.
   Test tampering, duplicate promotion and prior-approved rollback.
   Separate immutable build digest from post-deploy receipt.
   Bind deployment ID and observed health after deployment.
   Verify live SHA, digest, source dates and company route.
   Independently monitor scheduled slots and repeated failures.
   Distinguish sender failure from scheduler failure.
   Provide separate operational escalation when email fails.
   Log expected slots, outcomes, incidents and recovery across seven days.
   Missing monitoring evidence invalidates the affected soak window.
   Require actual delivery, reviewed publication and Mac recovery evidence.
   Resolve sender, app name and domain before public launch.

## P1 · Before feature acceptance

- **Replay · P78–83, 150; S79.** Move replay tooling into Task 3.
  Compare identical outputs under identical injected clocks.
  Advance evaluation time separately and assert changed freshness.
  Preserve original timestamps and values across aging tests.
  Deny fixture processes production credentials and output paths.
- **Analysis · P65–93, 139; S17, 32, 63–67.** Separate issuer, security and symbol histories.
  Version peer membership, accounting basis and corporate adjustments.
  Require full eligible industry coverage pending explicit exclusion rules.
  Nifty 50 membership cannot establish industry completeness.
  Suppress unsupported shares, capitalization and unadjusted signals.
  Link draft claim IDs to ledger evidence IDs.
  Reject mismatched units, periods and unsupported narrative assertions.
- **UI and brief · P98–118; S9, 17–44.** Specify dossier and brief response schemas.
  Add macro, FX, breadth, catalyst and corporate-action adapters.
  Test six sections, three horizons and five brief groups.
  Test map legends, keyboard navigation and unavailable values.
  Version thresholds, calendars and freshness by source.
- **Mac isolation · P124–144; S7, 11, 40, 53, 71.** Prototype Dock installation and wake handling first.
  Keep holdings and approval controls inside local trusted views.
  Prevent remote JavaScript from reading holdings or signing approvals.
  Specify encrypted database implementation and Keychain key storage.
  Test locked keys, local backups and telemetry isolation.
  Evaluate portfolio thresholds once upon wake using dated observations.
  Resume interrupted drafts without automatic approval.

## Suggested independently testable changes

| Plan location | Ordered changes with individual checks |
| --- | --- |
| P49–61 | Workspace builds → discovery rejects errors → dated observation passes → remote evidence recorded |
| P74–94 | Replay ages correctly → adapters isolate outages → adjustments reconcile → peer gaps suppress shares |
| P98–107 | Search resolves aliases → map opens panel → dossier exposes provenance → responsive screenshots reviewed |
| P109–120 | Owner access enforced → brief ordered → ticks deduplicated → alerts evaluated → receipts reconciled |
| P124–133 | Dock isolation proven → encrypted storage reopened → CSV reconciled → wake alerts deduplicated |
| P135–144 | Benchmark scored → queue resumes → claims validated → review signed → export verified |
| P148–157 | CI blocks invalid candidates → promotion verified → rollback rehearsed → watchdog tested → soak audited |
| P159–166 | Nifty 500 budget passes → wider watchlist resolves → push subscription revoked and device delivery verified |

Review only. No live probes, deployment or delivery tests performed.
