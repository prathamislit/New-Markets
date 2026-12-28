# NSE Research Workspace

A personal research workspace for NSE-listed companies. Initial coverage targets the Nifty 50.

## Local development

Use Node.js 22.22.2 or newer and pnpm 10.12.1.

```sh
corepack enable
pnpm install
pnpm dev
```

| Command | Purpose |
| --- | --- |
| `pnpm test` | Run workspace unit and component tests |
| `pnpm --filter @nse/collectors test` | Run collector tests |
| `pnpm --filter @nse/domain test` | Run domain tests |
| `pnpm typecheck` | Check TypeScript across the workspace |
| `pnpm build` | Build the web app |
| `pnpm preview` | Serve the web build locally |
| `pnpm test:e2e` | Run Playwright browser tests |

Browser tests require Playwright's browser binaries. Install them with `pnpm exec playwright install chromium`.

## Private Mac portfolio

`@nse/portfolio` validates manual positions and CSV imports. Its local store
encrypts snapshots with AES-256-GCM, writes a private encrypted backup before
replacement, and requires explicit `restoreBackup()` after corruption. It never
loads a backup silently. The free-tier Dock build now uses a local passphrase
and per-installation salt. The previous device-only Keychain path remains
unused because ad-hoc signing returned `errSecMissingEntitlement (-34018)`.

The bundle contains AppKit, Node, and the local CLI. It
defaults to `~/Library/Application Support/NSE Research Workspace/holdings.enc`.
Manual entry and CSV preview/import run locally. Position data enters the CLI
through standard input, never command arguments. The passphrase stays in
the app session, and the salt is stored beside the encrypted holdings.
Keep the passphrase safe: there is no password reset. Existing Keychain
encrypted holdings are never migrated or overwritten automatically.
Back up `holdings.enc` and `holdings.salt` together. Either missing file
prevents recovery, even when the passphrase is known.
The app refreshes on wake after unlock. Risk alerts require verified fresh
prices and remain disabled. The packaged CLI passed a real encrypted
write/read roundtrip. Its GUI opened and exposed the unlock controls.
An unlocked GUI save and wake refresh remain unverified.

Build with `sh mac-helper/native/build-app.sh`. The ad hoc signed app appears in
`dist/NSE Research.app`. This machine required the macOS 26.5 SDK because
its current SDK and Swift compiler were mismatched. Move the app into
Applications manually, then open it from Finder. The "Open Research" button
opens the private workspace inside a second Mac window. Its owner token is
entered separately. Reopen the rebuilt bundle after replacing an older Dock
copy; the app is not installed automatically.

Company-name search uses a selected issuer alias list and NSE's symbol search.
It does not yet cover every issuer name. On-demand price and volume analysis
comes from NSE's Bhavcopy MCP, with its trading date shown. The evidence panel
accepts owner-entered filing links and period-aligned numbers; market cap and
industry share calculations remain unavailable until those inputs exist.
News and deals need dated source links. No automated news ingestion is present.

The private watchlist uses a Vercel Blob private store on the Hobby plan. Only
symbols are stored. Enter the owner token, select Watchlist, and load the cloud
copy. Resolve any browser/cloud difference before editing. Changes use the
Blob revision to reject stale device writes. Holdings never sync to Vercel.

## First-use guide

Open Research without unlocking holdings. The private research key was generated
for this installation. Click **Find Research Key** in the Mac app, open the
selected `owner-token.txt`, and paste its contents into Research. Never publish
that key. It stays in the Research window's memory only.

The portfolio is optional. Choose a 12-character-or-longer passphrase only
when recording shares you own. Enter a symbol, shares owned, and average INR
cost under **Optional Holdings**, then click **Save**. The first save encrypts
your holding with that passphrase. Keep it: it cannot reset.

The Research Watchlist is independent of holdings. Type a symbol directly
into Watchlist and click **Add to watchlist**. No quantity or cost is needed.
Without the research key, it stays in this browser. With the key, load the
cloud watchlist to synchronize across devices.

Entering a symbol fetches dated price, volume, returns, and corporate actions
on demand. The current NSE MCP feeds do not provide comprehensive financial
statements, acquisition filings, peer revenue totals, or news. The optional
source editor is for owner-provided evidence; missing numbers remain blank.

For legacy Keychain migration, an isolated check can run locally:

```sh
swiftc -DPORTFOLIO_KEYCHAIN_TEST -parse-as-library mac-helper/PortfolioKeychain.swift mac-helper/tests/PortfolioKeychainIntegration.swift -o /tmp/nse-keychain-check
/tmp/nse-keychain-check
```

It creates and deletes only a uniquely named test item. The main key is never
read by this check. Do not promote the Mac app as operational before it passes.

## Local research drafts

`mac-helper/drafts.ts` accepts dated, verified facts with explicit local
inference and storage rights. It creates separate explanation, thesis, and
challenge sections. Each item names a known evidence ID. Numeric text,
investment instructions, unknown citations, and unsupported deal assertions
fail closed. `mac-helper/review-queue.ts` persists pending, blocked, and review
states privately. Model failure never creates approval or publication.

DATASHRINE contains a Qwen model, but the local LM Studio service was
unavailable in this environment. No real model benchmark, Mac editorial UI,
signed export, or live report is claimed. The existing publication gate still
requires an explicit local signature and verified public rights.

## Project layout

| Directory | Responsibility |
| --- | --- |
| `apps/web` | Research interface and public API |
| `packages/domain` | Issuer contracts, evidence, and calculations |
| `packages/collectors` | Source adapters and freshness checks |
| `workers/scheduler` | Scheduled checks and collection heartbeat |
| `docs/superpowers` | System design and implementation plan |

Public reports require explicit approval. Public quotes require verified redistribution rights. Portfolio data stays on the Mac. Fixtures must carry a synthetic marker. Live collection and delivery require separate verification.

## Stage-one gate

The protected Vercel preview discovered both NSE MCP endpoints. A manual RELIANCE
observation returned an exchange timestamp, but was stale when checked. Bhavcopy
has only passed tool discovery. No public quote, scheduled collection, or live
company integration is enabled. Reviewed collection permissions and a fresh,
valid deployed observation remain required. Nifty 50 membership and industry
coverage need dated, verified source records before display. Synthetic fixture
results stay explicitly synthetic in freshness summaries.

NSE's [MCP notice](https://www.nseindia.in/nse-mcp) invites informational,
noncommercial apps. Its [terms](https://www.nseindia.in/static/nse-terms-of-use)
and [data policy](https://www.nseindia.in/static/market-data/nse-data-policy)
do not establish permission for this project's public redistribution,
persistent market-data storage, or unattended collection. Those capabilities
remain disabled pending a reviewed permission covering each exact use.
The explicit denied registry lives in `packages/rights/src/nse-policy.ts`.
It permits only individual, on-demand informational queries. The standalone
`/api/private-quote` route requires `NSE_PERSONAL_QUERY_ENABLED=1` and a
long `OWNER_QUERY_TOKEN`, returns one dated quote, and sends no public cache.
Both production settings are provisioned. The token remains in an ignored,
private local file. Never put it in a public bundle or URL. Run
`python3 scripts/verify-owner-quote.py` for an authenticated deployed check.
The `/private` view accepts the token for one browser session. It searches
one symbol on demand and saves watchlist symbols in that browser only.
The isolated email adapter lives in `workers/scheduler/src/email.ts`; it
does not run without reviewed alert rights and configured owner delivery.
The independent heartbeat workflow is manual until its production endpoint
and credentials are configured. No unattended collection claim applies yet.
