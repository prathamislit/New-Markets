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

## Private Mac portfolio prototype

`@nse/portfolio` validates manual positions and CSV imports. Its local store
encrypts snapshots with AES-256-GCM, writes a private encrypted backup before
replacement, and requires explicit `restoreBackup()` after corruption. It never
loads a backup silently. The local Dock app remains blocked. The ad-hoc
Keychain helper returned `errSecMissingEntitlement (-34018)` on the user's Mac.
`mac-helper/native/build-app.sh` exits before emitting an app until an
Apple-provisioned device-only Keychain implementation is verified.

The intended bundle contains AppKit, Node, the local CLI, and a Keychain helper. It
defaults to `~/Library/Application Support/NSE Research Workspace/holdings.enc`.
Manual entry and CSV preview/import run locally. Position data enters the CLI
through standard input, never command arguments. The helper creates a
device-bound key in the unlocked user's Keychain. Never log its response.
The device-bound key cannot migrate to another Mac. Encrypted backups only
recover prior versions on this Mac; device-loss recovery needs a separate
design. The app refreshes on wake, but risk alerts require verified fresh
prices and remain disabled. Live GUI launch, Keychain roundtrip, network
isolation, and SQLite integration remain unverified or unfinished. The
sandboxed build environment blocks LaunchServices and Keychain operations.

An isolated Keychain check can run in a normal Mac user session:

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
Neither setting is provisioned. Never put the owner token in a public bundle.
The isolated email adapter lives in `workers/scheduler/src/email.ts`; it
does not run without reviewed alert rights and configured owner delivery.
The independent heartbeat workflow is manual until its production endpoint
and credentials are configured. No unattended collection claim applies yet.
